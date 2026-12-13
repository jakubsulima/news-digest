-- Run psql -qAt -v export_fixture=1 to generate READER_SQL_FIXTURE for Vitest.
begin;
create temporary table feed_fixture(payload jsonb);
do $$
declare
 u uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); a uuid; result jsonb; key jsonb; mode text;
 ctx jsonb:=jsonb_build_object('rankingContextId',gen_random_uuid(),'limit',20);
 expected uuid[]; actual uuid[]; rev text;
begin
 assert not has_function_privilege('authenticated','public.reader_feed_page_v1'::regproc::oid,'execute');
 assert not has_function_privilege('anon','public.save_reader_rank_v1'::regproc::oid,'execute');
 insert into auth.users(id) values(u),(b);
 insert into public.news_items(id,external_id,digest_date,title,summary,source,source_url,category,
   first_selected_at,last_selected_at,published_at,editorial_score)
 select md5(i::text)::uuid,i::text,current_date,'title','summary','source','url',
   case when i%2=0 then 'AI software' else 'AI cyber' end,
   case when i%3<>0 then '2026-01-02'::timestamptz end,now(),
   case when i%4<>0 then '2026-01-03'::timestamptz+i*interval '1 microsecond' end,(i%7)*0.25
 from generate_series(1,501) i;
 a:=md5('1')::uuid;
 insert into reader_item_states(user_id,news_item_id,read_at,saved_at) values(u,a,now(),now());
 insert into feed_fixture values(jsonb_build_object('rows',
    reader_feed_page_v1(u,'all','all','history','for-you',null,null,20)->'rows','latest','[]'::jsonb,'top','[]'::jsonb));
 foreach mode in array array['latest','top'] loop
  key:=null; actual:='{}';
  for i in 1..5 loop
   result:=reader_feed_page_v1(u,'all','all','history',mode,null,key,20);
   assert jsonb_array_length(result->'rows')=21;
   assert result->'viewCounts'='{"all":501,"saved":1,"archived":0,"unread":500}';
   assert result#>>'{feedCounts,security}'='251';
   actual:=actual || array(select (value->>'id')::uuid from jsonb_array_elements(result->'rows') limit 20);
   update feed_fixture set payload=jsonb_set(payload,array[mode],(payload->mode)||jsonb_build_array(result));
   key:=result->'rows'->19;
  end loop;
  expected:=array(select id from news_items order by
    case when mode='top' then editorial_score else coalesce(floor(extract(epoch from coalesce(published_at,first_selected_at))*1000),0) end desc,
    case when mode='latest' then coalesce(first_selected_at,to_timestamp(0)) end desc,id limit 100);
  assert actual=expected;
 end loop;
 assert reader_feed_page_v1(b,'all','unread','history','top',null,null,20)->>'totalCount'='501';
 assert reader_feed_page_v1(u,'all','all','since-visit','latest',null,null,20)->>'totalCount'='0';
 assert reader_feed_page_v1(u,'all','all','since-visit','latest','2026-01-02',null,20)->>'totalCount'='0';
 result:=reader_feed_page_v1(u,'all','unread','history','for-you',null,null,20,ctx);
 assert jsonb_array_length(result->'rows')=500;
 rev:=result->>'revision';
 perform save_reader_rank_v1(u,ctx,rev,jsonb_build_array(jsonb_build_array(jsonb_build_object('id',md5('2')::uuid))));
 assert reader_feed_page_v1(u,'all','unread','history','for-you',null,null,20,ctx)->>'hit'='true';
 assert reader_feed_page_v1(b,'all','unread','history','for-you',null,null,20,ctx)->>'hit'='false';
 delete from reader_item_states where user_id=u;
 assert reader_feed_page_v1(u,'all','unread','history','for-you',null,null,20,ctx)->>'hit'='false';
end $$;
\if :{?export_fixture}
select payload from feed_fixture;
\endif
rollback;
