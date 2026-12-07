begin;
select plan(14);

-- normalize_dz: must match lib/dz/normalize.ts (tests/unit/dz.test.ts mirrors these cases)
select is(public.normalize_dz(E'ཁ་ཁ་'), 'ཁ་ཁ', 'strips trailing tsheg');
select is(public.normalize_dz(E'ཁ་ཁ།'), 'ཁ་ཁ', 'strips trailing shad');
select is(public.normalize_dz(E'ཁ་ཁ་། '), 'ཁ་ཁ', 'strips tsheg+shad+space');
select is(public.normalize_dz(E'ཁ་ཁ༎'), 'ཁ་ཁ', 'strips nyis shad');
select is(public.normalize_dz('རྫོང་ཁ'), 'རྫོང་ཁ', 'keeps internal tsheg');
select is(public.normalize_dz(E'ཁ\u0F0Cཁ'), E'ཁ་ཁ', 'maps non-breaking tsheg');
select is(public.normalize_dz(E'  ཁ་   ཁ\u200B '), 'ཁ་ ཁ', 'collapses whitespace, drops ZWSP');
select is(public.normalize_dz(E'ཁ \u200B ཁ'), 'ཁ ཁ', 'ZWSP between spaces');
select is(public.normalize_dz(E'ཀཱི'), public.normalize_dz(E'ཀཱི'), 'NFC: decomposes U+0F73');
select is(public.normalize_dz(E'ཀི\u200Bཱ'), public.normalize_dz(E'ཀཱི'),
  'NFC after ZWSP removal');
select is(public.normalize_dz(E'ཁ 　ཁ'), 'ཁ ཁ', 'NBSP and ideographic space are whitespace');

-- normalize_en
select is(public.normalize_en('  Hello   World '), 'hello world', 'en: lower, trim, collapse');
select is(public.normalize_en(E'Café'), E'café', 'en: NFC');

-- volatility: usable in index expressions
select is((select provolatile from pg_proc where proname = 'normalize_dz'), 'i', 'normalize_dz is immutable');

select * from finish();
rollback;
