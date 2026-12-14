begin;
do $$
declare c uuid:=gen_random_uuid(); i uuid:=gen_random_uuid(); r uuid; before uuid; history jsonb;
begin
 -- Plain PostgreSQL allows an unfiltered UPDATE that production rejects.
 -- Use a second row only in this rolled-back fixture to detect that regression.
 alter table private.reader_ledger_revision drop constraint reader_ledger_revision_singleton_check;
 insert into private.reader_ledger_revision(singleton) values(false);
 select revision into strict before from private.reader_ledger_revision where not singleton;
 delete from public.digest_publications where digest_run_id = gen_random_uuid();
 assert before = (select revision from private.reader_ledger_revision where not singleton),
   'Ledger invalidation must target only the singleton row';
 delete from private.reader_ledger_revision where not singleton;
 assert not has_function_privilege('authenticated','public.reader_story_history_v1(uuid,uuid)','execute');
 for n in 1..5 loop
   r:=gen_random_uuid();
   insert into digest_publications(digest_run_id,report_date,story_cluster_id,news_item_id,position,published_at,category,score,card)
   values(r,current_date,c,i,1,now()+n*interval '1 minute','AI',10,
     jsonb_build_object('title','title','summary',case when n=1 then 'older' else 'same' end,'source_variants','[]'::jsonb));
 end loop;
 history:=reader_story_history_v1(r,i);
 assert jsonb_array_length(history)=2 and history#>>'{1,summary}'='older';
 select revision into before from reader_edition_v1(null,r);
 delete from digest_publications where digest_run_id<>r;
 assert before<>(select revision from reader_edition_v1(null,r));
 assert jsonb_array_length(reader_story_history_v1(r,i))=1;
end $$;
rollback;
