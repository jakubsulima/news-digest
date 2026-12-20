create or replace function public.today_headings(p_date date,p_until timestamptz) returns jsonb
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
    'source_url',card->>'source_url',
    'related_links',coalesce((select jsonb_agg(jsonb_build_object('name',v->>'name','url',v->>'url'))
      from jsonb_array_elements(card->'source_variants') v where v->>'url' is not null and v->>'name' is not null),'[]'::jsonb),
    'language',card->>'language','title',card->>'title','summary',card->>'summary','source',card->>'source',
    'limited',coalesce(card#>>'{raw_payload,evidence,status}','limited')='limited',
    'sources',coalesce((select jsonb_agg(distinct coalesce(v->>'readerSourceId',v->>'name'))
      from jsonb_array_elements(card->'source_variants') v),jsonb_build_array(card->>'source'))
  )), '[]'::jsonb) from editions e;
$$;
