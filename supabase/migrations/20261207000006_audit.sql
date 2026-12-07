-- 1.6 Audit log: append-only record of writes to the core tables.

create table public.audit_log (
  id         bigint generated always as identity primary key,
  actor      uuid,  -- auth.uid() of the end user; null for service/system writes
  action     text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  table_name text not null,
  row_id     text not null,
  old_data   jsonb,
  new_data   jsonb,
  at         timestamptz not null default now()
);
create index audit_log_table_row_idx on public.audit_log (table_name, row_id);
create index audit_log_at_idx on public.audit_log (at);

alter table public.audit_log enable row level security;
create policy audit_log_admin_select on public.audit_log
  for select to authenticated using ((select public.is_admin()));
-- Append-only from the API's point of view: only the trigger writes.
revoke insert, update, delete, truncate on public.audit_log from anon, authenticated;

create function public.audit_trigger() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  rec jsonb := to_jsonb(coalesce(new, old));
begin
  insert into public.audit_log (actor, action, table_name, row_id, old_data, new_data)
  values (
    (select auth.uid()),
    tg_op,
    tg_table_name,
    coalesce(rec->>'id', (rec->>'user_id') || ':' || (rec->>'dialect_id')),
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return null;
end $$;
revoke execute on function public.audit_trigger() from public, anon, authenticated;

create trigger audit after insert or update or delete on public.lexemes
  for each row execute function public.audit_trigger();
create trigger audit after insert or update or delete on public.dialect_forms
  for each row execute function public.audit_trigger();
create trigger audit after insert or update or delete on public.profiles
  for each row execute function public.audit_trigger();
create trigger audit after insert or update or delete on public.contributor_dialects
  for each row execute function public.audit_trigger();
