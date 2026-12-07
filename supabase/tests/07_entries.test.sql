begin;
\ir _helpers.psql
select plan(20);

insert into public.dialects (code, name_en, name_dz) values ('brk', 'Brokpa', E'\u0F60\u0F56\u0FB2\u0F7C\u0F42\u0F0B\u0F54');
create temp table ids (name text primary key, uid uuid);
grant select on ids to public;
insert into ids values
  ('c',    pg_temp.make_user('c@x.bt', 'contributor', true, '{tsj}')),
  ('c2',   pg_temp.make_user('c2@x.bt', 'contributor', true, '{tsj}')),
  ('off',  pg_temp.make_user('off@x.bt', 'contributor', false, '{tsj}'));
create function pg_temp.uid(n text) returns uuid language sql as $$ select uid from ids where name = n $$;
grant execute on function pg_temp.uid(text) to public;
create function pg_temp.dialect(c text) returns smallint language sql as $$ select id from public.dialects where code = c $$;
grant execute on function pg_temp.dialect(text) to public;

-- Fixture words: dz = KA-tsheg-KHA, form = GA-tsheg-NGA.
create function pg_temp.dz() returns text language sql as $$ select E'\u0F40\u0F0B\u0F41' $$;
create function pg_temp.form() returns text language sql as $$ select E'\u0F42\u0F0B\u0F44' $$;
grant execute on function pg_temp.dz() to public;
grant execute on function pg_temp.form() to public;
create temp table got (name text primary key, id bigint);
grant all on got to public;

-- ---------- submit_entry ----------
select pg_temp.login(pg_temp.uid('c'));
insert into got select 'f1', public.submit_entry(pg_temp.dialect('tsj'), pg_temp.form(), null, null, pg_temp.dz(), ' water ', 'noun');
select isnt((select id from got where name = 'f1'), null, 'submit_entry returns the new form id');
select is((select status::text from public.dialect_forms where id = (select id from got where name = 'f1')), 'pending', 'new form is pending');
select is((select created_by from public.dialect_forms where id = (select id from got where name = 'f1')), pg_temp.uid('c'), 'form is owned by the caller');
select is((select en from public.lexemes l join public.dialect_forms f on f.lexeme_id = l.id where f.id = (select id from got where name = 'f1')),
  'water', 'English meaning is trimmed');

-- Same lexeme, written with a trailing tsheg and different case: reused, not duplicated.
insert into got select 'f2', public.submit_entry(pg_temp.dialect('tsj'), E'\u0F42\u0F0B\u0F45', 'Trashigang', null, pg_temp.dz() || E'\u0F0B', 'Water', null);
select is((select count(*)::int from public.lexemes where dz_norm = public.normalize_dz(pg_temp.dz())), 1, 'matching dz + en reuses the lexeme');

-- Attach to an existing lexeme by id.
insert into got select 'lex', lexeme_id from public.dialect_forms where id = (select id from got where name = 'f1');
insert into got select 'f3', public.submit_entry(pg_temp.dialect('tsj'), E'\u0F42\u0F0B\u0F46', null, (select id from got where name = 'lex'));
select is((select lexeme_id from public.dialect_forms where id = (select id from got where name = 'f3')),
  (select id from got where name = 'lex'), 'p_lexeme_id attaches to that lexeme');

select throws_ok($$ select public.submit_entry(pg_temp.dialect('tsj'), pg_temp.form(), null, null, pg_temp.dz(), 'water') $$,
  '23505', null, 'exact duplicate variant is refused');
select throws_ok($$ select public.submit_entry(pg_temp.dialect('tsj'), pg_temp.form(), null, 999999999) $$,
  'P0002', null, 'unknown lexeme id');
select throws_ok($$ select public.submit_entry(pg_temp.dialect('tsj'), pg_temp.form(), null, null, null, 'water') $$,
  '22023', null, 'needs a lexeme id or both dz and en');
select throws_ok($$ select public.submit_entry(pg_temp.dialect('brk'), pg_temp.form(), null, null, E'\u0F58\u0F0B\u0F49', 'fresh') $$,
  '42501', null, 'cannot submit for an unassigned dialect');
reset role;
select is((select count(*)::int from public.lexemes where en = 'fresh'), 0, 'refused submission leaves no lexeme behind');

select pg_temp.login(pg_temp.uid('off'));
select throws_ok($$ select public.submit_entry(pg_temp.dialect('tsj'), E'\u0F58\u0F0B\u0F58', null, null, E'\u0F58\u0F0B\u0F49', 'other') $$,
  '42501', null, 'inactive users cannot submit');
reset role;

-- ---------- find_duplicates ----------
select pg_temp.login(pg_temp.uid('c2'));
select is((select count(*)::int from public.find_duplicates(pg_temp.dialect('tsj'), pg_temp.dz() || ' ', pg_temp.form())), 1,
  'sees another contributor''s pending duplicate (normalized, any region)');
select is((select is_mine from public.find_duplicates(pg_temp.dialect('tsj'), pg_temp.dz(), pg_temp.form())), false, 'not mine');
select is((select count(*)::int from public.find_duplicates(pg_temp.dialect('tsj'), pg_temp.dz(), E'\u0F58\u0F0B\u0F58')), 0,
  'different form: no duplicate');
select throws_ok($$ select * from public.find_duplicates(pg_temp.dialect('brk'), pg_temp.dz(), pg_temp.form()) $$,
  '42501', null, 'cannot probe a dialect you can''t write');
reset role;
select pg_temp.login(pg_temp.uid('c'));
select is((select is_mine from public.find_duplicates(pg_temp.dialect('tsj'), pg_temp.dz(), pg_temp.form())), true, 'flags own form');
reset role;
select pg_temp.login(pg_temp.uid('off'));
select throws_ok($$ select * from public.find_duplicates(pg_temp.dialect('tsj'), pg_temp.dz(), pg_temp.form()) $$,
  '42501', null, 'inactive users cannot probe');
reset role;
select ok(not has_function_privilege('anon', 'public.find_duplicates(smallint, text, text)', 'execute'), 'anon cannot call find_duplicates');
select ok(not exists (
  select 1 from information_schema.routines r join information_schema.parameters p using (specific_name)
   where r.routine_name = 'find_duplicates' and p.parameter_mode = 'OUT' and p.parameter_name in ('created_by', 'user_id')
), 'find_duplicates does not expose who submitted');

select * from finish();
rollback;
