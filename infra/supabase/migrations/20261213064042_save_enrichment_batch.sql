create function public.save_enrichment_batch_v1(p_run uuid,p_stage uuid,p_token uuid,p_batch jsonb)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare affected int;
begin
 if jsonb_typeof(p_batch) is distinct from 'array' or jsonb_array_length(p_batch) not between 1 and 4 then
   raise exception 'invalid batch';
 end if;
 perform 1 from public.pipeline_stage_runs s join public.digest_runs r on s.digest_run_id=r.id
 where s.id=p_stage and r.id=p_run and r.metadata->>'pipelineVersion'='2'
   and r.status='running' and s.stage_name='enrichment' and s.status='running'
   and s.lease_token=p_token and s.lease_expires_at>clock_timestamp() for update of s;
 if not found then raise exception 'lease_lost'; end if;

 update public.articles a set
   content_mode=x.content_mode, content_mode_reason=x.content_mode_reason,
   enriched_description=x.enriched_description,enriched_fetched_at=x.fetched_at,
   enriched_text=x.enriched_text,enriched_word_count=x.enriched_word_count,
   enrichment_status=x.status,has_audio=x.has_audio,has_video=x.has_video,
   metadata=a.metadata || jsonb_build_object('readerCopyVersion',x.copy_version)
 from jsonb_to_recordset(p_batch) x(article_id uuid,content_mode text,content_mode_reason text,
   enriched_description text,fetched_at timestamptz,enriched_text text,enriched_word_count int,
   status text,has_audio boolean,has_video boolean,copy_version int)
 where a.id=x.article_id and a.metadata->>'lastDigestRunId'=p_run::text;
 get diagnostics affected=row_count;
 if affected<>jsonb_array_length(p_batch) then raise exception 'invalid run articles'; end if;

 insert into public.enrichment_records as e(digest_run_id,article_id,status,fetched_at,error_message,metadata)
 select p_run,article_id,status,fetched_at,error_message,metadata
 from jsonb_to_recordset(p_batch) x(article_id uuid,status text,fetched_at timestamptz,error_message text,metadata jsonb)
 on conflict (digest_run_id,article_id) do update set status=excluded.status,
   fetched_at=excluded.fetched_at,error_message=excluded.error_message,metadata=e.metadata || excluded.metadata;

 if not exists(select from public.pipeline_stage_runs where id=p_stage and lease_expires_at>clock_timestamp())
 then raise exception 'lease_lost'; end if;
end $$;
revoke all on function public.save_enrichment_batch_v1 from public,anon,authenticated;
grant execute on function public.save_enrichment_batch_v1 to service_role;
