create table private.edition_devices (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  keys jsonb not null,
  locale text not null check (locale in ('pl','en'))
);
create index on private.edition_devices(owner_id);
create table private.edition_alerts (
  run_id uuid references public.digest_runs(id) on delete cascade,
  device_id uuid references private.edition_devices(id) on delete cascade,
  created_at timestamptz not null default now(),
  due_at timestamptz default now(),
  attempts int not null default 0,
  primary key (run_id,device_id)
);
create index on private.edition_alerts(device_id);
create index on private.edition_alerts(due_at) where due_at is not null;
revoke all on private.edition_devices, private.edition_alerts from public, anon, authenticated;

create function public.edition_device(p_owner uuid,p_endpoint text,p_action text,p_keys jsonb,p_locale text)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
begin
  if p_action='enable' then
    insert into private.edition_devices(owner_id,endpoint,keys,locale)
    values(p_owner,p_endpoint,p_keys,p_locale)
    on conflict(endpoint) do update set keys=excluded.keys,locale=excluded.locale
      where edition_devices.owner_id=p_owner;
    return found;
  elsif p_action='disable' then
    delete from private.edition_devices where owner_id=p_owner and endpoint=p_endpoint;
    return true;
  end if;
  return exists(select from private.edition_devices where owner_id=p_owner and endpoint=p_endpoint);
end $$;

create function private.queue_edition_alerts() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
begin
  insert into private.edition_alerts(run_id,device_id)
    select new.digest_run_id,id from private.edition_devices
    on conflict do nothing;
  return new;
end $$;
create trigger edition_ready after insert or update of generation_kind on public.digest_summaries
for each row when (new.generation_kind='ai' and btrim(new.summary)<>'')
execute function private.queue_edition_alerts();

create function public.claim_edition_alerts() returns table(
  run_id uuid, device_id uuid, endpoint text, keys jsonb, locale text, email text, attempt int
) language sql security definer set search_path=pg_catalog as $$
  with batch as (
    select a.run_id,a.device_id from private.edition_alerts a
    where a.due_at<=now() and a.created_at>now()-interval '2 hours'
    order by a.created_at limit 10 for update skip locked
  ), claimed as (
    update private.edition_alerts a set attempts=attempts+1,
      due_at=case when attempts<2 then now()+interval '3 minutes' end
    from batch b where a.run_id=b.run_id and a.device_id=b.device_id
    returning a.*
  )
  select c.run_id,c.device_id,d.endpoint,d.keys,d.locale,u.email::text,c.attempts
  from claimed c join private.edition_devices d on d.id=c.device_id
  join auth.users u on u.id=d.owner_id
  where u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
$$;

create function public.finish_edition_alert(p_run uuid,p_device uuid,p_expired boolean)
returns void language plpgsql security definer set search_path=pg_catalog as $$
begin
  if p_expired then
    delete from private.edition_devices where id=p_device;
  else
    update private.edition_alerts set due_at=null where run_id=p_run and device_id=p_device;
  end if;
end $$;
revoke execute on function private.queue_edition_alerts() from public,anon,authenticated;
revoke execute on function public.edition_device(uuid,text,text,jsonb,text), public.claim_edition_alerts(),
  public.finish_edition_alert(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.edition_device(uuid,text,text,jsonb,text), public.claim_edition_alerts(),
  public.finish_edition_alert(uuid,uuid,boolean) to service_role;
