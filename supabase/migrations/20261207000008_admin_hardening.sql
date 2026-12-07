-- Concurrency fix for the admin RPCs: two admins could deactivate/demote each other at the same
-- moment (each check passes under READ COMMITTED). Both RPCs now lock the
-- active admin rows first; the is_admin() check that follows runs with a
-- fresh snapshot, so the second caller sees it has lost admin and fails.
--
-- Sessions need no extra handling here: GoTrue revokes refresh tokens on an
-- admin password change and refuses refresh for banned users, and RLS plus
-- the DAL read is_active / must_change_password from the database.

create or replace function public.lock_admins() returns void
language sql security definer set search_path = '' as $$
  select null from public.profiles where role = 'admin' and is_active for update;
$$;
revoke execute on function public.lock_admins() from public, anon;
grant execute on function public.lock_admins() to authenticated;

create or replace function public.admin_update_user(
  p_user uuid,
  p_display_name text,
  p_role public.user_role,
  p_dialect_ids smallint[]
) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  perform public.lock_admins();
  if not public.is_admin() then
    raise exception 'Only admins can update users' using errcode = '42501';
  end if;
  if p_user = (select auth.uid()) and p_role <> 'admin' then
    raise exception 'You cannot remove your own admin role' using errcode = 'OR002';
  end if;

  update public.profiles
     set display_name = btrim(p_display_name), role = p_role
   where id = p_user;
  if not found then
    raise exception 'User not found' using errcode = 'P0002';
  end if;

  delete from public.contributor_dialects
   where user_id = p_user and dialect_id <> all (coalesce(p_dialect_ids, '{}'));
  insert into public.contributor_dialects (user_id, dialect_id)
  select p_user, d from unnest(coalesce(p_dialect_ids, '{}')) as d
  on conflict do nothing;
end $$;

create or replace function public.admin_set_user_active(p_user uuid, p_active boolean) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  perform public.lock_admins();
  if not public.is_admin() then
    raise exception 'Only admins can change account status' using errcode = '42501';
  end if;
  if p_user = (select auth.uid()) and not p_active then
    raise exception 'You cannot deactivate your own account' using errcode = 'OR002';
  end if;

  update public.profiles set is_active = p_active where id = p_user;
  if not found then
    raise exception 'User not found' using errcode = 'P0002';
  end if;
end $$;
