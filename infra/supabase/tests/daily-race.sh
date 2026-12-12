#!/usr/bin/env bash
# Run only against an ephemeral database. Leaves one completed fixture run.
set -euo pipefail
db=(docker exec -i "${1:?container}" psql -U postgres -d "${2:?database}" -XAtq -v ON_ERROR_STOP=1)
read -r run stage token < <("${db[@]}" <<'SQL'
with r as (
 insert into digest_runs(report_date,trigger_type,status,metadata)
 values(current_date,'manual','running','{"pipelineVersion":2}') returning id
)
insert into pipeline_stage_runs(digest_run_id,stage_name,status,attempt_count,lease_token,lease_expires_at)
select id,'reader_publication','running',1,gen_random_uuid(),now()+interval '60 seconds' from r
returning concat_ws(' ',digest_run_id,id,lease_token);
SQL
)
publish() {
 "${db[@]}" <<SQL
begin;
select commit_reader_publication('$run','$stage','$token',1,'[]',
 '{"status":"pending","input_hash":"fixture","input_payload":{},"prompt_version":"test"}',
 '{"summary":"Test","reading_time_minutes":1,"coverage_note":"test","highlights":[],"sections":[],"watchlist":[]}', '{}');
select pg_sleep(0.3);
commit;
SQL
}
result=$( { publish & a=$!; publish & b=$!; wait "$a"; wait "$b"; } | sort | tr -d '\n')
[[ "$result" = ft ]]
"${db[@]}" -c "update digest_runs set status='succeeded' where id='$run'"
echo "One commit, one rejected retry."
