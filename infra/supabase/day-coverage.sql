with sample as (
select r.report_date issue_date,r.id,r.status,f.metrics f,s.metrics s,p.metrics p,p.status publication,
round(extract(epoch from p.finished_at-r.created_at)) seconds,j.status ai
from digest_runs r
left join pipeline_stage_runs f on f.digest_run_id=r.id and f.stage_name='source_fetch'
left join pipeline_stage_runs s on s.digest_run_id=r.id and s.stage_name='editorial_scoring'
left join pipeline_stage_runs p on p.digest_run_id=r.id and p.stage_name='reader_publication'
left join digest_brief_jobs j on j.digest_run_id=r.id
where r.report_date between date '2026-11-28' and date '2026-12-11'
), active as (
select t.*,d.story_cluster_id,d.eligible,d.selected,d.eligibility_reasons,d.selection_reasons,d.score_components
from sample t left join digest_recommendation_decisions d on d.digest_run_id=t.id and d.policy_version=t.s->>'activeRecommendationPolicy'
)
select issue_date,status,seconds,f->>'sourcesConfigured' channels,f->>'sourcesSucceeded' ok,f->>'parsedItemCount' rss,f->>'skippedUndatedItemCount' undated,f->>'skippedOldItemCount' old,
s->>'storyCount' stories,s->>'skippedWithoutReadableTextCount' missing_text,count(story_cluster_id) decisions,count(*) filter(where eligible) eligible,count(*) filter(where selected) selected,p->>'publishedCount' published,p->>'briefInputCount' input,ai,
(select count(distinct b.story_cluster_id) from active b where b.issue_date=a.issue_date and b.selected and b.publication='succeeded') daily
from active a group by issue_date,id,status,seconds,f,s,p,ai order by issue_date,id;

with sample as (
select r.report_date issue_date,r.id,r.status,f.metrics f,s.metrics s,p.metrics p,p.status publication,
round(extract(epoch from p.finished_at-r.created_at)) seconds,j.status ai
from digest_runs r
left join pipeline_stage_runs f on f.digest_run_id=r.id and f.stage_name='source_fetch'
left join pipeline_stage_runs s on s.digest_run_id=r.id and s.stage_name='editorial_scoring'
left join pipeline_stage_runs p on p.digest_run_id=r.id and p.stage_name='reader_publication'
left join digest_brief_jobs j on j.digest_run_id=r.id
where r.report_date between date '2026-11-28' and date '2026-12-11'
), active as (
select t.*,d.story_cluster_id,d.eligible,d.selected,d.eligibility_reasons,d.selection_reasons,d.score_components
from sample t left join digest_recommendation_decisions d on d.digest_run_id=t.id and d.policy_version=t.s->>'activeRecommendationPolicy'
)
select score_components->>'feed' feed,coalesce(eligibility_reasons->>0,selection_reasons->>0,'unrecorded') as reason,eligibility_reasons||selection_reasons tags,count(*) as n from active where not selected group by 1,2,3 order by 1,2;

with data as (select o.source_name, count(*) runs,count(*) filter(where o.status='succeeded') ok,sum(o.eligible_item_count) rss,sum(o.selected_story_count) selected,sum(o.confirmation_story_count) confirmations
from public.source_run_observations o join digest_runs r on r.id=o.digest_run_id where r.report_date between date '2026-11-28' and date '2026-12-11' and o.source_name in ('EU Commission Press Corner','Euronews World','OSW','Bankier Wiadomości','300Gospodarka') group by 1)
select data.*,(select count(distinct u.story_cluster_id) from story_updates u join digest_runs r on r.id=u.digest_run_id join pipeline_stage_runs p on p.digest_run_id=r.id and p.stage_name='reader_publication' and p.status='succeeded' where u.snapshot->>'source'=data.source_name and r.report_date between date '2026-11-28' and date '2026-12-11' and (u.snapshot->>'title'||' '||(u.snapshot->>'summary')) ~* '\m(polsk|polsce|poland|polish|sejm|ue\M|eu\M|unia europej|unii europej|european (commission|union|parliament|council)|komisja europej|bruks|brussel)') relevant from data;

-- Counterfactual only. Publisher caps and pairwise duplicate checks need original snapshots.
with sample as (
select r.report_date issue_date,r.id,r.status,f.metrics f,s.metrics s,p.metrics p,p.status publication,
round(extract(epoch from p.finished_at-r.created_at)) seconds,j.status ai
from digest_runs r
left join pipeline_stage_runs f on f.digest_run_id=r.id and f.stage_name='source_fetch'
left join pipeline_stage_runs s on s.digest_run_id=r.id and s.stage_name='editorial_scoring'
left join pipeline_stage_runs p on p.digest_run_id=r.id and p.stage_name='reader_publication'
left join digest_brief_jobs j on j.digest_run_id=r.id
where r.report_date between date '2026-11-28' and date '2026-12-11'
), active as (
select t.*,d.story_cluster_id,d.eligible,d.selected,d.eligibility_reasons,d.selection_reasons,d.score_components
from sample t left join digest_recommendation_decisions d on d.digest_run_id=t.id and d.policy_version=t.s->>'activeRecommendationPolicy'
)
 , projected as (
select a.*,d.candidate_rank, row_number() over(partition by a.id order by a.selected desc,d.candidate_rank,a.story_cluster_id) slot
from active a join digest_recommendation_decisions d on d.digest_run_id=a.id and d.story_cluster_id=a.story_cluster_id and d.policy_version=a.s->>'activeRecommendationPolicy'
where a.publication='succeeded' and (a.selected or (a.eligible and a.selection_reasons->>0='category_limit'))
)
select issue_date,count(distinct story_cluster_id) filter(where selected) existing,
count(distinct story_cluster_id) filter(where selected or slot<=30) simulated,
count(distinct story_cluster_id) filter(where not selected) candidates,
count(*) filter(where exists (select from story_snapshots s where s.digest_run_id=p.id and s.story_cluster_id=p.story_cluster_id)) saved,
count(*) total from projected p group by issue_date order by issue_date;
