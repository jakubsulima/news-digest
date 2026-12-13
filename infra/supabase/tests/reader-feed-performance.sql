-- Disposable migrated database. All measurements use synthetic data.
begin;
insert into news_items(external_id,digest_date,title,summary,source,source_url,category,
 first_selected_at,last_selected_at,published_at,editorial_score)
select i::text,current_date,'title','summary','source','url',
 case when i%2=0 then 'AI software' else 'AI cyber' end,
 now(),now(),now()-i*interval '1 second',i%97
from generate_series(1,:size) i;
analyze news_items;
explain (analyze,buffers) select reader_feed_page_v1(gen_random_uuid(),'all','all','history','latest',null,null,20);
explain (analyze,buffers) select reader_feed_page_v1(gen_random_uuid(),'all','all','history','top',null,null,20);
select reader_feed_page_v1(gen_random_uuid(),'all','all','history','top',null,null,20)->>'countMs' as count_ms;
explain (analyze,buffers) select id from news_items order by editorial_score desc,id limit 21;
create index trial_top on news_items(editorial_score desc,id);
explain (analyze,buffers) select id from news_items order by editorial_score desc,id limit 21;
explain (analyze,buffers) select reader_feed_page_v1(gen_random_uuid(),'all','all','history','top',null,null,20);
do $$
declare
 u uuid:=gen_random_uuid(); ctx jsonb:=jsonb_build_object('rankingContextId',gen_random_uuid(),'limit',20);
 started timestamptz; response jsonb; pages jsonb;
begin
 insert into auth.users(id) values(u);
 started:=clock_timestamp();
 response:=reader_feed_page_v1(u,'all','all','history','for-you',null,null,20,ctx);
 raise notice 'ranking candidates % ms', extract(epoch from clock_timestamp()-started)*1000;
 select jsonb_agg(decisions order by page) into pages from (
   select (ordinality-1)/20 as page, jsonb_agg(jsonb_build_object('id',value->'id','modelRank',ordinality-1,
     'policyVersion','reader-ranking-v1','isExploration',false,'isNew',false,'isUpdated',false,
     'rankingScoreComponents',jsonb_build_object('editorial',value->'editorial_score','freshness',12),
     'rankScore',value->'editorial_score','rankingReasons','["Recently selected"]'::jsonb) order by ordinality) decisions
   from jsonb_array_elements(response->'rows') with ordinality group by 1
 ) groups;
 started:=clock_timestamp();
 perform save_reader_rank_v1(u,ctx,response->>'revision',pages);
 raise notice 'snapshot save % ms', extract(epoch from clock_timestamp()-started)*1000;
 started:=clock_timestamp();
 response:=reader_feed_page_v1(u,'all','all','history','for-you',null,'{"offset":80}',20,ctx);
 assert response->>'hit'='true' and jsonb_array_length(response->'rows')=20;
 raise notice 'snapshot hit % ms', extract(epoch from clock_timestamp()-started)*1000;
end $$;
rollback;
