-- Run as postgres after installation. All fixtures and cleanup are rolled back.
begin;
do $$
declare
  v_run uuid;
  v_user uuid;
  v_clusters uuid[] := array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid()];
  v_articles uuid[] := array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid()];
  v_result jsonb;
  v_index integer;
begin
  if exists (select 1 from public.digest_runs where status in ('queued', 'running')) then
    raise exception 'Run maintenance regression checks while the digest pipeline is idle';
  end if;
  select id into strict v_user from auth.users order by created_at limit 1;
  insert into public.digest_runs (report_date, trigger_type, status, finished_at)
  values (current_date, 'manual', 'succeeded', now() - interval '1000 days') returning id into v_run;

  for v_index in 1..5 loop
    insert into public.story_clusters (id, story_key, category, canonical_title, canonical_url, source, last_seen_at)
    values (v_clusters[v_index], 'retention-test-' || v_clusters[v_index], 'software', 'Retention test',
      'https://example.invalid/' || v_clusters[v_index], 'Retention test',
      case when v_index = 5 then now() else now() - interval '1000 days' end);
  end loop;
  for v_index in 1..4 loop
    insert into public.articles (id, canonical_url, title, source, category, last_seen_at)
    values (v_articles[v_index], 'https://example.invalid/' || v_articles[v_index], 'Retention test',
      'Retention test', 'software', case when v_index = 4 then now() else now() - interval '1000 days' end);
  end loop;

  insert into public.reader_notes (user_id, story_cluster_id, article_id, kind, note_text,
    title_snapshot, source_snapshot, source_url_snapshot)
  values (v_user, v_clusters[4], v_articles[3], 'knowledge', 'Retention test',
    'Retention test', 'Retention test', 'https://example.invalid/');

  insert into public.digest_recommendation_decisions (digest_run_id, story_cluster_id, policy_version,
    eligible, selected, candidate_rank, selection_rank, score, created_at)
  values
    (v_run, v_clusters[3], 'retention-test-selected', true, true, 1, 1, 1, now() - interval '1000 days'),
    (v_run, v_clusters[5], 'retention-test-old', true, false, 1, null, 1, now() - interval '1000 days'),
    (v_run, v_clusters[5], 'retention-test-recent', true, false, 1, null, 1, now());

  v_result := private.cleanup_pipeline_memory(1);
  if v_result->>'story_clusters' <> '1' or v_result->>'articles' <> '1'
     or v_result->>'unselected_decisions' <> '1' then
    raise exception 'Batch bounds/old decision cleanup failed: %', v_result;
  end if;

  perform private.cleanup_pipeline_memory();
  if exists (select 1 from public.story_clusters where id in (v_clusters[1], v_clusters[2]))
     or exists (select 1 from public.articles where id in (v_articles[1], v_articles[2])) then
    raise exception 'Expired unused records survived cleanup';
  end if;
  if (select count(*) from public.story_clusters where id = any(v_clusters)) <> 3
     or (select count(*) from public.articles where id = any(v_articles)) <> 2
     or (select count(*) from public.digest_recommendation_decisions where digest_run_id = v_run) <> 2
     or not exists (select 1 from public.reader_notes where story_cluster_id = v_clusters[4] and article_id = v_articles[3]) then
    raise exception 'Selected decisions, notes, linked records, or recent data were changed';
  end if;

  update public.digest_runs set status = 'queued' where id = v_run;
  v_result := private.cleanup_pipeline_memory();
  if v_result->>'skipped' is distinct from 'active_digest_run' then
    raise exception 'Active digest guard failed: %', v_result;
  end if;
end;
$$;
rollback;
