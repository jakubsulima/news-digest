-- A day includes prior-day versions. Invalidate all cached editions on ledger changes.
create table private.reader_ledger_revision (
 singleton boolean primary key default true check(singleton),
 revision uuid not null default gen_random_uuid()
);
insert into private.reader_ledger_revision default values;
revoke all on private.reader_ledger_revision from public,anon,authenticated;
create function private.bump_reader_ledger_revision() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
begin
 update private.reader_ledger_revision set revision=gen_random_uuid();
 return null;
end $$;
create trigger reader_ledger_changed after insert or update or delete or truncate on public.digest_publications
 for each statement execute function private.bump_reader_ledger_revision();

create function public.reader_edition_v1(p_date date,p_run uuid)
returns table(report_date date,digest_run_id uuid,published_at timestamptz,revision uuid)
language sql stable security definer set search_path=pg_catalog as $$
 select d.report_date,d.digest_run_id,d.published_at,r.revision
 from public.digest_publications d cross join private.reader_ledger_revision r
 where (p_date is null or d.report_date=p_date) and (p_run is null or d.digest_run_id=p_run)
 order by d.report_date desc,d.published_at desc limit 1
$$;

create function public.reader_story_history_v1(p_run uuid,p_id uuid) returns jsonb
language sql stable set search_path=pg_catalog as $$
 with current_story as (
   select * from public.digest_publications where digest_run_id=p_run and news_item_id=p_id
 ), versions as (
   select * from current_story
   union all
   (select p.* from public.digest_publications p join current_story c using(story_cluster_id)
    where p.published_at<c.published_at and (
      p.card->>'title' is distinct from c.card->>'title' or
      p.card->>'summary' is distinct from c.card->>'summary' or
      (select count(*) from jsonb_array_elements(p.card->'source_variants') v
       where btrim(v->>'name')<>'' and btrim(v->>'url')<>'' and btrim(v->>'articleId')<>'') <>
      (select count(*) from jsonb_array_elements(c.card->'source_variants') v
       where btrim(v->>'name')<>'' and btrim(v->>'url')<>'' and btrim(v->>'articleId')<>''))
    order by p.published_at desc,p.digest_run_id limit 1)
 )
 select coalesce(jsonb_agg(jsonb_build_object('published_at',published_at,'title',card->>'title',
   'summary',card->>'summary','source',card->>'source','source_url',card->>'source_url',
   'source_variants',card->'source_variants') order by published_at desc),'[]') from versions
$$;
revoke all on function public.reader_edition_v1,public.reader_story_history_v1,private.bump_reader_ledger_revision from public,anon,authenticated;
grant execute on function public.reader_edition_v1,public.reader_story_history_v1 to service_role;
