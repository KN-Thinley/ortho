-- 1.1 Extensions and enums
create extension if not exists pg_trgm with schema extensions;

create type public.user_role as enum ('admin', 'contributor');
create type public.form_status as enum ('pending', 'approved', 'rejected');
create type public.part_of_speech as enum
  ('noun', 'verb', 'adjective', 'adverb', 'pronoun', 'particle', 'numeral', 'other');
