begin;
\ir _helpers.psql
select plan(22);

create temp table ids (name text primary key, uid uuid);
grant select on ids to public;
insert into ids values
  ('admin', pg_temp.make_user('admin@x.bt', 'admin', true, '{}')),
  ('c',     pg_temp.make_user('c@x.bt', 'contributor', true, '{tsj}'));
create function pg_temp.uid(n text) returns uuid language sql as $$ select uid from ids where name = n $$;
grant execute on function pg_temp.uid(text) to public;

create temp table x (name text primary key, id bigint);
grant select on x to public;
create function pg_temp.id(n text) returns bigint language sql as $$ select id from x where name = n $$;
grant execute on function pg_temp.id(text) to public;

-- Two lexemes that should be one ("water" / "water (n)"), with forms.
with l as (
  insert into public.lexemes (dz, en, created_by) values
    (E'\u0F46\u0F74', 'rm-water', pg_temp.uid('c')),
    (E'\u0F46\u0F74\u0F0B', 'rm-water (n)', pg_temp.uid('c'))
  returning id, en)
insert into x select case en when 'rm-water' then 'target' else 'source' end, id from l;
with f as (
  insert into public.dialect_forms (lexeme_id, dialect_id, form, region, created_by)
  select v.lex, (select id from public.dialects where code = 'tsj'), v.form, v.region, pg_temp.uid('c')
    from (values (pg_temp.id('target'), E'\u0F40', null, 't_ka'),
                 (pg_temp.id('source'), E'\u0F40', null, 's_ka_dup'),
                 (pg_temp.id('source'), E'\u0F41', 'East', 's_kha')) v(lex, form, region, name)
  returning id, lexeme_id, form)
insert into x select case when lexeme_id = pg_temp.id('target') then 't_ka'
                          when form = E'\u0F40' then 's_ka_dup' else 's_kha' end, id from f;

-- ---------- review_form ----------
select pg_temp.login(pg_temp.uid('c'));
select throws_ok($$ select public.review_form(pg_temp.id('t_ka'), 'approved', null) $$, '42501', null, 'contributors cannot review');
reset role;

select pg_temp.login(pg_temp.uid('admin'));
select throws_ok($$ select public.review_form(pg_temp.id('t_ka'), 'rejected', '  ') $$, '22023', null, 'rejecting needs a reason');
select throws_ok($$ select public.review_form(pg_temp.id('t_ka'), 'pending', null) $$, '22023', null, 'decision must be approve or reject');
select throws_ok($$ select public.review_form(999999999, 'approved', null) $$, 'P0002', null, 'unknown form');
select lives_ok($$ select public.review_form(pg_temp.id('s_kha'), 'rejected', ' Check the vowel ') $$, 'admin rejects with a reason');
select lives_ok($$ select public.review_form(pg_temp.id('t_ka'), 'approved', 'ignored') $$, 'admin approves');
reset role;
select results_eq(
  $$ select status::text, review_note, reviewed_by from public.dialect_forms where id = pg_temp.id('s_kha') $$,
  $$ values ('rejected'::text, 'Check the vowel'::text, pg_temp.uid('admin')) $$, 'rejection stores trimmed note and reviewer');
select results_eq(
  $$ select status::text, review_note, reviewed_by from public.dialect_forms where id = pg_temp.id('t_ka') $$,
  $$ values ('approved'::text, null::text, pg_temp.uid('admin')) $$, 'approval clears the note');
select ok((select reviewed_at is not null from public.dialect_forms where id = pg_temp.id('t_ka')), 'review time recorded');
select ok(exists(select 1 from public.audit_log where table_name = 'dialect_forms' and row_id = pg_temp.id('t_ka')::text
                 and action = 'UPDATE' and actor = pg_temp.uid('admin')), 'review is audited as the admin');

-- ---------- merge_lexemes ----------
select pg_temp.login(pg_temp.uid('c'));
select throws_ok($$ select * from public.merge_lexemes(pg_temp.id('source'), pg_temp.id('target')) $$, '42501', null, 'contributors cannot merge');
reset role;
select pg_temp.login(pg_temp.uid('admin'));
select throws_ok($$ select * from public.merge_lexemes(pg_temp.id('target'), pg_temp.id('target')) $$, '22023', null, 'cannot merge into itself');
select throws_ok($$ select * from public.merge_lexemes(999999999, pg_temp.id('target')) $$, 'P0002', null, 'unknown source');
select results_eq($$ select moved, dropped from public.merge_lexemes(pg_temp.id('source'), pg_temp.id('target')) $$,
  $$ values (1, 1) $$, 'moves forms and drops ones the target already has');
select throws_ok($$ select public.review_form(pg_temp.id('t_ka'), 'rejected', 'late') $$, 'P0002', null,
  'an already-reviewed form cannot be reviewed again from a stale queue');
reset role;
select is((select count(*)::int from public.lexemes where id = pg_temp.id('source')), 0, 'source lexeme is deleted');
select is((select lexeme_id from public.dialect_forms where id = pg_temp.id('s_kha')), pg_temp.id('target'), 'unique form moved to target');
select is((select status::text from public.dialect_forms where id = pg_temp.id('s_kha')), 'rejected', 'moved form keeps its review state');

-- A merge must not resubmit the acting admin's own rejected form.
with l as (insert into public.lexemes (dz, en, created_by) values (E'\u0F58', 'rm-own', pg_temp.uid('admin')) returning id)
insert into x select 'own_lex', id from l;
with f as (
  insert into public.dialect_forms (lexeme_id, dialect_id, form, created_by, status, review_note, reviewed_by)
  values (pg_temp.id('own_lex'), (select id from public.dialects where code = 'tsj'), E'\u0F58', pg_temp.uid('admin'), 'rejected', 'no', pg_temp.uid('admin'))
  returning id)
insert into x select 'own_form', id from f;
select pg_temp.login(pg_temp.uid('admin'));
select * from public.merge_lexemes(pg_temp.id('own_lex'), pg_temp.id('target'));
reset role;
select is((select status::text from public.dialect_forms where id = pg_temp.id('own_form')), 'rejected',
  'merging does not resubmit the admin''s own rejected form');

-- On a collision the better-reviewed form survives, and dropped clips are reported.
with l as (insert into public.lexemes (dz, en, created_by) values (E'\u0F63', 'rm-a', pg_temp.uid('c')), (E'\u0F64', 'rm-b', pg_temp.uid('c')) returning id, en)
insert into x select en, id from l;
with v as (
  insert into public.dialect_forms (lexeme_id, dialect_id, form, created_by, status, review_note)
  values (pg_temp.id('rm-a'), (select id from public.dialects where code = 'tsj'), E'\u0F63', pg_temp.uid('c'), 'approved', null),
         (pg_temp.id('rm-b'), (select id from public.dialects where code = 'tsj'), E'\u0F63', pg_temp.uid('c'), 'rejected', 'x')
  returning id, lexeme_id)
insert into x select case when lexeme_id = pg_temp.id('rm-a') then 'approved_src' else 'rejected_tgt' end, id from v;
update public.dialect_forms set audio_path = pg_temp.uid('c')::text || '/' || id || '.webm' where id = pg_temp.id('rejected_tgt');
select pg_temp.login(pg_temp.uid('admin'));
select results_eq($$ select moved, dropped, dropped_audio from public.merge_lexemes(pg_temp.id('rm-a'), pg_temp.id('rm-b')) $$,
  $$ values (1, 1, array[pg_temp.uid('c')::text || '/' || pg_temp.id('rejected_tgt') || '.webm']) $$,
  'merge reports moved/dropped and the dropped clip paths');
reset role;
select is((select status::text from public.dialect_forms where id = pg_temp.id('approved_src')), 'approved', 'approved source form survives');
select is((select lexeme_id from public.dialect_forms where id = pg_temp.id('approved_src')), pg_temp.id('rm-b'), '...and moved to the target');

select * from finish();
rollback;
