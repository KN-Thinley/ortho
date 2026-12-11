-- A cell may hold several words separated by , ; / | (and, in Dzongkha and
-- Tshangla, the shad marks U+0F0D-U+0F12), e.g. "water, liquid". The
-- "already exists" checks now compare each word on its own: an entry matches
-- when any of its words equals any word asked about.
--
-- dz_terms / en_terms must match dzTerms / enTerms in lib/dz/normalize.ts.
-- Code points are written as \uXXXX inside regex literals (the regex engine
-- reads them), never as literal characters.

create function public.dz_terms(t text) returns text[]
language sql immutable strict parallel safe
set search_path = ''
as $$
  select coalesce(array_agg(distinct n), '{}')
    from (select public.normalize_dz(p) as n
            from regexp_split_to_table(t, '[,;/|\u0F0D-\u0F12]') as p) s
   where n <> ''
$$;

create function public.en_terms(t text) returns text[]
language sql immutable strict parallel safe
set search_path = ''
as $$
  select coalesce(array_agg(distinct n), '{}')
    from (select public.normalize_en(p) as n
            from regexp_split_to_table(t, '[,;/|]') as p) s
   where n <> ''
$$;

-- Each returns one row per (word asked about, matching entry): form_norm /
-- dz_norm / en_norm is the normalized word that matched. Up to 3 entries per
-- word, oldest first. Same access rules as before.

create or replace function public.find_form_matches(p_dialect_id smallint, p_forms text[])
returns table (form_norm text, entry_no int, dz text, en text, form text, status public.form_status, is_mine boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not public.can_write_dialect(p_dialect_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_forms), 0) > 500 then
    raise exception 'At most 500 spellings' using errcode = '22023';
  end if;
  return query
    with asked as (
      select distinct w from unnest(p_forms) as x, unnest(public.dz_terms(x)) as w
    )
    select m.term, m.entry_no, m.dz, m.en, m.form, m.status, m.is_mine
      from (select a.w as term, f.entry_no, l.dz::text as dz, l.en, f.form::text as form, f.status,
                   f.created_by = (select auth.uid()) as is_mine,
                   row_number() over (partition by a.w order by f.entry_no) as rn
              from public.dialect_forms f
              join public.lexemes l on l.id = f.lexeme_id
              cross join lateral unnest(public.dz_terms(f.form)) as s(w)
              join asked a on a.w = s.w
             where f.dialect_id = p_dialect_id) m
     where m.rn <= 3
     order by m.term, m.entry_no;
end $$;

create or replace function public.find_dz_matches(p_dialect_id smallint, p_words text[])
returns table (dz_norm text, entry_no int, dz text, en text, form text, status public.form_status, is_mine boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not public.can_write_dialect(p_dialect_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_words), 0) > 500 then
    raise exception 'At most 500 words' using errcode = '22023';
  end if;
  return query
    with asked as (
      select distinct w from unnest(p_words) as x, unnest(public.dz_terms(x)) as w
    )
    select m.term, m.entry_no, m.dz, m.en, m.form, m.status, m.is_mine
      from (select a.w as term, f.entry_no, l.dz::text as dz, l.en, f.form::text as form, f.status,
                   f.created_by = (select auth.uid()) as is_mine,
                   row_number() over (partition by a.w order by f.entry_no) as rn
              from public.dialect_forms f
              join public.lexemes l on l.id = f.lexeme_id
              cross join lateral unnest(public.dz_terms(l.dz)) as s(w)
              join asked a on a.w = s.w
             where f.dialect_id = p_dialect_id) m
     where m.rn <= 3
     order by m.term, m.entry_no;
end $$;

create or replace function public.find_en_matches(p_dialect_id smallint, p_texts text[])
returns table (en_norm text, entry_no int, dz text, en text, form text, status public.form_status, is_mine boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not public.can_write_dialect(p_dialect_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_texts), 0) > 500 then
    raise exception 'At most 500 texts' using errcode = '22023';
  end if;
  return query
    with asked as (
      select distinct w from unnest(p_texts) as x, unnest(public.en_terms(x)) as w
    )
    select m.term, m.entry_no, m.dz, m.en, m.form, m.status, m.is_mine
      from (select a.w as term, f.entry_no, l.dz::text as dz, l.en, f.form::text as form, f.status,
                   f.created_by = (select auth.uid()) as is_mine,
                   row_number() over (partition by a.w order by f.entry_no) as rn
              from public.dialect_forms f
              join public.lexemes l on l.id = f.lexeme_id
              cross join lateral unnest(public.en_terms(l.en)) as s(w)
              join asked a on a.w = s.w
             where f.dialect_id = p_dialect_id) m
     where m.rn <= 3
     order by m.term, m.entry_no;
end $$;
