-- Alternative to scripts/bootstrap-admin.ts, for the Supabase SQL editor.
--
-- 1. Dashboard → Authentication → Users → "Add user" → "Create new user":
--    enter your email and a password, tick "Auto Confirm User".
-- 2. Replace the email below and run this whole file in the SQL editor.

with me as (
  select id from auth.users where email = lower('YOUR_EMAIL@example.bt')
)
update public.profiles
   set role = 'admin', is_active = true, must_change_password = false
 where id = (select id from me);

insert into public.contributor_dialects (user_id, dialect_id)
select u.id, d.id
  from auth.users u cross join public.dialects d
 where u.email = lower('YOUR_EMAIL@example.bt') and d.is_active
on conflict do nothing;

-- Check: should return one row with role = admin.
select p.display_name, p.role, p.is_active
  from public.profiles p join auth.users u using (id)
 where u.email = lower('YOUR_EMAIL@example.bt');
