-- Isolated test database only. Seed a confirmed reader before running.
begin;
do $$
declare
  operator uuid;
  run uuid;
  n integer;
begin
  select u.id into strict operator from auth.users u limit 1;
  delete from private.digest_schedule;
  insert into private.digest_schedule(slot,operator_id) values ('07:00',operator),('17:00',operator);
  assert private.start_due_edition('2026-12-26 05:59Z') is null;
  run := private.start_due_edition('2026-12-26 06:00Z');
  assert exists(select from public.digest_runs where id=run and trigger_type='scheduled' and started_by_user_id=operator);
  assert (select count(*)=8 from public.pipeline_stage_runs where digest_run_id=run);
  assert private.start_due_edition('2026-12-26 16:00Z') is null;
  update public.digest_runs set status='succeeded' where id=run;
  assert private.start_due_edition('2026-12-26 06:01Z') is null;
  assert private.start_due_edition('2026-12-26 16:30Z') is null;
  assert private.start_due_edition('2026-06-26 15:05Z') is not null;
  assert not has_function_privilege('authenticated','public.claim_edition_alerts()','execute');
  assert public.edition_device(operator,'https://web.push.apple.com/test','enable','{}','pl');
  insert into public.digest_summaries(digest_run_id,digest_date,summary,highlights,generation_kind)
    values(run,'2026-12-26','Test','[]','fallback');
  assert not exists(select from public.claim_edition_alerts());
  update public.digest_summaries set generation_kind='ai' where digest_run_id=run;
  update public.digest_summaries set generation_kind='ai' where digest_run_id=run;
  select count(*) into n from public.claim_edition_alerts();
  assert n=1;
  assert not exists(select from public.claim_edition_alerts());
  assert public.edition_device(operator,'https://web.push.apple.com/test','disable','{}','pl');
  assert not exists(select from private.edition_alerts where run_id=run);
end $$;
rollback;
