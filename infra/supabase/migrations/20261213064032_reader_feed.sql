create or replace function private.reader_category_v1(category text) returns text
language sql immutable parallel safe set search_path = pg_catalog as $$
 select case
 when lower(category) ~ 'cyber|security|bezpieczeństwo' then 'security'
 when lower(category) ~ 'ważne wydarzenia|geopol|politics|world' then 'geopolitics'
 when lower(category) ~ 'ai|sztuczna inteligencja' then 'ai'
 when lower(category) ~ 'software|devtools|engineering|status' then 'software'
 when lower(category) ~ 'gospodarka|giełda|biznes|business|makro|market|rynk|bank centralny|regulator|energy' then 'business'
 else 'geopolitics' end
$$;

create table private.reader_rank_snapshots (
 user_id uuid references auth.users on delete cascade,
 context_id uuid,
 context jsonb not null,
 revision text not null,
 expires_at timestamptz not null default now() + interval '5 minutes',
 primary key(user_id, context_id)
);
create table private.reader_rank_pages (
 user_id uuid, context_id uuid, position integer, decisions jsonb not null,
 primary key(user_id, context_id, position),
 foreign key(user_id, context_id) references private.reader_rank_snapshots on delete cascade
);
revoke all on private.reader_rank_snapshots, private.reader_rank_pages from public, anon, authenticated;
create function public.save_reader_rank_v1(p_user uuid,p_context jsonb,p_revision text,p_pages jsonb)
returns void language plpgsql security definer set search_path=pg_catalog,private as $$
declare cid uuid := (p_context->>'rankingContextId')::uuid;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_user::text,0));
 delete from reader_rank_snapshots where expires_at <= now();
 delete from reader_rank_snapshots where user_id=p_user and context_id=cid;
 insert into reader_rank_snapshots(user_id,context_id,context,revision) values(p_user,cid,p_context,p_revision);
 insert into reader_rank_pages
 select p_user,cid,(ordinality-1)*(p_context->>'limit')::int,value from jsonb_array_elements(p_pages) with ordinality;
 delete from reader_rank_snapshots where user_id=p_user and context_id in (
   select context_id from reader_rank_snapshots where user_id=p_user order by expires_at desc,context_id offset 3
 );
end $$;

create or replace function public.reader_feed_page_v1(p_user uuid,p_feed text,p_view text,p_period text,p_sort text,
 p_since timestamptz,p_after jsonb,p_limit integer,p_context jsonb default null)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,private as $$
declare
 counts jsonb; rows jsonb; v_revision text; decisions jsonb; edition date; run text;
 started timestamptz := clock_timestamp(); ms numeric;
begin
 if p_limit not between 5 and 100 or p_sort not in ('latest','top','for-you')
 or p_period not in ('history','since-visit') or p_view not in ('all','unread') then
   raise exception 'unsupported feed';
 end if;
 select digest_date,raw_payload->>'digestRunId' into edition,run from public.news_items
 order by last_selected_at desc nulls last,digest_date desc,id limit 1;

 with categories as materialized (
   select category,private.reader_category_v1(category) feed from (select distinct category from public.news_items) names
 ), classified as (
   select n.id,c.feed,
     s.archived_at is null active,s.read_at is null unread,s.saved_at is not null saved,
     (p_period='history' or (date_trunc('milliseconds',p_since)>to_timestamp(0) and
      date_trunc('milliseconds',greatest(n.first_selected_at,n.last_material_change_at))>date_trunc('milliseconds',p_since))) in_period
   from public.news_items n join categories c using(category) left join public.reader_item_states s on s.news_item_id=n.id and s.user_id=p_user
 ), flags as (
   select *, (p_feed='all' or feed=p_feed) f, active and in_period and (p_view='all' or unread) v from classified
 )
 select jsonb_build_object(
   'totalCount',count(*) filter(where f and v),
   'viewCounts',jsonb_build_object(
     'all',count(*) filter(where f and active and in_period),
     'unread',count(*) filter(where f and active and in_period and unread),
     'saved',count(*) filter(where f and active and saved),
     'archived',count(*) filter(where f and not active)),
   'feedCounts',jsonb_build_object(
     'all',count(*) filter(where v),
     'security',count(*) filter(where v and feed='security'),
     'software',count(*) filter(where v and feed='software'),
     'business',count(*) filter(where v and feed='business'),
     'ai',count(*) filter(where v and feed='ai'),
     'geopolitics',count(*) filter(where v and feed='geopolitics'))),
   case when p_context is not null then md5(coalesce(string_agg(id::text,',' order by id) filter(where f and v),'')) end
 into counts,v_revision from flags;
 ms := extract(epoch from clock_timestamp()-started)*1000;

 if p_context is not null and p_sort='for-you' then
   v_revision := md5(concat_ws('|',v_revision,edition,run,
     (select concat(max(updated_at),count(*)) from public.reader_story_feedback where user_id=p_user),
     (select concat(max(updated_at),count(*)) from public.reader_item_feedback where user_id=p_user),
     (select concat(max(updated_at),count(*)) from public.reader_preference_signals where user_id=p_user and origin='explicit')));
   select p.decisions into decisions from reader_rank_snapshots h join reader_rank_pages p using(user_id,context_id)
   where h.user_id=p_user and h.context_id=(p_context->>'rankingContextId')::uuid
     and h.context=p_context and h.revision=v_revision and h.expires_at>now()
     and p.position=coalesce((p_after->>'offset')::int,0);
 end if;
 if decisions is not null then
   select jsonb_agg(d.value || jsonb_build_object('story_cluster_id',n.story_cluster_id,
     'read_at',s.read_at,'saved_at',s.saved_at,'archived_at',s.archived_at) order by d.ordinality)
   into rows from jsonb_array_elements(decisions) with ordinality d
   join public.news_items n on n.id=(d.value->>'id')::uuid
   left join public.reader_item_states s on s.user_id=p_user and s.news_item_id=n.id;
 else
   with candidates as (
    select n.id,n.story_cluster_id,s.read_at,s.saved_at,s.archived_at,
      case when p_sort='top' then n.editorial_score
           when p_sort='latest' then coalesce(floor(extract(epoch from coalesce(n.published_at,n.first_selected_at))*1000)::bigint,0)
           else 0 end k,
      case when p_sort='latest' then coalesce(floor(extract(epoch from n.first_selected_at)*1000)::bigint,0) else 0 end t
    from public.news_items n left join public.reader_item_states s on s.news_item_id=n.id and s.user_id=p_user
    where s.archived_at is null and (p_view='all' or s.read_at is null)
      and (p_feed='all' or private.reader_category_v1(n.category)=p_feed)
      and (p_period='history' or (date_trunc('milliseconds',p_since)>to_timestamp(0) and
       date_trunc('milliseconds',greatest(n.first_selected_at,n.last_material_change_at))>date_trunc('milliseconds',p_since)))
   ), picked as (
     select * from candidates where p_sort='for-you' or p_after is null or
      (-k,-t,id) > (-(p_after->>'k')::numeric,-(p_after->>'t')::numeric,(p_after->>'id')::uuid)
     order by k desc,t desc,id limit case when p_sort<>'for-you' then p_limit+1 end
   )
   select jsonb_agg(to_jsonb(p) || case when p_sort='for-you' then jsonb_build_object(
     'digest_date',n.digest_date,'title',n.title,'summary',n.summary,'source',n.source,'category',n.category,
     'editorial_score',n.editorial_score,'selection_score',n.selection_score,'first_selected_at',n.first_selected_at,
     'last_selected_at',n.last_selected_at,'last_material_change_at',n.last_material_change_at,'changed_fields',n.changed_fields,
     'source_count',n.source_count,'topic_tags',n.topic_tags,'entity_tags',n.entity_tags,'published_at',n.published_at,
     'run',n.raw_payload->>'digestRunId','identity',n.raw_payload->>'readerSourceId') else '{}'::jsonb end
     order by p.k desc,p.t desc,p.id) into rows from picked p
     left join public.news_items n on p_sort='for-you' and n.id=p.id;
 end if;
 return counts || jsonb_build_object('rows',coalesce(rows,'[]'),'hit',decisions is not null,
   'revision',v_revision,'latestDigestDate',edition,'countMs',ms);
end $$;
revoke all on function public.reader_feed_page_v1, public.save_reader_rank_v1 from public,anon,authenticated;
grant execute on function public.reader_feed_page_v1, public.save_reader_rank_v1 to service_role;
