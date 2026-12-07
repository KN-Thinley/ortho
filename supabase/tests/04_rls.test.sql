-- RLS matrix: anon / contributor (assigned, unassigned dialect) / inactive / admin.
begin;
\ir _helpers.psql
select plan(44);

-- ---------- fixtures (as postgres) ----------
insert into public.dialects (code, name_en, name_dz) values ('brk', 'Brokpa', E'འབྲོག་པ');

create temp table ids (name text primary key, uid uuid, id bigint);
grant select on ids to public;
insert into ids (name, uid) values
  ('admin',    pg_temp.make_user('admin@x.bt',    'admin',       true,  '{}')),
  ('a',        pg_temp.make_user('a@x.bt',        'contributor', true,  '{tsj}')),
  ('b',        pg_temp.make_user('b@x.bt',        'contributor', true,  '{tsj}')),
  ('nodialect',pg_temp.make_user('nd@x.bt',       'contributor', true,  '{}')),
  ('inactive', pg_temp.make_user('in@x.bt',       'contributor', false, '{tsj}'));

create function pg_temp.uid(n text) returns uuid language sql as $$ select uid from ids where name = n $$;
create function pg_temp.rid(n text) returns bigint language sql as $$ select id from ids where name = n $$;
grant execute on function pg_temp.uid(text), pg_temp.rid(text) to public;

insert into public.lexemes (dz, en, created_by) values ('ཁ་ཁ', 'mouth', pg_temp.uid('a'));
insert into ids (name, id) select 'lex', id from public.lexemes where created_by = pg_temp.uid('a') and en = 'mouth';

insert into public.dialect_forms (lexeme_id, dialect_id, form, status, review_note, created_by)
select pg_temp.rid('lex'), d.id, v.form, v.status::public.form_status, v.note, pg_temp.uid(v.owner)
from public.dialects d,
     (values ('ཀ་ཀ', 'pending',  null,        'a'),
             ('ཁ་ཁ', 'approved', null,        'a'),
             ('ག་ག', 'rejected', 'wrong',     'a'),
             ('ང་ང', 'pending',  null,        'b')) as v(form, status, note, owner)
where d.code = 'tsj';
insert into ids (name, id)
select 'f_' || owner_status, id from (
  select id, (case created_by when pg_temp.uid('a') then 'a' else 'b' end) || '_' || status as owner_status
  from public.dialect_forms where lexeme_id = pg_temp.rid('lex')) s;

-- ---------- anon ----------
select pg_temp.login_anon();
select is((select count(*)::int from public.dialects where code in ('tsj', 'brk')), 2, 'anon: can read dialects');
select is((select count(*)::int from public.lexemes), 0, 'anon: cannot read lexemes');
select is((select count(*)::int from public.dialect_forms), 0, 'anon: cannot read forms');
select is((select count(*)::int from public.profiles), 0, 'anon: cannot read profiles');
select is((select count(*)::int from public.contributor_dialects), 0, 'anon: cannot read contributor_dialects');
select throws_ok($$ insert into public.lexemes (dz, en, created_by) values ('ཀ', 'x', null) $$, '42501', null,
  'anon: cannot insert lexemes');
reset role;

-- ---------- contributor A ----------
select pg_temp.login(pg_temp.uid('a'));
select is((select count(*)::int from public.profiles), 1, 'A: sees only own profile');
select is((select count(*)::int from public.contributor_dialects), 1, 'A: sees only own dialect rows');
select is((select count(*)::int from public.lexemes where id = pg_temp.rid('lex')), 1, 'A: sees lexemes');
select is((select count(*)::int from public.dialect_forms where lexeme_id = pg_temp.rid('lex')), 3, 'A: sees own forms, not B''s pending one');

select lives_ok($$ insert into public.lexemes (dz, en) values ('ཀ', 'new') $$, 'A: can add a lexeme');
select throws_ok($$ insert into public.lexemes (dz, en, created_by) values ('ཀ', 'spoof', pg_temp.uid('b')) $$,
  '42501', null, 'A: cannot add a lexeme as someone else');

select lives_ok($$ insert into public.dialect_forms (lexeme_id, dialect_id, form)
  values (pg_temp.rid('lex'), (select id from public.dialects where code = 'tsj'), 'ཅ') $$,
  'A: can submit a form in an assigned dialect');
select throws_ok($$ insert into public.dialect_forms (lexeme_id, dialect_id, form)
  values (pg_temp.rid('lex'), (select id from public.dialects where code = 'brk'), 'ཆ') $$,
  '42501', null, 'A: cannot submit in an unassigned dialect');
select throws_ok($$ insert into public.dialect_forms (lexeme_id, dialect_id, form, status)
  values (pg_temp.rid('lex'), (select id from public.dialects where code = 'tsj'), 'ཇ', 'approved') $$,
  '42501', null, 'A: cannot submit an approved form');
select throws_ok($$ insert into public.dialect_forms (lexeme_id, dialect_id, form, created_by)
  values (pg_temp.rid('lex'), (select id from public.dialects where code = 'tsj'), 'ཉ', pg_temp.uid('b')) $$,
  '42501', null, 'A: cannot submit a form as someone else');

update public.dialect_forms set region = 'Trashigang' where id = pg_temp.rid('f_a_pending');
update public.dialect_forms set region = 'Trashigang' where id = pg_temp.rid('f_a_approved');
update public.dialect_forms set region = 'Trashigang' where id = pg_temp.rid('f_b_pending');
update public.dialect_forms set form = 'ག་གི' where id = pg_temp.rid('f_a_rejected');
select throws_ok($$ update public.dialect_forms set status = 'approved' where id = pg_temp.rid('f_a_pending') $$,
  '42501', null, 'A: cannot approve own form');
update public.lexemes set en = 'hacked' where id = pg_temp.rid('lex');
update public.profiles set role = 'admin' where id = pg_temp.uid('a');
delete from public.dialect_forms where id = pg_temp.rid('f_a_approved');
delete from public.dialect_forms where id = pg_temp.rid('f_b_pending');
reset role;

select is((select region from public.dialect_forms where id = pg_temp.rid('f_a_pending')), 'Trashigang',
  'A: can edit own pending form');
select is((select region from public.dialect_forms where id = pg_temp.rid('f_a_approved')), null,
  'A: cannot edit own approved form');
select is((select region from public.dialect_forms where id = pg_temp.rid('f_b_pending')), null,
  'A: cannot edit B''s form');
select results_eq(
  $$ select form::text, status::text, review_note, reviewed_by from public.dialect_forms where id = pg_temp.rid('f_a_rejected') $$,
  $$ values ('ག་གི'::text, 'pending'::text, null::text, null::uuid) $$,
  'A: editing a rejected form resubmits it as pending and clears the review');
select is((select en from public.lexemes where id = pg_temp.rid('lex')), 'mouth', 'A: cannot edit lexemes');
select is((select role::text from public.profiles where id = pg_temp.uid('a')), 'contributor', 'A: cannot change own role');
select ok(exists(select 1 from public.dialect_forms where id = pg_temp.rid('f_a_approved')), 'A: cannot delete approved form');
select ok(exists(select 1 from public.dialect_forms where id = pg_temp.rid('f_b_pending')), 'A: cannot delete B''s form');

select pg_temp.login(pg_temp.uid('a'));
delete from public.dialect_forms where id = pg_temp.rid('f_a_pending');
reset role;
select ok(not exists(select 1 from public.dialect_forms where id = pg_temp.rid('f_a_pending')), 'A: can delete own pending form');

-- approved forms of others are visible to contributors
update public.dialect_forms set status = 'approved' where id = pg_temp.rid('f_b_pending');
select pg_temp.login(pg_temp.uid('a'));
select ok(exists(select 1 from public.dialect_forms where id = pg_temp.rid('f_b_pending')), 'A: sees B''s approved form');
reset role;
update public.dialect_forms set status = 'pending' where id = pg_temp.rid('f_b_pending');

-- ---------- contributor without dialects ----------
select pg_temp.login(pg_temp.uid('nodialect'));
select throws_ok($$ insert into public.dialect_forms (lexeme_id, dialect_id, form)
  values (pg_temp.rid('lex'), (select id from public.dialects where code = 'tsj'), 'ཏ') $$,
  '42501', null, 'no-dialect contributor: cannot submit forms');
select is((select count(*)::int from public.lexemes where created_by = pg_temp.uid('a')), 2, 'no-dialect contributor: can still read lexemes');
reset role;

-- ---------- inactive contributor ----------
select pg_temp.login(pg_temp.uid('inactive'));
select is((select count(*)::int from public.lexemes), 0, 'inactive: cannot read lexemes');
select is((select count(*)::int from public.dialect_forms), 0, 'inactive: cannot read forms');
select throws_ok($$ insert into public.lexemes (dz, en) values ('ཐ', 'x') $$, '42501', null, 'inactive: cannot add lexemes');
select throws_ok($$ insert into public.dialect_forms (lexeme_id, dialect_id, form)
  values (pg_temp.rid('lex'), (select id from public.dialects where code = 'tsj'), 'ད') $$,
  '42501', null, 'inactive: cannot submit forms');
reset role;

-- ---------- admin ----------
select pg_temp.login(pg_temp.uid('admin'));
select is((select count(*)::int from public.profiles where id in (select uid from ids)), 5, 'admin: sees all fixture profiles');
-- 4 fixtures + A's new form - A's deleted pending form = 4
select is((select count(*)::int from public.dialect_forms where lexeme_id = pg_temp.rid('lex')), 4, 'admin: sees all forms');
select ok(exists(select 1 from public.dialect_forms where id = pg_temp.rid('f_b_pending')), 'admin: sees B''s pending form');
select lives_ok($$ update public.lexemes set part_of_speech = 'noun' where id = pg_temp.rid('lex') $$, 'admin: can edit lexemes');
select lives_ok($$ update public.dialect_forms set status = 'approved' where id = pg_temp.rid('f_b_pending') $$, 'admin: can approve');
select lives_ok($$ insert into public.contributor_dialects (user_id, dialect_id)
  select pg_temp.uid('nodialect'), id from public.dialects where code = 'brk' $$, 'admin: can assign dialects');
select lives_ok($$ update public.profiles set is_active = false where id = pg_temp.uid('b') $$, 'admin: can deactivate');
select lives_ok($$ insert into public.dialect_forms (lexeme_id, dialect_id, form)
  values (pg_temp.rid('lex'), (select id from public.dialects where code = 'brk'), 'ན') $$, 'admin: can submit in any dialect');
reset role;

select is((select part_of_speech::text from public.lexemes where id = pg_temp.rid('lex')), 'noun', 'admin edit applied');
select is((select status::text from public.dialect_forms where id = pg_temp.rid('f_b_pending')), 'approved', 'admin approval applied');

-- an inactive admin is not an admin
update public.profiles set is_active = false where id = pg_temp.uid('admin');
select pg_temp.login(pg_temp.uid('admin'));
select is((select count(*)::int from public.profiles), 0, 'inactive admin: sees nothing');
reset role;

select * from finish();
rollback;
