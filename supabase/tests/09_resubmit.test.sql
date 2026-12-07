begin;
\ir _helpers.psql
select plan(4);

create temp table ids (name text primary key, uid uuid);
grant select on ids to public;
insert into ids values
  ('admin',  pg_temp.make_user('admin@x.bt', 'admin', true, '{}')),
  ('admin2', pg_temp.make_user('admin2@x.bt', 'admin', true, '{}')),
  ('c',      pg_temp.make_user('c@x.bt', 'contributor', true, '{tsj}'));
create function pg_temp.uid(n text) returns uuid language sql as $$ select uid from ids where name = n $$;
grant execute on function pg_temp.uid(text) to public;

insert into public.lexemes (dz, en, created_by) values (E'\u0F40\u0F0B\u0F41', 'resubmit-fixture', pg_temp.uid('admin'));
create temp table f (name text primary key, id bigint);
grant select on f to public;
with x as (
  insert into public.dialect_forms (lexeme_id, dialect_id, form, created_by, status, review_note, reviewed_by)
  select l.id, d.id, v.form, pg_temp.uid(v.owner), 'rejected', 'fix it', pg_temp.uid('admin2')
    from public.lexemes l, public.dialects d,
         (values (E'\u0F42', 'admin'), (E'\u0F44', 'c')) v(form, owner)
   where l.en = 'resubmit-fixture' and d.code = 'tsj'
  returning id, created_by)
insert into f select case when created_by = pg_temp.uid('admin') then 'admin_own' else 'c_own' end, id from x;

-- An admin editing their own rejected form resubmits it.
select pg_temp.login(pg_temp.uid('admin'));
update public.dialect_forms set form = E'\u0F42\u0F0B\u0F42' where id = (select id from f where name = 'admin_own');
reset role;
select results_eq(
  $$ select status::text, review_note, reviewed_by from public.dialect_forms where id = (select id from f where name = 'admin_own') $$,
  $$ values ('pending'::text, null::text, null::uuid) $$,
  'admin owner editing a rejected form resubmits it');

-- An admin fixing someone else's rejected form does not change its review state.
select pg_temp.login(pg_temp.uid('admin'));
update public.dialect_forms set form = E'\u0F44\u0F0B\u0F44' where id = (select id from f where name = 'c_own');
reset role;
select is((select status::text from public.dialect_forms where id = (select id from f where name = 'c_own')), 'rejected',
  'admin editing another user''s rejected form leaves the review alone');

-- An explicit review by the owner-admin (status set) is respected.
select pg_temp.login(pg_temp.uid('admin'));
update public.dialect_forms set status = 'rejected', review_note = 'again', reviewed_by = pg_temp.uid('admin')
 where id = (select id from f where name = 'admin_own');
reset role;
select is((select status::text from public.dialect_forms where id = (select id from f where name = 'admin_own')), 'rejected',
  'explicit review changes are not overridden');

-- A contributor resubmitting without changing the text (e.g. only new audio) still resubmits.
update public.dialect_forms set status = 'rejected', review_note = 'audio', reviewed_by = pg_temp.uid('admin2')
 where id = (select id from f where name = 'c_own');
select pg_temp.login(pg_temp.uid('c'));
update public.dialect_forms set form = form, region = region where id = (select id from f where name = 'c_own');
reset role;
select is((select status::text from public.dialect_forms where id = (select id from f where name = 'c_own')), 'pending',
  'an owner update with unchanged text resubmits');

select * from finish();
rollback;
