-- psql -v operator_id=... -v slots=07:00,17:00 -f install-digest-schedule.sql
\set ON_ERROR_STOP on
\if :{?slots}
\else
\set slots 07:00,17:00
\endif
begin;
do $$ begin
  if not exists(select from cron.job where jobname='digest-stage-watchdog-v2' and active)
    then raise exception 'Install the digest watchdog first'; end if;
end $$;
delete from private.digest_schedule where slot <> all(string_to_array(:'slots', ',')::time[]);
insert into private.digest_schedule(slot,operator_id)
select unnest(string_to_array(:'slots', ',')::time[]), :'operator_id'::uuid
on conflict(slot) do update set operator_id=excluded.operator_id;
select cron.schedule('digest-editions-v2','* * * * *','select private.start_due_edition()');
commit;
