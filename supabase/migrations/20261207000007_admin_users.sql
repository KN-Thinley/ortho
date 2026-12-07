-- 2.x Admin user management RPCs.
--
-- SECURITY INVOKER: they run as the calling admin, so RLS admin policies
-- apply and audit_log records the admin as actor. Only auth.* operations
-- (create, ban, password) happen with the service role, in the app.
--
-- Error codes: 42501 not an admin; OR002 would change the caller's own
-- role/active state; P0002 user not found. Because the caller must be an
-- active admin and can't demote/deactivate themselves, at least one active
-- admin always remains.

create function public.admin_update_user(
  p_user uuid,
  p_display_name text,
  p_role public.user_role,
  p_dialect_ids smallint[]
) returns void
language plpgsql security invoker set search_path = '' as $$
begin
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

create function public.admin_set_user_active(p_user uuid, p_active boolean) returns void
language plpgsql security invoker set search_path = '' as $$
begin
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

revoke execute on function public.admin_update_user(uuid, text, public.user_role, smallint[]) from public, anon;
revoke execute on function public.admin_set_user_active(uuid, boolean) from public, anon;
grant execute on function public.admin_update_user(uuid, text, public.user_role, smallint[]) to authenticated;
grant execute on function public.admin_set_user_active(uuid, boolean) to authenticated;
