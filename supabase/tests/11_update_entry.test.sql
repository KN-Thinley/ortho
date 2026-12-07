begin;
\ir _helpers.psql
select plan(15);

create temp table ids (name text primary key, uid uuid);
grant select on ids to public;
insert into ids values
  ('c',     pg_temp.make_user('c@x.bt', 'contributor', true, '{tsj}')),
  ('c2',    pg_temp.make_user('c2@x.bt', 'contributor', true, '{tsj}')),
  ('admin', pg_temp.make_user('admin@x.bt', 'admin', true, '{}'));
create function pg_temp.uid(n text) returns uuid language sql as $$ select uid from ids where name = n $$;
grant execute on function pg_temp.uid(text) to public;
create temp table e (name text primary key, form_id bigint, entry_no int);
grant all on e to public;
create function pg_temp.f(n text) returns bigint language sql as $$ select form_id from e where name = n $$;
create function pg_temp.lex(n text) returns bigint language sql as $$
  select lexeme_id from public.dialect_forms where id = pg_temp.f(n) $$;
grant execute on function pg_temp.f(text), pg_temp.lex(text) to public;
create function pg_temp.add(n text, who text, dz text, form text, en text) returns void language plpgsql as $$
begin
  perform pg_temp.login(pg_temp.uid(who));
  insert into e select n, r.form_id, r.entry_no
    from public.submit_entries((select id from public.dialects where code = 'tsj'),
                               jsonb_build_array(jsonb_build_object('dz', dz, 'form', form, 'en', en))) r;
  perform set_config('role', 'postgres', true);
end $$;

select pg_temp.add('mine', 'c', E'\u0F40', E'\u0F42', 'one');
select pg_temp.add('theirs', 'c2', E'\u0F41', E'\u0F43', 'two');
create temp table old (name text primary key, id bigint);
insert into old select 'mine_lex', pg_temp.lex('mine');

-- ---------- editing re-points the entry; the shared word is never changed ----------
select pg_temp.login(pg_temp.uid('c'));
select results_eq($$ select entry_no, status::text from public.update_entry(pg_temp.f('mine'), E'\u0F41', E'\u0F42\u0F0B\u0F42', 'two', ' adj ') $$,
  $$ select (select entry_no from e where name = 'mine'), 'pending'::text $$, 'returns the unchanged number and the status');
reset role;
select is(pg_temp.lex('mine'), pg_temp.lex('theirs'), 'moving to an existing word joins it');
select results_eq($$ select form::text, note from public.dialect_forms where id = pg_temp.f('mine') $$,
  $$ values (E'\u0F42\u0F0B\u0F42', 'adj'::text) $$, 'form and note are updated');
select is((select en from public.lexemes where id = pg_temp.lex('theirs')), 'two', 'the shared word is not edited');
select ok(not exists (select 1 from public.lexemes where id = (select id from old where name = 'mine_lex')),
  'the word left without entries is removed');

select pg_temp.login(pg_temp.uid('c'));
select * from public.update_entry(pg_temp.f('mine'), E'\u0F44', E'\u0F42\u0F0B\u0F42', null, null);
reset role;
select ok(exists (select 1 from public.lexemes where id = pg_temp.lex('theirs')), 'a word still used by someone else stays');
select results_eq($$ select dz::text, en from public.lexemes where id = pg_temp.lex('mine') $$,
  $$ values (E'\u0F44', null::text) $$, 'English can be cleared');

-- ---------- who can edit what ----------
select pg_temp.login(pg_temp.uid('c'));
select throws_ok($$ select * from public.update_entry(pg_temp.f('theirs'), E'\u0F40', E'\u0F42', null, null) $$,
  'P0002', null, 'cannot edit someone else''s entry');
select throws_ok($$ select * from public.update_entry(pg_temp.f('mine'), E'\u0F40', '  ', null, null) $$,
  '22023', null, 'the Tshangla word is required');
select throws_ok($$ select * from public.update_entry(pg_temp.f('mine'), E'\u0F41', E'\u0F43', 'two', null) $$,
  '23505', null, 'cannot turn an entry into an exact copy of another');
reset role;

update public.dialect_forms set status = 'rejected', review_note = 'fix', reviewed_by = pg_temp.uid('admin') where id = pg_temp.f('mine');
select pg_temp.login(pg_temp.uid('c'));
select is((select status::text from public.update_entry(pg_temp.f('mine'), E'\u0F44', E'\u0F42\u0F0B\u0F45', 'fixed', null)), 'pending',
  'editing a rejected entry (even its word) resubmits it');
reset role;

update public.dialect_forms set status = 'approved' where id = pg_temp.f('mine');
select pg_temp.login(pg_temp.uid('c'));
select throws_ok($$ select * from public.update_entry(pg_temp.f('mine'), E'\u0F40', E'\u0F42', null, null) $$,
  'P0002', null, 'approved entries are fixed');
reset role;

-- ---------- deleting cleans up ----------
select pg_temp.add('gone', 'c', E'\u0F45', E'\u0F46', 'temp');
insert into old select 'gone_lex', pg_temp.lex('gone');
select pg_temp.login(pg_temp.uid('c'));
delete from public.dialect_forms where id = pg_temp.f('gone');
reset role;
select ok(not exists (select 1 from public.lexemes where id = (select id from old where name = 'gone_lex')),
  'deleting your only entry for a word removes the word');

-- ---------- merges still never resubmit ----------
select pg_temp.add('adm', 'admin', E'\u0F47', E'\u0F48', 'admin-own');
select pg_temp.add('tgt', 'admin', E'\u0F49', E'\u0F4A', 'target');
update public.dialect_forms set status = 'rejected', review_note = 'x', reviewed_by = pg_temp.uid('admin') where id = pg_temp.f('adm');
select pg_temp.login(pg_temp.uid('admin'));
select lives_ok($$ select * from public.merge_lexemes(pg_temp.lex('adm'), pg_temp.lex('tgt')) $$, 'admin merges');
reset role;
select is((select status::text from public.dialect_forms where id = pg_temp.f('adm')), 'rejected', 'a merge does not resubmit the admin''s own rejected entry');

select * from finish();
rollback;
