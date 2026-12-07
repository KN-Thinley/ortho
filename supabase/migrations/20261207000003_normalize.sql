-- 1.3 Search normalization. Must match lib/dz/normalize.ts step for step:
--   map U+0F0C -> U+0F0B, drop U+200B -> NFC -> collapse whitespace (WS_CLASS)
--   + trim -> strip trailing tsheg / shad variants / gter tsheg / spaces.

create function public.normalize_dz(t text) returns text
language sql immutable strict parallel safe
set search_path = ''
as $$
  select regexp_replace(
    btrim(
      regexp_replace(
        normalize(replace(replace(t, E'\u0F0C', E'\u0F0B'), E'\u200B', ''), NFC),
        '[\t\n\v\f\r \u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g'),
      ' '),
    '[\u0F0B\u0F0D-\u0F12\u0F14 ]+$', '')
$$;

create function public.normalize_en(t text) returns text
language sql immutable strict parallel safe
set search_path = ''
as $$
  select lower(btrim(
    regexp_replace(
      normalize(t, NFC),
      '[\t\n\v\f\r \u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g'),
    ' '))
$$;

create function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create function public.lexemes_set_norm() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.dz_norm := public.normalize_dz(new.dz);
  new.en_norm := public.normalize_en(new.en);
  return new;
end $$;

create function public.dialect_forms_set_norm() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.form_norm := public.normalize_dz(new.form);
  return new;
end $$;

create trigger lexemes_norm before insert or update of dz, en on public.lexemes
  for each row execute function public.lexemes_set_norm();
create trigger dialect_forms_norm before insert or update of form on public.dialect_forms
  for each row execute function public.dialect_forms_set_norm();

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger lexemes_updated_at before update on public.lexemes
  for each row execute function public.set_updated_at();
create trigger dialect_forms_updated_at before update on public.dialect_forms
  for each row execute function public.set_updated_at();

-- Trigram indexes for partial / fuzzy search.
create index lexemes_dz_trgm on public.lexemes using gin (dz_norm extensions.gin_trgm_ops);
create index lexemes_en_trgm on public.lexemes using gin (en_norm extensions.gin_trgm_ops);
create index dialect_forms_form_trgm on public.dialect_forms using gin (form_norm extensions.gin_trgm_ops);
