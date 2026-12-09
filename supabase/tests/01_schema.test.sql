begin;
select plan(16);

select has_extension('pg_trgm', 'pg_trgm installed');
select enum_has_labels('public', 'user_role', array['admin', 'contributor']);
select enum_has_labels('public', 'form_status', array['pending', 'approved', 'rejected']);
select enum_has_labels('public', 'part_of_speech',
  array['noun', 'verb', 'adjective', 'adverb', 'pronoun', 'particle', 'numeral', 'other']);

select tables_are('public',
  array['dialects', 'profiles', 'contributor_dialects', 'lexemes', 'dialect_forms', 'audit_log', 'dialect_entry_counters'],
  'expected public tables');

select is(
  (select count(*)::int from pg_tables where schemaname = 'public' and not rowsecurity), 0,
  'RLS enabled on every public table');

select results_eq(
  $$ select code, name_en, is_active from public.dialects $$,
  $$ values ('tsj'::text, 'Tshangla'::text, true) $$,
  'Tshangla is seeded');

-- dz_text domain
select lives_ok($$ select 'རྫོང་ཁ།'::public.dz_text $$, 'dz_text accepts Dzongkha with shad');
select throws_ok($$ select 'dzongkha'::public.dz_text $$, '23514', null, 'dz_text rejects Latin');
select lives_ok($$ select E'(\u0F40\u0F0B\u0F41)?'::public.dz_text $$, 'dz_text accepts ASCII punctuation with Tibetan');
select throws_ok($$ select E'\u0F40a'::public.dz_text $$, '23514', null, 'dz_text rejects Latin mixed with Tibetan');
select throws_ok($$ select '?()'::public.dz_text $$, '23514', null, 'dz_text rejects symbols only');
select throws_ok($$ select '།'::public.dz_text $$, '23514', null, 'dz_text rejects punctuation only');
select throws_ok($$ select E'ི'::public.dz_text $$, '23514', null, 'dz_text rejects a lone vowel sign');
select throws_ok($$ select repeat('ཀ', 201)::public.dz_text $$, '23514', null, 'dz_text rejects > 200 chars');

select col_is_unique('public', 'lexemes', array['dz_norm', 'en_norm'], 'lexeme pair is unique');

select * from finish();
rollback;
