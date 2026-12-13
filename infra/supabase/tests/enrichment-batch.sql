begin;
do $$
declare
 r uuid; st uuid; tok uuid:=gen_random_uuid(); batch jsonb;
begin
 assert not has_function_privilege('authenticated','public.save_enrichment_batch_v1'::regproc::oid,'execute');
 insert into digest_runs(report_date,trigger_type,status,metadata) values(current_date,'manual','running','{"pipelineVersion":2}') returning id into r;
 insert into pipeline_stage_runs(digest_run_id,stage_name,status,attempt_count,lease_token,lease_expires_at)
   values(r,'enrichment','running',1,tok,now()+interval '1 minute') returning id into st;
 with inserted as (
   insert into articles(canonical_url,title,source,category,metadata)
   select 'https://example.test/'||i,'t','s','c',jsonb_build_object('lastDigestRunId',r,'keep',true)
   from generate_series(1,4) i returning id
 )
 select jsonb_agg(jsonb_build_object('article_id',id,'content_mode','unknown','status','empty','metadata','{}'::jsonb,
   'copy_version',2,'has_audio',false,'has_video',false,'fetched_at',now(),'enriched_word_count',0)) into batch from inserted;
 begin
   perform save_enrichment_batch_v1(r,st,tok,batch #- '{2,metadata}');
   raise exception 'partial write';
 exception when not_null_violation then null; end;
 assert not exists(select from articles where metadata ? 'readerCopyVersion');
 begin
   perform save_enrichment_batch_v1(r,st,tok,jsonb_set(batch,'{1,article_id}',to_jsonb(gen_random_uuid())));
   raise exception 'foreign article accepted';
 exception when raise_exception then assert sqlerrm='invalid run articles'; end;
 perform save_enrichment_batch_v1(r,st,tok,batch);
 update enrichment_records set metadata='{"prior":true}' where digest_run_id=r;
 perform save_enrichment_batch_v1(r,st,tok,batch);
 assert (select count(*)=4 from enrichment_records where digest_run_id=r and metadata ? 'prior');
 assert (select count(*)=4 from articles where metadata @> '{"readerCopyVersion":2,"keep":true}');
 update pipeline_stage_runs set lease_expires_at=now() where id=st;
 begin
   perform save_enrichment_batch_v1(r,st,tok,batch);
   raise exception 'expired lease accepted';
 exception when raise_exception then assert sqlerrm='lease_lost'; end;
end $$;
rollback;
