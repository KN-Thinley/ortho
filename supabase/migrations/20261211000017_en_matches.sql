-- "Already exists" warning for the English column of the entry table:
-- find_en_matches reports existing entries in a dialect whose word has the
-- same English (normalized: case and spacing ignored), like find_dz_matches.

-- SECURITY DEFINER for the same reason as find_form_matches: the warning must
-- also cover other contributors' pending entries, which RLS hides. Only for
-- dialects the caller may write; returns word fields and an is_mine flag,
-- never who submitted. Up to 3 matches per English text, oldest first.
-- Words without English (en_norm = '') never match.
create function public.find_en_matches(p_dialect_id smallint, p_texts text[])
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
    select m.en_norm, m.entry_no, m.dz, m.en, m.form, m.status, m.is_mine
      from (select l.en_norm, f.entry_no, l.dz::text as dz, l.en, f.form::text as form, f.status,
                   f.created_by = (select auth.uid()) as is_mine,
                   row_number() over (partition by l.en_norm order by f.entry_no) as rn
              from public.dialect_forms f
              join public.lexemes l on l.id = f.lexeme_id
             where f.dialect_id = p_dialect_id
               and l.en_norm <> ''
               and l.en_norm = any (select public.normalize_en(x) from unnest(p_texts) as x)) m
     where m.rn <= 3
     order by m.en_norm, m.entry_no;
end $$;

revoke execute on function public.find_en_matches(smallint, text[]) from public, anon;
grant execute on function public.find_en_matches(smallint, text[]) to authenticated;
