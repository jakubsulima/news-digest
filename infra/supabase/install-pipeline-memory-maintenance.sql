-- Install on hosted Supabase with pg_cron enabled. Safe to run again.
-- Keep this separate from digest-data-maintenance: only the three tables
-- covered by the November 2026 cleanup are retention targets here.
create or replace function private.cleanup_pipeline_memory(p_batch_size integer default 5000)
returns jsonb
language plpgsql
security invoker
set search_path = ''
set lock_timeout = '2s'
as $$
declare
  v_decisions integer;
  v_clusters integer;
  v_articles integer;
begin
  if p_batch_size is null or p_batch_size < 1 or p_batch_size > 5000 then
    raise exception 'p_batch_size must be between 1 and 5000';
  end if;

  if not pg_try_advisory_xact_lock(hashtextextended('private.cleanup_pipeline_memory', 0)) then
    return jsonb_build_object('skipped', 'already_running');
  end if;

  if exists (select 1 from public.digest_runs where status in ('queued', 'running')) then
    return jsonb_build_object('skipped', 'active_digest_run');
  end if;

  with targets as (
    select decision.id
    from public.digest_recommendation_decisions decision
    join public.digest_runs run on run.id = decision.digest_run_id
    where decision.created_at < now() - interval '30 days'
      and run.status in ('succeeded', 'cancelled')
      and not decision.selected
    order by decision.created_at, decision.id
    limit p_batch_size
  )
  delete from public.digest_recommendation_decisions decision
  using targets where decision.id = targets.id;
  get diagnostics v_decisions = row_count;

  with targets as (
    select cluster.id
    from public.story_clusters cluster
    where coalesce(cluster.last_seen_at, cluster.created_at) < now() - interval '90 days'
      and not exists (select 1 from public.news_items item where item.story_cluster_id = cluster.id)
      and not exists (select 1 from public.reader_notes note where note.story_cluster_id = cluster.id)
      and not exists (select 1 from public.reader_preference_signals signal where signal.story_cluster_id = cluster.id)
      and not exists (select 1 from public.reader_story_feedback feedback where feedback.story_cluster_id = cluster.id)
      and not exists (select 1 from public.reader_feed_events event where event.story_cluster_id = cluster.id)
      and not exists (select 1 from public.story_snapshots snapshot where snapshot.story_cluster_id = cluster.id)
      and not exists (
        select 1 from public.digest_recommendation_decisions decision
        where decision.story_cluster_id = cluster.id and decision.selected
      )
    order by cluster.last_seen_at, cluster.id
    limit p_batch_size
  )
  delete from public.story_clusters cluster using targets where cluster.id = targets.id;
  get diagnostics v_clusters = row_count;

  with targets as (
    select article.id
    from public.articles article
    where coalesce(article.last_seen_at, article.created_at) < now() - interval '90 days'
      and not exists (select 1 from public.reader_notes note where note.article_id = article.id)
      and not exists (select 1 from public.news_items item where item.source_url = article.canonical_url)
      and not exists (select 1 from public.enrichment_records record where record.article_id = article.id)
      and not exists (select 1 from public.story_cluster_articles link where link.article_id = article.id)
    order by article.last_seen_at, article.id
    limit p_batch_size
  )
  delete from public.articles article using targets where article.id = targets.id;
  get diagnostics v_articles = row_count;

  return jsonb_build_object(
    'unselected_decisions', v_decisions,
    'story_clusters', v_clusters,
    'articles', v_articles
  );
end;
$$;

revoke all on function private.cleanup_pipeline_memory(integer) from public, anon, authenticated, service_role;

-- Reuse deleted space promptly without a scheduled VACUUM FULL/table rewrite.
alter table public.digest_recommendation_decisions set (autovacuum_vacuum_scale_factor = 0.05, autovacuum_analyze_scale_factor = 0.02);
alter table public.story_clusters set (autovacuum_vacuum_scale_factor = 0.05, autovacuum_analyze_scale_factor = 0.02);
alter table public.articles set (autovacuum_vacuum_scale_factor = 0.05, autovacuum_analyze_scale_factor = 0.02);
alter table public.story_cluster_articles set (autovacuum_vacuum_scale_factor = 0.05, autovacuum_analyze_scale_factor = 0.02);
alter table public.story_cluster_sources set (autovacuum_vacuum_scale_factor = 0.05, autovacuum_analyze_scale_factor = 0.02);

select cron.schedule(
  'digest-pipeline-memory-maintenance',
  '30 3 * * *',
  'select private.cleanup_pipeline_memory()'
);
