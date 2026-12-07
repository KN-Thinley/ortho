-- 1.2 Core tables
--
-- Rules for Tibetan text in migrations: write code points as \uXXXX inside
-- E'' strings or regex patterns only, never as raw characters.

-- Dzongkha/dialect text: Tibetan block + space + ZWSP, at least one base
-- letter, at most 200 chars. Mirrors lib/dz/validate.ts.
create domain public.dz_text as text
  check (
    value ~ '^[\u0F00-\u0FFF\u200B ]+$'
    and value ~ '[\u0F00\u0F40-\u0F6C\u0F88-\u0F8C]'
    and char_length(value) <= 200
  );

create table public.dialects (
  id         smallint generated always as identity primary key,
  code       text not null unique check (code ~ '^[a-z]{2,8}$'),
  name_en    text not null check (char_length(btrim(name_en)) between 1 and 80),
  name_dz    public.dz_text not null,
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);

-- ISO 639-3 code for Tshangla.
insert into public.dialects (code, name_en, name_dz)
values ('tsj', 'Tshangla', E'\u0F5A\u0F44\u0F66\u0F0B\u0F63');

create table public.profiles (
  id                   uuid primary key references auth.users on delete cascade,
  display_name         text not null check (char_length(btrim(display_name)) between 1 and 80),
  role                 public.user_role not null default 'contributor',
  is_active            boolean not null default true,
  must_change_password boolean not null default true,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create table public.contributor_dialects (
  user_id    uuid     not null references public.profiles on delete cascade,
  dialect_id smallint not null references public.dialects on delete cascade,
  primary key (user_id, dialect_id)
);

create table public.lexemes (
  id             bigint generated always as identity primary key,
  dz             public.dz_text not null,
  dz_norm        text not null,  -- maintained by trigger
  en             text not null check (char_length(btrim(en)) between 1 and 200),
  en_norm        text not null,  -- maintained by trigger
  part_of_speech public.part_of_speech,
  created_by     uuid not null default auth.uid() references public.profiles,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint lexemes_pair_unique unique (dz_norm, en_norm)
);

create table public.dialect_forms (
  id          bigint generated always as identity primary key,
  lexeme_id   bigint   not null references public.lexemes on delete cascade,
  dialect_id  smallint not null references public.dialects,
  form        public.dz_text not null,
  form_norm   text not null,  -- maintained by trigger
  region      text check (region is null or char_length(btrim(region)) between 1 and 80),
  audio_path  text,
  status      public.form_status not null default 'pending',
  review_note text check (review_note is null or char_length(review_note) <= 500),
  reviewed_by uuid references public.profiles,
  reviewed_at timestamptz,
  created_by  uuid not null default auth.uid() references public.profiles,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint rejected_needs_note check (status <> 'rejected' or review_note is not null)
);

create unique index dialect_forms_unique_variant
  on public.dialect_forms (lexeme_id, dialect_id, form_norm, coalesce(region, ''));
create index dialect_forms_created_by_idx on public.dialect_forms (created_by, created_at);
create index dialect_forms_status_idx on public.dialect_forms (status, created_at);
create index dialect_forms_dialect_idx on public.dialect_forms (dialect_id);
create index lexemes_created_by_idx on public.lexemes (created_by);
create index contributor_dialects_dialect_idx on public.contributor_dialects (dialect_id);

alter table public.dialects             enable row level security;
alter table public.profiles             enable row level security;
alter table public.contributor_dialects enable row level security;
alter table public.lexemes              enable row level security;
alter table public.dialect_forms        enable row level security;
