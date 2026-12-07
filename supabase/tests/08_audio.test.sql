begin;
\ir _helpers.psql
select plan(15);

create temp table ids (name text primary key, uid uuid);
grant select on ids to public;
insert into ids values
  ('admin', pg_temp.make_user('admin@x.bt', 'admin', true, '{}')),
  ('c',     pg_temp.make_user('c@x.bt', 'contributor', true, '{tsj}')),
  ('c2',    pg_temp.make_user('c2@x.bt', 'contributor', true, '{tsj}'));
create function pg_temp.uid(n text) returns uuid language sql as $$ select uid from ids where name = n $$;
grant execute on function pg_temp.uid(text) to public;

-- Fixtures: c owns a pending and an approved form.
insert into public.lexemes (dz, en, created_by) values (E'\u0F40\u0F0B\u0F41', 'audio-fixture', pg_temp.uid('c'));
create temp table f (name text primary key, id bigint);
grant select on f to public;
with x as (
  insert into public.dialect_forms (lexeme_id, dialect_id, form, created_by)
  select id, (select id from public.dialects where code = 'tsj'), E'\u0F42', pg_temp.uid('c') from public.lexemes where en = 'audio-fixture'
  returning id)
insert into f select 'pending', id from x;
with x as (
  insert into public.dialect_forms (lexeme_id, dialect_id, form, created_by, status)
  select id, (select id from public.dialects where code = 'tsj'), E'\u0F44', pg_temp.uid('c'), 'approved' from public.lexemes where en = 'audio-fixture'
  returning id)
insert into f select 'approved', id from x;
create function pg_temp.path(who text, form text, ext text default 'webm') returns text language sql as $$
  select pg_temp.uid(who)::text || '/' || (select id from f where name = form) || '.' || ext $$;
grant execute on function pg_temp.path(text, text, text) to public;
create function pg_temp.put(p text) returns void language sql as $$
  insert into storage.objects (bucket_id, name, owner_id) values ('audio', p, (select auth.uid())::text) $$;
grant execute on function pg_temp.put(text) to public;

select is((select public from storage.buckets where id = 'audio'), false, 'audio bucket is private');
select is((select file_size_limit from storage.buckets where id = 'audio'), 2097152::bigint, 'audio bucket caps files at 2 MB');
select ok((select 'audio/mp4' = any(allowed_mime_types) and 'audio/webm' = any(allowed_mime_types) from storage.buckets where id = 'audio'),
  'accepts Safari mp4 and webm');

select pg_temp.login(pg_temp.uid('c'));
select lives_ok($$ select pg_temp.put(pg_temp.path('c', 'pending')) $$, 'owner uploads audio for their pending form');
select throws_ok($$ select pg_temp.put(pg_temp.path('c', 'approved', 'ogg')) $$, '42501', null, 'not for an approved form');
select throws_ok($$ select pg_temp.put(pg_temp.uid('c')::text || '/notanumber.webm') $$, '42501', null, 'path must name a form id');
select throws_ok($$ select pg_temp.put(pg_temp.path('c', 'pending', 'exe')) $$, '42501', null, 'only audio extensions');
reset role;

select pg_temp.login(pg_temp.uid('c2'));
select throws_ok($$ select pg_temp.put(pg_temp.path('c', 'pending', 'ogg')) $$, '42501', null, 'cannot upload into another user''s folder');
select throws_ok($$ select pg_temp.put(pg_temp.uid('c2')::text || '/' || (select id from f where name = 'pending') || '.ogg') $$,
  '42501', null, 'cannot attach audio to someone else''s form via own folder');
select is((select count(*)::int from storage.objects where bucket_id = 'audio' and name = pg_temp.path('c', 'pending')), 0,
  'other contributors cannot read pending audio');
reset role;

select throws_ok($$ update public.dialect_forms set audio_path = pg_temp.path('c2', 'pending') where id = (select id from f where name = 'pending') $$,
  '23514', null, 'audio_path must be the owner''s clip for this form');

-- Approved audio is readable by any active user; admins read everything.
insert into storage.objects (bucket_id, name, owner_id) values ('audio', pg_temp.path('c', 'approved'), pg_temp.uid('c')::text);
update public.dialect_forms set audio_path = pg_temp.path('c', 'approved') where id = (select id from f where name = 'approved');
select pg_temp.login(pg_temp.uid('c2'));
select is((select count(*)::int from storage.objects where bucket_id = 'audio' and name = pg_temp.path('c', 'approved')), 1,
  'approved audio is readable');
reset role;
select pg_temp.login(pg_temp.uid('admin'));
select is((select count(*)::int from storage.objects where bucket_id = 'audio' and name = pg_temp.path('c', 'pending')), 1,
  'admins read pending audio');
reset role;

-- Owners can delete audio while the form isn't approved. (The Storage API
-- sets storage.allow_delete_query for its own deletes; RLS still applies.)
select set_config('storage.allow_delete_query', 'true', true);
select pg_temp.login(pg_temp.uid('c'));
delete from storage.objects where bucket_id = 'audio' and name = pg_temp.path('c', 'approved');
delete from storage.objects where bucket_id = 'audio' and name = pg_temp.path('c', 'pending');
reset role;
select is((select count(*)::int from storage.objects where name = pg_temp.path('c', 'approved')), 1, 'owner cannot delete approved audio');
select is((select count(*)::int from storage.objects where name = pg_temp.path('c', 'pending')), 0, 'owner deletes pending audio');

select * from finish();
rollback;
