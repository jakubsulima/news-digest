-- Disposable PostgreSQL after all migrations. No persisted fixtures.
begin;
do $$
declare
 u uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); i uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
 r uuid; st uuid; tok uuid:=gen_random_uuid(); src uuid; other uuid;
 issue date:=(now() at time zone 'Europe/Warsaw')::date;
 rows jsonb; job jsonb:='{"status":"pending","input_hash":"fixture","input_payload":{},"prompt_version":"test"}';
 brief jsonb:='{"summary":"Test","reading_time_minutes":1,"coverage_note":"test","highlights":[],"sections":[],"watchlist":[]}';
begin
 assert not has_table_privilege('authenticated','public.digest_publications','select');
 assert not has_function_privilege('anon','public.today_headings(date,timestamptz)','execute');
 insert into auth.users(id) values(u),(b);
 select id into src from reader_sources limit 1;
 select id into other from reader_sources where id<>src limit 1;
 assert other is not null;
 insert into story_clusters(id,story_key,category,canonical_title,canonical_url,source) values(c,c::text,'Business','Test','https://example.org','News');
 rows:=jsonb_build_array(jsonb_build_object('id',i,'story_cluster_id',c,'external_id',c::text,'title','Test',
   'summary','Test one','source','News','source_url','https://example.org','category','Business','raw_payload','{}'::jsonb,
   'editorial_score',80,'selection_score',75,'changed_fields','[]'::jsonb,'source_count',2,
   'source_variants',jsonb_build_array(jsonb_build_object('readerSourceId',src,'name','A'),jsonb_build_object('readerSourceId',other,'name','B')),
   'topic_tags','["topic"]'::jsonb,'entity_tags','[]'::jsonb));
 insert into digest_publications(digest_run_id,report_date,story_cluster_id,news_item_id,position,published_at,category,score,card)
 values(gen_random_uuid(),issue-9,gen_random_uuid(),gen_random_uuid(),1,now()-interval '9 days','Business',5,'{}');
 declare empty_run uuid; empty_stage uuid;
 begin
   insert into digest_runs(report_date,trigger_type,status) values(issue,'manual','running') returning id into empty_run;
   insert into pipeline_stage_runs(digest_run_id,stage_name,status,attempt_count)
     values(empty_run,'reader_publication','running',1) returning id into empty_stage;
   assert commit_reader_publication(empty_run,empty_stage,null,1,'[]',job,brief,'{}');
   assert exists(select from digest_publications where report_date=issue-9);
   update digest_runs set status='succeeded' where id=empty_run;
 end;
 insert into digest_runs(report_date,trigger_type,status,metadata) values(issue,'manual','running','{"pipelineVersion":2}') returning id into r;
 insert into pipeline_stage_runs(digest_run_id,stage_name,status,attempt_count,lease_token,lease_expires_at)
   values(r,'reader_publication','running',1,tok,now()-interval '1 minute') returning id into st;
 assert not commit_reader_publication(r,st,tok,1,rows,job,brief,'{}');
 assert not exists(select from news_items where id=i);
 update pipeline_stage_runs set lease_expires_at=now()+interval '1 minute' where id=st;
 assert not commit_reader_publication(r,st,gen_random_uuid(),1,rows,job,brief,'{}');
 begin
   perform commit_reader_publication(r,st,tok,1,rows,job,brief||'{"reading_time_minutes":0}','{}');
   raise exception 'partial write accepted';
 exception when check_violation then null; end;
 assert not exists(select from news_items where id=i);
 assert commit_reader_publication(r,st,tok,1,rows,job,brief,'{}');
 assert not exists(select from digest_publications where report_date=issue-9);
 insert into digest_card_jobs(key,story_cluster_id,material,issued) values('a',c,'{}',issue),('b',c,'{}',issue);
 assert claim_card_job(0.001) is null;
 assert claim_card_job(0.002)->>'key'='a';
 assert claim_card_job(0.002) is null;
 assert claim_card_job(0.004)->>'key'='b';
 assert (select reserved from digest_card_budget where day=issue)=0.004;
 assert not commit_reader_publication(r,st,tok,1,rows,job,brief,'{}');
 update digest_runs set status='failed' where id=r;
 assert jsonb_array_length(today_headings(issue,clock_timestamp()))=1;
 assert (select published_at from digest_publications where digest_run_id=r)=(select finished_at from pipeline_stage_runs where id=st);
 perform mark_today(u,r);
 assert vote_on_story(u,i,'topic','more',null,r);
 assert vote_on_story(u,i,'source','less',other,r);
 assert vote_on_story(u,i,'source','less',other,r);
 assert not vote_on_story(u,i,'source','less',gen_random_uuid(),r);
 assert vote_on_story(b,i,'source','more',src,r);
 assert (select count(*) from reader_preference_signals where user_id=u)=2;
 assert vote_on_story(u,i,'source',null,other,r);
 assert (select count(*) from reader_preference_signals where user_id=u and dimension='topic')=1;
 assert exists(select from reader_preference_signals where user_id=b);
 insert into digest_runs(report_date,trigger_type,status) values(issue,'manual','running') returning id into r;
 insert into pipeline_stage_runs(digest_run_id,stage_name,status,attempt_count)
   values(r,'reader_publication','running',1) returning id into st;
 assert commit_reader_publication(r,st,null,1,'[]',job,brief,'{}');
 assert jsonb_array_length(today_headings(issue,clock_timestamp()))=1;
 assert ('2026-03-29 01:05+00'::timestamptz at time zone 'Europe/Warsaw')::time='03:05'::time;
end $$;
rollback;
