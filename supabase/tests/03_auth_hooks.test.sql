begin;
\ir _helpers.psql
select plan(11);

create temp table t_ids (name text primary key, uid uuid);
insert into t_ids values ('u', pg_temp.make_user('dorji@example.bt'));

select results_eq(
  $$ select display_name, role::text, is_active, must_change_password
       from public.profiles where id = (select uid from t_ids where name = 'u') $$,
  $$ values ('dorji'::text, 'contributor'::text, true, true) $$,
  'new auth user gets a contributor profile that must change password');

select is(
  (select raw_app_meta_data - 'provider' - 'providers' from auth.users where id = (select uid from t_ids where name = 'u')),
  '{"app_role": "contributor", "is_active": true, "must_change_password": true}'::jsonb,
  'profile flags are copied into app_metadata');

-- display_name falls back to the email local part when metadata is blank
insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
        'pema@example.bt', '{"display_name": "  "}', now(), now());
select is((select display_name from public.profiles p join auth.users u using (id) where u.email = 'pema@example.bt'),
  'pema', 'blank display_name falls back to email local part');

-- an over-long display name is trimmed rather than failing the whole signup
insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
        'long@example.bt', jsonb_build_object('display_name', repeat('x', 120)), now(), now());
select is((select char_length(display_name) from public.profiles p join auth.users u using (id) where u.email = 'long@example.bt'),
  80, 'long display_name is trimmed to 80 characters');

update public.profiles set is_active = false, role = 'admin' where id = (select uid from t_ids where name = 'u');
select is(
  (select raw_app_meta_data->>'is_active' from auth.users where id = (select uid from t_ids where name = 'u')),
  'false', 'deactivation syncs to app_metadata');
select is(
  (select raw_app_meta_data->>'app_role' from auth.users where id = (select uid from t_ids where name = 'u')),
  'admin', 'role change syncs to app_metadata');
update public.profiles set is_active = true, role = 'contributor' where id = (select uid from t_ids where name = 'u');

-- complete_password_change clears only the caller's flag
insert into t_ids values ('other', pg_temp.make_user('tashi@example.bt'));
select pg_temp.login((select uid from t_ids where name = 'u'));
select lives_ok($$ select public.complete_password_change() $$, 'user can complete password change');
reset role;
select is((select must_change_password from public.profiles where id = (select uid from t_ids where name = 'u')),
  false, 'flag cleared for caller');
select is((select raw_app_meta_data->>'must_change_password' from auth.users where id = (select uid from t_ids where name = 'u')),
  'false', 'cleared flag syncs to app_metadata');
select is((select must_change_password from public.profiles where id = (select uid from t_ids where name = 'other')),
  true, 'other users untouched');

select pg_temp.login_anon();
select throws_ok($$ select public.complete_password_change() $$, '42501', null, 'anon cannot call complete_password_change');
reset role;

select * from finish();
rollback;
