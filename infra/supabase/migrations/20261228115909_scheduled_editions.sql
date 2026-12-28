-- Only the database operator can configure the shared schedule.
create table private.digest_schedule (
  slot time primary key,
  operator_id uuid not null references auth.users(id) on delete cascade,
  last_started date
);
revoke all on private.digest_schedule from public, anon, authenticated;

create function private.start_due_edition(p_now timestamptz default now())
returns uuid language plpgsql set search_path = pg_catalog as $$
declare
  local_now timestamp := p_now at time zone 'Europe/Warsaw';
  due private.digest_schedule;
  started public.digest_runs;
begin
  select s.* into due from private.digest_schedule s
    join auth.users u on u.id = s.operator_id
    where s.last_started is distinct from local_now::date
      and local_now - (local_now::date + s.slot) >= interval '0 minutes'
      and local_now - (local_now::date + s.slot) < interval '30 minutes'
      and u.deleted_at is null and (u.banned_until is null or u.banned_until <= p_now)
    order by s.slot limit 1 for update of s skip locked;
  if not found then return null; end if;
  -- Serialize against manual inserts before assigning the trigger type.
  lock table public.digest_runs in share row exclusive mode;
  if exists(select from public.digest_runs where status in ('queued','running')) then return null; end if;
  started := public.create_or_get_digest_run_v2(due.operator_id,local_now::date,true);
  update public.digest_runs set trigger_type='scheduled' where id=started.id;
  update private.digest_schedule set last_started=local_now::date where slot=due.slot;
  return started.id;
end $$;
revoke all on function private.start_due_edition(timestamptz) from public, anon, authenticated;
