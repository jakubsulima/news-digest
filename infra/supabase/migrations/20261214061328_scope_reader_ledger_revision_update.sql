-- PostgREST rejects unqualified updates, including those executed by triggers.
create or replace function private.bump_reader_ledger_revision() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
begin
  update private.reader_ledger_revision
  set revision = gen_random_uuid()
  where singleton = true;
  return null;
end $$;
