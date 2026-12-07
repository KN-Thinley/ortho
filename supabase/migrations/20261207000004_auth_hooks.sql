-- 1.5 Auth hooks: profile creation, claim sync, password-change completion.

-- Every new auth user gets a contributor profile that must change its password.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    left(coalesce(nullif(btrim(new.raw_user_meta_data->>'display_name'), ''), split_part(new.email, '@', 1), 'user'), 80)
  );
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Copy routing flags into app_metadata so proxy.ts can read them from the JWT
-- without a database query. app_metadata is only writable server-side.
-- These claims are for coarse routing only; RLS and the DAL read profiles.
create function public.sync_profile_claims() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update auth.users
     set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object(
           'app_role', new.role,
           'is_active', new.is_active,
           'must_change_password', new.must_change_password)
   where id = new.id;
  return null;
end $$;

create trigger profiles_sync_claims
  after insert or update of role, is_active, must_change_password on public.profiles
  for each row execute function public.sync_profile_claims();

-- Called by the change-password action after auth.updateUser succeeds.
-- This is a UX gate, not a security boundary: the user already knows the
-- temporary password, so skipping the change only hurts their own account.
create function public.complete_password_change() returns void
language sql security definer set search_path = '' as $$
  update public.profiles
     set must_change_password = false
   where id = (select auth.uid()) and is_active;
$$;

revoke execute on function public.complete_password_change() from public, anon;
grant execute on function public.complete_password_change() to authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.sync_profile_claims() from public, anon, authenticated;
