begin;
\ir _helpers.psql
select plan(41);

insert into public.dialects (code, name_en, name_dz) values ('brk', 'Brokpa', E'\u0F60\u0F56\u0FB2\u0F7C\u0F42\u0F0B\u0F54');
create temp table ids (name text primary key, uid uuid);
grant select on ids to public;
insert into ids values
  ('c',     pg_temp.make_user('c@x.bt', 'contributor', true, '{tsj}')),
  ('c2',    pg_temp.make_user('c2@x.bt', 'contributor', true, '{tsj}')),
  ('off',   pg_temp.make_user('off@x.bt', 'contributor', false, '{tsj}')),
  ('admin', pg_temp.make_user('admin@x.bt', 'admin', true, '{}'));
create function pg_temp.uid(n text) returns uuid language sql as $$ select uid from ids where name = n $$;
grant execute on function pg_temp.uid(text) to public;
create function pg_temp.dialect(c text) returns smallint language sql as $$ select id from public.dialects where code = c $$;
grant execute on function pg_temp.dialect(text) to public;

-- Fixture words (written as escapes): dz KA-tsheg-KHA, forms GA-tsheg-NGA etc.
create function pg_temp.dz() returns text language sql as $$ select E'\u0F40\u0F0B\u0F41' $$;
create function pg_temp.dz2() returns text language sql as $$ select E'\u0F58\u0F0B\u0F49' $$;
create function pg_temp.form() returns text language sql as $$ select E'\u0F42\u0F0B\u0F44' $$;
grant execute on function pg_temp.dz(), pg_temp.dz2(), pg_temp.form() to public;
create temp table got (name text primary key, form_id bigint, entry_no int, error text);
grant all on got to public;
create function pg_temp.submit(names text[], dialect text, rows jsonb) returns void language sql as $$
  insert into got select names[r.idx + 1], r.form_id, r.entry_no, r.error from public.submit_entries(pg_temp.dialect(dialect), rows) r
$$;
grant execute on function pg_temp.submit(text[], text, jsonb) to public;
create function pg_temp.got(n text) returns got language sql as $$ select * from got where name = n $$;
grant execute on function pg_temp.got(text) to public;

-- ---------- submit_entries ----------
select pg_temp.login(pg_temp.uid('c'));
select pg_temp.submit('{a,b,c,d}', 'tsj', jsonb_build_array(
  jsonb_build_object('dz', pg_temp.dz(), 'form', pg_temp.form(), 'en', ' water ', 'note', ' n. '),
  -- same word written with a closing shad and in other case: reuses the lexeme
  jsonb_build_object('dz', pg_temp.dz() || E'\u0F0D', 'form', E'\u0F42\u0F0B\u0F45', 'en', 'Water'),
  jsonb_build_object('dz', pg_temp.dz2(), 'form', E'\u0F42\u0F0B\u0F46', 'en', ''),
  jsonb_build_object('dz', pg_temp.dz2(), 'form', E'\u0F42\u0F0B\u0F47')));
reset role;
select is((select count(*)::int from got where form_id is not null and error is null), 4, 'saves every valid row');
select is((select array_agg(entry_no order by name) from got where name in ('a','b','c','d')),
  (select array[min(entry_no), min(entry_no) + 1, min(entry_no) + 2, min(entry_no) + 3] from got where name in ('a','b','c','d')),
  'rows get consecutive running numbers in order');
select results_eq($$ select f.status::text, f.created_by, f.note, l.en from public.dialect_forms f join public.lexemes l on l.id = f.lexeme_id
                      where f.id = (pg_temp.got('a')).form_id $$,
  $$ values ('pending'::text, pg_temp.uid('c'), 'n.'::text, 'water'::text) $$, 'pending, owned by the caller, note and English trimmed');
select is((select count(*)::int from public.lexemes where dz_norm = public.normalize_dz(pg_temp.dz())), 1, 'same dz + en reuses the lexeme');
select results_eq($$ select en, en_norm from public.lexemes where dz_norm = public.normalize_dz(pg_temp.dz2()) $$,
  $$ values (null::text, ''::text) $$, 'English is optional, and rows without it share one lexeme');

-- A batch with bad rows saves the good ones; failed rows use no number.
select pg_temp.login(pg_temp.uid('c'));
select pg_temp.submit('{dup,latin,noform,good}', 'tsj', jsonb_build_array(
  jsonb_build_object('dz', pg_temp.dz(), 'form', pg_temp.form(), 'en', 'water'),
  jsonb_build_object('dz', 'abc', 'form', E'\u0F58'),
  jsonb_build_object('dz', pg_temp.dz()),
  jsonb_build_object('dz', pg_temp.dz(), 'form', E'\u0F58\u0F0B\u0F58', 'en', 'water')));
reset role;
select is((pg_temp.got('dup')).error, 'exists', 'an exact repeat of an entry reports exists');
select is((pg_temp.got('latin')).error, 'invalid', 'non-Tibetan text reports invalid');
select is((pg_temp.got('noform')).error, 'invalid', 'a row without a form reports invalid');
select is((pg_temp.got('good')).entry_no, (pg_temp.got('d')).entry_no + 1, 'the good row is saved, with no numbers lost to failed rows');

select pg_temp.login(pg_temp.uid('c'));
select throws_ok($$ select * from public.submit_entries(pg_temp.dialect('brk'), jsonb_build_array(jsonb_build_object('dz', pg_temp.dz(), 'form', pg_temp.form()))) $$,
  '42501', null, 'cannot submit for an unassigned dialect');
select throws_ok($$ select * from public.submit_entries(pg_temp.dialect('tsj'), (select jsonb_agg(jsonb_build_object('dz', pg_temp.dz(), 'form', pg_temp.form())) from generate_series(1, 501))) $$,
  '22023', null, 'at most 500 rows at a time');
select throws_ok($$ select * from public.submit_entries(pg_temp.dialect('tsj'), '{}'::jsonb) $$, '22023', null, 'rows must be an array');
reset role;
select pg_temp.login(pg_temp.uid('off'));
select throws_ok($$ select * from public.submit_entries(pg_temp.dialect('tsj'), jsonb_build_array(jsonb_build_object('dz', pg_temp.dz(), 'form', pg_temp.form()))) $$,
  '42501', null, 'inactive users cannot submit');
reset role;

-- ---------- running numbers ----------
select pg_temp.login(pg_temp.uid('c'));
update public.dialect_forms set entry_no = 1 where id = (pg_temp.got('d')).form_id;
delete from public.dialect_forms where id = (pg_temp.got('good')).form_id;
select pg_temp.submit('{after_delete}', 'tsj', jsonb_build_array(jsonb_build_object('dz', pg_temp.dz(), 'form', E'\u0F59', 'en', 'water')));
reset role;
select is((pg_temp.got('after_delete')).entry_no, (pg_temp.got('good')).entry_no + 1, 'numbers are never reused after a delete');
select is((select entry_no from public.dialect_forms where id = (pg_temp.got('d')).form_id), (pg_temp.got('d')).entry_no,
  'numbers cannot be changed');
select pg_temp.login(pg_temp.uid('admin'));
select pg_temp.submit('{brk1}', 'brk', jsonb_build_array(jsonb_build_object('dz', pg_temp.dz(), 'form', pg_temp.form())));
reset role;
select is((pg_temp.got('brk1')).entry_no, 1, 'each dialect has its own numbering');
-- Any other clash (here: a counter out of step with the numbers) is an error, not "exists".
update public.dialect_entry_counters set last_no = 0 where dialect_id = pg_temp.dialect('brk');
select pg_temp.login(pg_temp.uid('admin'));
select throws_ok($$ select * from public.submit_entries(pg_temp.dialect('brk'), jsonb_build_array(jsonb_build_object('dz', pg_temp.dz2(), 'form', pg_temp.form()))) $$,
  '23505', null, 'only a repeated entry is reported as exists; other unique clashes raise');
reset role;
select ok((select relrowsecurity from pg_class where oid = 'public.dialect_entry_counters'::regclass), 'counters have RLS on');
select pg_temp.login(pg_temp.uid('c'));
update public.dialect_entry_counters set last_no = 0;
select is((select count(*)::int from public.dialect_entry_counters), 0, 'contributors can neither see nor reset the counters');
reset role;

-- ---------- find_form_matches ----------
select pg_temp.login(pg_temp.uid('c2'));
select results_eq(
  $$ select entry_no, en, is_mine from public.find_form_matches(pg_temp.dialect('tsj'), array[pg_temp.form() || E'\u0F0D']) $$,
  $$ select (pg_temp.got('a')).entry_no, 'water'::text, false $$,
  'finds another contributor''s pending entry with the same Tshangla spelling (normalized)');
select is((select form_norm from public.find_form_matches(pg_temp.dialect('tsj'), array[pg_temp.form() || E'\u0F0D'])),
  public.normalize_dz(pg_temp.form()), 'reports the normalized spelling it matched');
select is((select count(*)::int from public.find_form_matches(pg_temp.dialect('tsj'), array[E'\u0F5A\u0F5A'])), 0, 'new spelling: no match');
select is((select count(*)::int from public.find_form_matches(pg_temp.dialect('tsj'), array[pg_temp.form(), E'\u0F42\u0F0B\u0F46'])), 2,
  'checks many spellings at once');
select throws_ok($$ select * from public.find_form_matches(pg_temp.dialect('brk'), array[pg_temp.form()]) $$,
  '42501', null, 'cannot probe a dialect you can''t write');
reset role;

-- ---------- find_dz_matches ----------
select pg_temp.login(pg_temp.uid('c2'));
select is((select (entry_no, is_mine)::text from public.find_dz_matches(pg_temp.dialect('tsj'), array[pg_temp.dz() || E'\u0F0D']) limit 1),
  ((pg_temp.got('a')).entry_no, false)::text,
  'finds another contributor''s pending entry with the same Dzongkha (normalized), oldest first');
select ok((select bool_and(dz_norm = public.normalize_dz(pg_temp.dz())) and count(*) between 1 and 3
             from public.find_dz_matches(pg_temp.dialect('tsj'), array[pg_temp.dz() || E'\u0F0D'])),
  'reports the normalized Dzongkha it matched, at most 3 per word');
select is((select count(*)::int from public.find_dz_matches(pg_temp.dialect('tsj'), array[E'\u0F5A\u0F5A'])), 0, 'new Dzongkha: no match');
select throws_ok($$ select * from public.find_dz_matches(pg_temp.dialect('brk'), array[pg_temp.dz()]) $$,
  '42501', null, 'cannot probe Dzongkha in a dialect you can''t write');
reset role;
select ok(not has_function_privilege('anon', 'public.find_dz_matches(smallint, text[])', 'execute'), 'anon cannot call find_dz_matches');

-- ---------- find_en_matches ----------
select pg_temp.login(pg_temp.uid('c2'));
select is((select (entry_no, is_mine)::text from public.find_en_matches(pg_temp.dialect('tsj'), array['  WATER ']) limit 1),
  ((pg_temp.got('a')).entry_no, false)::text,
  'finds another contributor''s pending entry with the same English (case and spacing ignored), oldest first');
select is((select count(*)::int from public.find_en_matches(pg_temp.dialect('tsj'), array['', '  '])), 0,
  'blank English never matches words without English');
select throws_ok($$ select * from public.find_en_matches(pg_temp.dialect('brk'), array['water']) $$,
  '42501', null, 'cannot probe English in a dialect you can''t write');
reset role;
select ok(not has_function_privilege('anon', 'public.find_en_matches(smallint, text[])', 'execute'), 'anon cannot call find_en_matches');

-- ---------- several words in one cell ----------
select is(public.dz_terms(E'\u0F40\u0F0B\u0F41\u0F0D \u0F42\u0F0B, \u0F40\u0F0B\u0F41'),
  array[E'\u0F40\u0F0B\u0F41', E'\u0F42'], 'dz_terms splits on shad and commas, normalizes, drops repeats');
select is(public.en_terms(' Water, liquid;  RIVER water / water '), array['liquid', 'river water', 'water'],
  'en_terms splits on , ; / and normalizes each piece');
select pg_temp.login(pg_temp.uid('c2'));
select ok(exists (select 1 from public.find_en_matches(pg_temp.dialect('tsj'), array['fire / water']) where en_norm = 'water'),
  'one matching English word among several is enough');
select ok(exists (select 1 from public.find_dz_matches(pg_temp.dialect('tsj'), array[E'\u0F5A\u0F5A\u0F0D ' || pg_temp.dz()])
                   where dz_norm = public.normalize_dz(pg_temp.dz())),
  'one matching Dzongkha word among several is enough');
reset role;
select pg_temp.login(pg_temp.uid('c'));
select is((select is_mine from public.find_form_matches(pg_temp.dialect('tsj'), array[pg_temp.form()])), true, 'flags own entry');
reset role;
select ok(not has_function_privilege('anon', 'public.find_form_matches(smallint, text[])', 'execute'), 'anon cannot call find_form_matches');
select ok(not exists (
  select 1 from information_schema.routines r join information_schema.parameters p using (specific_name)
   where r.routine_name = 'find_form_matches' and p.parameter_mode = 'OUT' and p.parameter_name in ('created_by', 'user_id')
), 'find_form_matches does not expose who submitted');
select ok(to_regprocedure('public.find_duplicates(smallint, text, text)') is null
      and to_regprocedure('public.submit_entry(smallint, text, text, bigint, text, text, public.part_of_speech)') is null,
  'the single-entry functions are gone');

select * from finish();
rollback;
