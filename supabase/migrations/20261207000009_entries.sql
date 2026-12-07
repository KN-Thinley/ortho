-- 3.1 Word entry RPCs.
--
-- submit_entry: SECURITY INVOKER, so lexeme and form inserts go through RLS
-- (and the dialect_forms guard). Finds or creates the lexeme and inserts the
-- form as pending in one transaction; any failure leaves nothing behind.
--   Error codes: 42501 not allowed (inactive / dialect not assigned);
--   P0002 unknown lexeme; 22023 neither lexeme id nor dz+en; 23505 the exact
--   variant (lexeme, dialect, form, region) already exists.
--
-- find_duplicates: SECURITY DEFINER, because the warning must also cover other
-- contributors' pending forms, which RLS hides. Returns word fields and an
-- is_mine flag only, never who submitted.

create function public.submit_entry(
  p_dialect_id smallint,
  p_form text,
  p_region text default null,
  p_lexeme_id bigint default null,
  p_dz text default null,
  p_en text default null,
  p_part_of_speech public.part_of_speech default null
) returns bigint
language plpgsql security invoker set search_path = '' as $$
declare
  v_lexeme bigint := p_lexeme_id;
  v_form bigint;
begin
  if not public.can_write_dialect(p_dialect_id) then
    raise exception 'You cannot add words for this dialect' using errcode = '42501';
  end if;

  if v_lexeme is not null then
    perform 1 from public.lexemes where id = v_lexeme;
    if not found then
      raise exception 'Lexeme not found' using errcode = 'P0002';
    end if;
  elsif nullif(btrim(p_dz), '') is null or nullif(btrim(p_en), '') is null then
    raise exception 'Give a lexeme id, or both the Dzongkha word and English meaning' using errcode = '22023';
  else
    insert into public.lexemes (dz, en, part_of_speech)
    values (btrim(p_dz), btrim(p_en), p_part_of_speech)
    on conflict on constraint lexemes_pair_unique do nothing
    returning id into v_lexeme;
    if v_lexeme is null then
      select id into v_lexeme from public.lexemes
       where dz_norm = public.normalize_dz(p_dz) and en_norm = public.normalize_en(p_en);
    end if;
  end if;

  insert into public.dialect_forms (lexeme_id, dialect_id, form, region)
  values (v_lexeme, p_dialect_id, btrim(p_form), nullif(btrim(p_region), ''))
  returning id into v_form;
  return v_form;
end $$;

create function public.find_duplicates(p_dialect_id smallint, p_dz text, p_form text)
returns table (lexeme_id bigint, dz text, en text, form text, region text, status public.form_status, is_mine boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  -- Definer rights bypass RLS, so only answer for dialects the caller may write.
  if not public.can_write_dialect(p_dialect_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return query
    select l.id, l.dz::text, l.en, f.form::text, f.region, f.status, f.created_by = (select auth.uid())
      from public.dialect_forms f
      join public.lexemes l on l.id = f.lexeme_id
     where f.dialect_id = p_dialect_id
       and l.dz_norm = public.normalize_dz(p_dz)
       and f.form_norm = public.normalize_dz(p_form)
     order by f.created_at
     limit 10;
end $$;

revoke execute on function public.submit_entry(smallint, text, text, bigint, text, text, public.part_of_speech) from public, anon;
revoke execute on function public.find_duplicates(smallint, text, text) from public, anon;
grant execute on function public.submit_entry(smallint, text, text, bigint, text, text, public.part_of_speech) to authenticated;
grant execute on function public.find_duplicates(smallint, text, text) to authenticated;
