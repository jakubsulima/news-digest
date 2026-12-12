-- The ledger survives digest_runs pruning. No cascade into bookmarks or notes.
create table public.digest_publications (
  digest_run_id uuid not null,
  report_date date not null,
  story_cluster_id uuid not null,
  news_item_id uuid not null,
  position integer not null,
  published_at timestamptz not null,
  article_date timestamptz,
  category text not null,
  score double precision not null,
  card jsonb not null,
  brief_input jsonb,
  translation_key text,
  content_hash text generated always as (
    md5(regexp_replace(lower(card->>'title' || ' ' || (card->>'summary')), '[[:space:]“”"„]+', '', 'g'))
  ) stored,
  primary key (digest_run_id,story_cluster_id)
);
create index digest_publications_day on public.digest_publications(report_date,story_cluster_id,digest_run_id);
create index digest_publications_latest on public.digest_publications(report_date desc,published_at desc);
create index digest_publications_prior on public.digest_publications(story_cluster_id,published_at desc);
alter table public.digest_publications enable row level security;
revoke all on public.digest_publications from public,anon,authenticated;
grant all on public.digest_publications to service_role;
alter table public.reader_profiles add column last_today_at timestamptz;

create function public.mark_today(p_user uuid, p_run uuid) returns void
language sql set search_path = '' as $$
  insert into public.reader_profiles(user_id,last_today_at)
  select p_user,published_at from public.digest_publications where digest_run_id=p_run limit 1
  on conflict(user_id) do update set last_today_at=greatest(public.reader_profiles.last_today_at,excluded.last_today_at);
$$;

-- Fetch only the headings for one pinned edition and the last earlier
-- version of each of its clusters. No body, links or user state in this RPC.
create function public.today_headings(p_date date,p_until timestamptz) returns jsonb
language sql stable set search_path = '' as $$
  with current_day as (
    select * from public.digest_publications where report_date=p_date and published_at<=p_until
  ), editions as (
    select * from current_day
    union all
    select prior.* from (select distinct story_cluster_id from current_day) d
    cross join lateral (
      select * from public.digest_publications p where p.story_cluster_id=d.story_cluster_id
        and report_date<p_date and published_at<=p_until order by published_at desc limit 1
    ) prior
  )
  select coalesce(jsonb_agg(to_jsonb(e)-'card'-'position'-'brief_input' || jsonb_build_object(
    'language',card->>'language','title',card->>'title','summary',card->>'summary','source',card->>'source',
    'limited',coalesce(card#>>'{raw_payload,evidence,status}','limited')='limited',
    'sources',coalesce((select jsonb_agg(distinct coalesce(v->>'readerSourceId',v->>'name'))
      from jsonb_array_elements(card->'source_variants') v),jsonb_build_array(card->>'source'))
  )), '[]'::jsonb) from editions e;
$$;


create table public.digest_card_jobs (
 key text primary key, story_cluster_id uuid not null, material jsonb not null, issued date not null,
 attempts integer not null default 0, token uuid, expires_at timestamptz, result jsonb,
 state text not null default 'pending' check(state in ('pending','running','failed','ready')),
 cost_usd numeric not null default 0
);
create table public.digest_card_budget (day date primary key, reserved numeric not null default 0);
alter table public.digest_card_jobs enable row level security;
alter table public.digest_card_budget enable row level security;
revoke all on public.digest_card_jobs,public.digest_card_budget from public,anon,authenticated;
grant all on public.digest_card_jobs,public.digest_card_budget to service_role;
-- Conservative reservation for a bounded prompt and at most 700 output tokens.
create function public.claim_card_job(p_limit numeric) returns jsonb language plpgsql set search_path='' as $$
declare
 today date:=(clock_timestamp() at time zone 'Europe/Warsaw')::date;
 j public.digest_card_jobs;
begin
 insert into public.digest_card_budget(day) values(today) on conflict do nothing;
 perform 1 from public.digest_card_budget where day=today and reserved+0.002<=p_limit for update;
 if not found then return null; end if;
 update public.digest_card_jobs set state='failed',token=null where state='running' and attempts>=2 and expires_at<=clock_timestamp();
 select * into j from public.digest_card_jobs where (state='pending' or (state='running' and expires_at<=clock_timestamp()))
   and attempts<2 and issued>=today-1 order by issued desc,attempts,key limit 1 for update skip locked;
 if not found then return null; end if;
 update public.digest_card_budget set reserved=reserved+0.002 where day=today;
 update public.digest_card_jobs set state='running',attempts=attempts+1,token=gen_random_uuid(),
   expires_at=clock_timestamp()+interval '60 seconds' where key=j.key returning * into j;
 return to_jsonb(j);
end $$;
revoke all on function public.claim_card_job(numeric) from public,anon,authenticated;
grant execute on function public.claim_card_job(numeric) to service_role;


create function public.update_source_counts(p_run uuid,p_counts jsonb) returns void language sql set search_path='' as $$
 update public.source_run_observations o set
   selected_story_count=coalesce((v->>'selected')::integer,o.selected_story_count),
   confirmation_story_count=coalesce((v->>'confirmations')::integer,o.confirmation_story_count),
   unique_story_count=coalesce((v->>'stories')::integer,o.unique_story_count)
 from jsonb_array_elements(p_counts) v where o.digest_run_id=p_run and
    (o.reader_source_id=(v->>'readerSourceId')::uuid or (v->>'readerSourceId' is null and o.source_url=v->>'sourceUrl'));
$$;
revoke all on function public.update_source_counts(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.update_source_counts(uuid,jsonb) to service_role;

create function public.commit_reader_publication(p_run uuid,p_stage uuid,p_token uuid,p_attempt integer,
  p_rows jsonb,p_job jsonb,p_summary jsonb,p_metrics jsonb) returns boolean
language plpgsql set search_path = '' as $$
declare
  r public.digest_runs;
  s public.pipeline_stage_runs;
  committed timestamptz;
  v2 boolean;
  n integer;
begin
  select * into r from public.digest_runs where id=p_run and status='running' for update;
  if not found then return false; end if;
  select * into s from public.pipeline_stage_runs where id=p_stage and digest_run_id=p_run
    and stage_name='reader_publication' and status='running' and attempt_count=p_attempt for update;
  if not found then return false; end if;
  v2 := coalesce(r.metadata->>'pipelineVersion','1')='2';
  if v2 and (p_token is null or s.lease_token is distinct from p_token or
      s.lease_expires_at is null or s.lease_expires_at<=clock_timestamp()) then return false; end if;

  insert into public.news_items(id,story_cluster_id,external_id,digest_date,title,summary,source,source_url,
    category,importance_score,published_at,raw_payload,editorial_score,selection_score,first_selected_at,
    last_selected_at,last_material_change_at,changed_fields,source_count,source_variants,topic_tags,entity_tags)
  select id,story_cluster_id,external_id,r.report_date,title,summary,source,source_url,
    category,importance_score,published_at,raw_payload,editorial_score,selection_score,first_selected_at,
    last_selected_at,last_material_change_at,changed_fields,source_count,source_variants,topic_tags,entity_tags
    from jsonb_populate_recordset(null::public.news_items,p_rows)
  on conflict(story_cluster_id) do update set
    external_id=excluded.external_id,digest_date=excluded.digest_date,title=excluded.title,summary=excluded.summary,
    source=excluded.source,source_url=excluded.source_url,category=excluded.category,importance_score=excluded.importance_score,
    published_at=excluded.published_at,raw_payload=excluded.raw_payload,editorial_score=excluded.editorial_score,
    selection_score=excluded.selection_score,last_selected_at=excluded.last_selected_at,
    last_material_change_at=excluded.last_material_change_at,changed_fields=excluded.changed_fields,
    source_count=excluded.source_count,source_variants=excluded.source_variants,topic_tags=excluded.topic_tags,entity_tags=excluded.entity_tags;

  update public.story_clusters c set entity_tags=x.entity_tags,topic_tags=x.topic_tags
    from jsonb_populate_recordset(null::public.news_items,p_rows) x where c.id=x.story_cluster_id;

  insert into public.digest_brief_jobs(digest_run_id,input_hash,input_payload,prompt_version,reason,status,completed_at)
    select p_run,input_hash,input_payload,prompt_version,reason,status,completed_at
    from jsonb_populate_record(null::public.digest_brief_jobs,p_job)
    on conflict(digest_run_id) do nothing;
  insert into public.digest_summaries(digest_run_id,digest_date,coverage_note,generation_kind,generation_reason,
    highlights,input_hash,prompt_version,reading_time_minutes,sections,summary,watchlist)
    select p_run,r.report_date,coverage_note,'fallback',generation_reason,highlights,input_hash,prompt_version,
      reading_time_minutes,sections,summary,watchlist from jsonb_populate_record(null::public.digest_summaries,p_summary)
    on conflict(digest_run_id) do nothing;

  insert into public.digest_card_jobs(key,story_cluster_id,material,issued)
    select v->>'key',(v->>'cluster')::uuid,v->'material',r.report_date
    from jsonb_array_elements(p_job->'descriptions') v
    on conflict(key) do update set issued=excluded.issued;
  committed := clock_timestamp();
  delete from public.digest_publications where digest_run_id=p_run;
  insert into public.digest_publications(digest_run_id,report_date,story_cluster_id,news_item_id,position,
    published_at,article_date,category,score,card,brief_input,translation_key)
  select p_run,r.report_date,i.story_cluster_id,i.id,x.ord,committed,i.published_at,i.category,i.editorial_score,
    x.val - 'changed_fields' - 'topic_tags' - 'entity_tags' - 'brief_input' - 'translation_key',
    x.val->'brief_input',x.val->>'translation_key'
    from jsonb_array_elements(p_rows) with ordinality x(val,ord)
    join public.news_items i on i.id=(x.val->>'id')::uuid and i.story_cluster_id=(x.val->>'story_cluster_id')::uuid;
  get diagnostics n = row_count;
  if n<>jsonb_array_length(p_rows) then raise exception 'publication row mismatch'; end if;
  delete from public.digest_publications where report_date < (committed at time zone 'Europe/Warsaw')::date - 6
    and report_date < (select max(report_date) from public.digest_publications) and report_date<>r.report_date;
  delete from public.digest_card_jobs j where issued<(committed at time zone 'Europe/Warsaw')::date-6
    and not exists(select from public.digest_publications p where p.translation_key=j.key);
  update public.pipeline_stage_runs set status='succeeded',finished_at=committed,metrics=p_metrics,
    lease_token=null,lease_expires_at=null where id=p_stage and (not v2 or lease_expires_at>clock_timestamp());
  if not found then raise exception 'publication lease lost'; end if;
  return true;
end $$;

revoke all on function public.commit_reader_publication(uuid,uuid,uuid,integer,jsonb,jsonb,jsonb,jsonb),
  public.today_headings(date,timestamptz),public.mark_today(uuid,uuid) from public,anon,authenticated;
grant execute on function public.commit_reader_publication(uuid,uuid,uuid,integer,jsonb,jsonb,jsonb,jsonb),
  public.today_headings(date,timestamptz),public.mark_today(uuid,uuid) to service_role;

-- Only use URLs and variants if the original news projection still matches.
with confirmed as (
  select r.id,r.report_date,s.finished_at,d.story_cluster_id,d.selection_rank,i.id item_id,
    case when i.raw_payload->>'digestRunId'=r.id::text then
      jsonb_build_object('title',i.title,'summary',i.summary,'source',i.source,'source_url',i.source_url,
        'source_variants',i.source_variants,'raw_payload',jsonb_build_object('evidence',i.raw_payload->'evidence'))
      else jsonb_build_object('title',u.snapshot->>'title','summary',u.snapshot->>'summary',
        'source',u.snapshot->>'source','source_variants','[]'::jsonb) end card,
    u.snapshot
  from public.digest_runs r
  join public.pipeline_stage_runs s on s.digest_run_id=r.id and s.stage_name='reader_publication' and s.status='succeeded'
  join public.pipeline_stage_runs e on e.digest_run_id=r.id and e.stage_name='editorial_scoring'
  join public.digest_recommendation_decisions d on d.digest_run_id=r.id and d.policy_version=e.metrics->>'activeRecommendationPolicy' and d.selected
  join public.story_updates u on u.story_cluster_id=d.story_cluster_id and u.digest_run_id=r.id
  join public.news_items i on i.story_cluster_id=d.story_cluster_id
  where s.finished_at is not null and (s.metrics->>'publishedCount')::int=(e.metrics->>'selectedCount')::int
), recent as (
  select *,max(report_date) over() latest from confirmed
)
insert into public.digest_publications(digest_run_id,report_date,story_cluster_id,news_item_id,position,
  published_at,article_date,category,score,card)
select id,report_date,story_cluster_id,item_id,coalesce(selection_rank,0),finished_at,
  nullif(snapshot->>'publishedAt','')::timestamptz,snapshot->>'category',(snapshot->>'editorialScore')::float,card
from recent where (report_date >= (now() at time zone 'Europe/Warsaw')::date-6 or report_date=latest)
  and card->>'title' is not null and card->>'summary' is not null
on conflict do nothing;

-- Collapse name-based copies before switching explicit source votes to stable IDs.
with ranked as (
 select id,row_number() over(partition by user_id,story_cluster_id,reader_source_id order by updated_at desc,id) n
 from public.reader_preference_signals where origin='explicit' and dimension='source' and reader_source_id is not null
)
delete from public.reader_preference_signals where id in (select id from ranked where n>1);
update public.reader_preference_signals set target=reader_source_id::text
 where dimension='source' and origin='explicit' and reader_source_id is not null and target<>reader_source_id::text;
alter table public.reader_sources add column suggestions_muted boolean not null default false;
alter table public.digest_run_source_decisions add column frozen_source jsonb;

create function public.vote_on_story(p_user uuid,p_item uuid,p_reason text,p_sentiment text,
 p_source uuid default null,p_version uuid default null) returns boolean language plpgsql set search_path='' as $$
declare
 i public.news_items;
 variants jsonb;
 dim text;
 key text;
 vote public.reader_preference_signals;
begin
 select * into i from public.news_items where id=p_item for update;
 if not found or i.story_cluster_id is null then return false; end if;
 variants:=i.source_variants;
 if p_version is not null then
   select card->'source_variants' into variants from public.digest_publications
     where digest_run_id=p_version and news_item_id=p_item;
   if not found then return false; end if;
 end if;
 if p_reason='source' then
   if p_source is null then
     select (v->>'readerSourceId')::uuid into p_source from jsonb_array_elements(variants) v
       where v->>'name'=i.source and v->>'readerSourceId' is not null limit 1;
   end if;
   if not exists(select 1 from jsonb_array_elements(variants) v where v->>'readerSourceId'=p_source::text)
     then return false; end if;
 elsif p_source is not null then return false;
 end if;
 dim:=case when p_reason='repetitive' then 'repetition' else p_reason end;
 key:=case dim when 'source' then p_source::text when 'topic' then coalesce(i.topic_tags->>0,i.category)
   when 'entity' then i.entity_tags->>0 else i.story_cluster_id::text end;
 if key is null then return false; end if;
 -- A retry is a no-op. Other targets and other users survive a reversal.
 delete from public.reader_preference_signals
   where user_id=p_user and story_cluster_id=i.story_cluster_id and origin='explicit' and dimension=dim
     and (dim<>'source' or reader_source_id=p_source or (reader_source_id is null and target in
       (select v->>'name' from jsonb_array_elements(variants) v where v->>'readerSourceId'=p_source::text)))
     and (p_sentiment is null or target<>key);
 if p_sentiment is not null then
   insert into public.reader_preference_signals(user_id,story_cluster_id,dimension,target,reader_source_id,sentiment,origin,metadata)
     values(p_user,i.story_cluster_id,dim,key,p_source,p_sentiment,'explicit',jsonb_build_object('newsItemId',p_item))
     on conflict(user_id,story_cluster_id,dimension,target,origin) do update set sentiment=excluded.sentiment,
       reader_source_id=excluded.reader_source_id where public.reader_preference_signals.sentiment<>excluded.sentiment;
 end if;
 select * into vote from public.reader_preference_signals where user_id=p_user and story_cluster_id=i.story_cluster_id
   and origin='explicit' order by updated_at desc,id limit 1;
 if found then
   insert into public.reader_story_feedback(user_id,story_cluster_id,sentiment,reason)
     values(p_user,i.story_cluster_id,vote.sentiment,case vote.dimension when 'entity' then 'topic' when 'repetition' then 'repetitive' else vote.dimension end)
     on conflict(story_cluster_id,user_id) do update set sentiment=excluded.sentiment,reason=excluded.reason;
   insert into public.reader_item_feedback(user_id,news_item_id,sentiment) values(p_user,p_item,vote.sentiment)
     on conflict(news_item_id,user_id) do update set sentiment=excluded.sentiment;
 else
   delete from public.reader_story_feedback where story_cluster_id=i.story_cluster_id and user_id=p_user;
   delete from public.reader_item_feedback where news_item_id=p_item and user_id=p_user;
 end if;
 return true;
end $$;
revoke all on function public.vote_on_story(uuid,uuid,text,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.vote_on_story(uuid,uuid,text,text,uuid,uuid) to service_role;

