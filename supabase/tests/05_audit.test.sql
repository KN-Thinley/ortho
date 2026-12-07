begin;
\ir _helpers.psql
select plan(9);

-- Scope every assertion to rows this test creates: the database may hold dev data.
create temp table mark as select coalesce(max(id), 0) as before from public.audit_log;
grant select on mark to public;


create temp table ids (name text primary key, uid uuid);
grant select on ids to public;
insert into ids values
  ('admin', pg_temp.make_user('admin@x.bt', 'admin', true, '{}')),
  ('a',     pg_temp.make_user('a@x.bt', 'contributor', true, '{tsj}'));
create function pg_temp.uid(n text) returns uuid language sql as $$ select uid from ids where name = n $$;
grant execute on function pg_temp.uid(text) to public;

select pg_temp.login(pg_temp.uid('a'));
insert into public.lexemes (dz, en) values ('ཁ་ཁ', 'mouth');
insert into public.dialect_forms (lexeme_id, dialect_id, form)
  select l.id, d.id, 'ཀ་ཀ' from public.lexemes l, public.dialects d
   where d.code = 'tsj' and l.created_by = pg_temp.uid('a');
select is((select count(*)::int from public.audit_log), 0, 'contributor cannot read audit_log');
select throws_ok($$ insert into public.audit_log (action, table_name, row_id) values ('INSERT', 'x', '1') $$,
  '42501', null, 'contributor cannot write audit_log');
reset role;

select results_eq(
  $$ select actor, action, table_name from public.audit_log where table_name in ('lexemes', 'dialect_forms') and id > (select before from mark) order by id $$,
  $$ values (pg_temp.uid('a'), 'INSERT'::text, 'lexemes'::text), (pg_temp.uid('a'), 'INSERT'::text, 'dialect_forms'::text) $$,
  'inserts are audited with the acting user');

select pg_temp.login(pg_temp.uid('admin'));
update public.lexemes set en = 'mouth (n.)' where created_by = pg_temp.uid('a');
select ok(
  exists(select 1 from public.audit_log
          where action = 'UPDATE' and table_name = 'lexemes' and actor = pg_temp.uid('admin')
            and old_data->>'en' = 'mouth' and new_data->>'en' = 'mouth (n.)'),
  'updates record old and new values');
select ok((select count(*) from public.audit_log where id > (select before from mark)) > 0, 'admin can read audit_log');
select throws_ok($$ delete from public.audit_log where id > (select before from mark) $$, '42501', null, 'admin cannot delete audit rows');
select throws_ok($$ update public.audit_log set actor = null where id > (select before from mark) $$, '42501', null, 'admin cannot rewrite audit rows');
delete from public.contributor_dialects where user_id = pg_temp.uid('a');
reset role;

select ok(
  exists(select 1 from public.audit_log
          where action = 'DELETE' and table_name = 'contributor_dialects'
            and row_id = pg_temp.uid('a')::text || ':' || (select id from public.dialects where code = 'tsj')),
  'composite-key deletes are audited');
select ok(
  exists(select 1 from public.audit_log
          where table_name = 'profiles' and action = 'UPDATE' and id > (select before from mark)),
  'profile changes are audited');

select * from finish();
rollback;
