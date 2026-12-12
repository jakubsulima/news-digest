-- Preserve news referenced by retained daily editions, including the last available day.
do $migration$
declare
  routine regprocedure := to_regprocedure('private.cleanup_digest_maintenance(integer)');
  definition text;
  replacement text;
begin
  if routine is null then return; end if;
  definition := pg_get_functiondef(routine);
  if position('public.digest_publications' in definition) > 0 then return; end if;
  replacement := replace(definition,
    'where item.last_selected_at < now() - interval ''90 days''',
    'where item.last_selected_at < now() - interval ''90 days''
      and not exists (select from public.digest_publications p where p.news_item_id=item.id)');
  if replacement = definition then raise exception 'Unexpected maintenance definition'; end if;
  execute replacement;
end;
$migration$;
