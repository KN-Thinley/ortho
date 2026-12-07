begin;
\ir _helpers.psql
select plan(16);

insert into public.dialects (code, name_en, name_dz) values ('brk', 'Brokpa', E'འབྲོག་པ');
create temp table ids (name text primary key, uid uuid);
grant select on ids to public;
insert into ids values
  ('admin',  pg_temp.make_user('admin@x.bt', 'admin', true, '{}')),
  ('admin2', pg_temp.make_user('admin2@x.bt', 'admin', true, '{}')),
  ('c',      pg_temp.make_user('c@x.bt', 'contributor', true, '{tsj}'));
create function pg_temp.uid(n text) returns uuid language sql as $$ select uid from ids where name = n $$;
grant execute on function pg_temp.uid(text) to public;
create function pg_temp.dialect(c text) returns smallint language sql as $$ select id from public.dialects where code = c $$;
grant execute on function pg_temp.dialect(text) to public;

-- ---------- contributors cannot use admin RPCs ----------
select pg_temp.login(pg_temp.uid('c'));
select throws_ok($$ select public.admin_update_user(pg_temp.uid('c'), 'C', 'admin', '{}') $$, '42501', null,
  'contributor cannot call admin_update_user');
select throws_ok($$ select public.admin_set_user_active(pg_temp.uid('admin'), false) $$, '42501', null,
  'contributor cannot call admin_set_user_active');
reset role;

-- ---------- admin_update_user ----------
select pg_temp.login(pg_temp.uid('admin'));
select lives_ok($$ select public.admin_update_user(pg_temp.uid('c'), '  Sonam  ', 'contributor',
  array[pg_temp.dialect('brk')]) $$, 'admin can update a user');
reset role;
select results_eq(
  $$ select display_name, role::text from public.profiles where id = pg_temp.uid('c') $$,
  $$ values ('Sonam'::text, 'contributor'::text) $$, 'name is trimmed and saved');
select results_eq(
  $$ select dialect_id from public.contributor_dialects where user_id = pg_temp.uid('c') $$,
  $$ values (pg_temp.dialect('brk')) $$, 'dialects are replaced, not appended');
select ok(exists(select 1 from public.audit_log where table_name = 'profiles' and actor = pg_temp.uid('admin')
  and row_id = pg_temp.uid('c')::text), 'audit records the acting admin');

select pg_temp.login(pg_temp.uid('admin'));
select throws_ok($$ select public.admin_update_user(pg_temp.uid('admin'), 'Me', 'contributor', '{}') $$,
  'OR002', null, 'admin cannot remove their own admin role');
select throws_ok($$ select public.admin_update_user(gen_random_uuid(), 'Nobody', 'contributor', '{}') $$,
  'P0002', null, 'unknown user is reported');
select throws_ok($$ select public.admin_update_user(pg_temp.uid('c'), '   ', 'contributor', '{}') $$,
  '23514', null, 'blank name rejected');
select throws_ok($$ select public.admin_update_user(pg_temp.uid('c'), 'C', 'contributor', array[999::smallint]) $$,
  '23503', null, 'unknown dialect rejected');
select lives_ok($$ select public.admin_update_user(pg_temp.uid('admin2'), 'Admin Two', 'contributor', '{}') $$,
  'admin can demote another admin while one remains');
reset role;

-- ---------- admin_set_user_active ----------
select pg_temp.login(pg_temp.uid('admin'));
select throws_ok($$ select public.admin_set_user_active(pg_temp.uid('admin'), false) $$,
  'OR002', null, 'admin cannot deactivate themselves');
select lives_ok($$ select public.admin_set_user_active(pg_temp.uid('c'), false) $$, 'admin can deactivate a user');
reset role;
select is((select is_active from public.profiles where id = pg_temp.uid('c')), false, 'deactivation saved');

-- last active admin: make admin2 admin again but inactive; admin is the only active admin
update public.profiles set role = 'admin', is_active = false where id = pg_temp.uid('admin2');
select pg_temp.login(pg_temp.uid('admin2'));
select throws_ok($$ select public.admin_set_user_active(pg_temp.uid('admin'), false) $$,
  '42501', null, 'inactive admin is not an admin');
reset role;
-- simulate: another active admin tries to demote the last *other* admin
update public.profiles set is_active = true where id = pg_temp.uid('admin2');
update public.profiles set is_active = false where id = pg_temp.uid('admin');
select pg_temp.login(pg_temp.uid('admin2'));
select throws_ok($$ select public.admin_update_user(pg_temp.uid('admin2'), 'A2', 'contributor', '{}') $$,
  'OR002', null, 'self-demotion blocked even when another admin exists but is inactive');
reset role;

select * from finish();
rollback;
