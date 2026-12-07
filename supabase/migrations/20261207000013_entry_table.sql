-- 3.8 Tabular word entry (No. | Dzongkha | Tshangla | English | Note):
--   * English is optional. en_norm is '' when there is none, so a Dzongkha
--     word without English is still one lexeme (dz_norm, en_norm stays unique).
--   * Each entry (dialect_form) has a free-text note.
--   * Each entry gets a permanent running number per dialect, never reused.
--   * submit_entries saves many rows at once, each in its own subtransaction,
--     and reports per row; failed rows use no number.
--   * find_form_matches reports existing entries with the same spelling.
-- Replaces submit_entry and find_duplicates.

-- ---------- optional English ----------
alter table public.lexemes alter column en drop not null;  -- the length check already passes null

create or replace function public.lexemes_set_norm() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.dz_norm := public.normalize_dz(new.dz);
  new.en_norm := coalesce(public.normalize_en(new.en), '');
  return new;
end $$;

-- ---------- note ----------
alter table public.dialect_forms
  add column note text check (note is null or char_length(btrim(note)) between 1 and 200);

-- ---------- running numbers ----------
-- Only the trigger below (security definer) touches the counters.
create table public.dialect_entry_counters (
  dialect_id smallint primary key references public.dialects on delete cascade,
  last_no    int not null
);
alter table public.dialect_entry_counters enable row level security;

alter table public.dialect_forms add column entry_no int;
-- Number existing entries in the order they were added, without firing the
-- audit / updated_at / guard triggers.
alter table public.dialect_forms disable trigger user;
update public.dialect_forms f set entry_no = n.rn
  from (select id, row_number() over (partition by dialect_id order by created_at, id) as rn
          from public.dialect_forms) n
 where n.id = f.id;
alter table public.dialect_forms enable trigger user;
insert into public.dialect_entry_counters (dialect_id, last_no)
select dialect_id, max(entry_no) from public.dialect_forms group by dialect_id;

alter table public.dialect_forms alter column entry_no set not null;
alter table public.dialect_forms add constraint dialect_forms_entry_no_unique unique (dialect_id, entry_no);

-- Allocates the next number on insert (or on a move to another dialect);
-- otherwise keeps the number as it was. The counter row lock serializes
-- concurrent inserts per dialect.
create function public.dialect_forms_entry_no() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.dialect_id is distinct from old.dialect_id then
    insert into public.dialect_entry_counters as c (dialect_id, last_no)
    values (new.dialect_id, 1)
    on conflict (dialect_id) do update set last_no = c.last_no + 1
    returning c.last_no into new.entry_no;
  else
    new.entry_no := old.entry_no;
  end if;
  return new;
end $$;
revoke execute on function public.dialect_forms_entry_no() from public, anon, authenticated;

create trigger dialect_forms_entry_no before insert or update of entry_no, dialect_id on public.dialect_forms
  for each row execute function public.dialect_forms_entry_no();

-- ---------- batch submit ----------
drop function public.submit_entry(smallint, text, text, bigint, text, text, public.part_of_speech);
drop function public.find_duplicates(smallint, text, text);

-- SECURITY INVOKER: inserts go through RLS and the dialect_forms guard.
-- p_rows: [{dz, form, en?, note?}, ...], 1 to 500 rows.
-- Raises 42501 (dialect not writable) or 22023 (bad p_rows). Per row, error
-- is null on success, 'exists' for an exact repeat (same word, form and
-- region), 'invalid' for missing or non-Tibetan text or too-long values.
create function public.submit_entries(p_dialect_id smallint, p_rows jsonb)
returns table (idx int, form_id bigint, entry_no int, error text)
language plpgsql security invoker set search_path = '' as $$
#variable_conflict use_column
declare
  r record;
  v_dz text;
  v_en text;
  v_lexeme bigint;
  v_constraint text;
begin
  if not public.can_write_dialect(p_dialect_id) then
    raise exception 'You cannot add words for this dialect' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 500 then
    raise exception 'Send 1 to 500 rows' using errcode = '22023';
  end if;

  for r in select (x.o - 1)::int as i, x.e from jsonb_array_elements(p_rows) with ordinality as x(e, o) loop
    idx := r.i;
    form_id := null;
    entry_no := null;
    error := null;
    begin
      v_dz := nullif(btrim(r.e->>'dz'), '');
      v_en := nullif(btrim(r.e->>'en'), '');
      if v_dz is null or nullif(btrim(r.e->>'form'), '') is null then
        raise exception 'Dzongkha word and form are required' using errcode = '22023';
      end if;

      v_lexeme := null;
      insert into public.lexemes (dz, en) values (v_dz, v_en)
      on conflict on constraint lexemes_pair_unique do nothing
      returning id into v_lexeme;
      if v_lexeme is null then
        select l.id into v_lexeme from public.lexemes l
         where l.dz_norm = public.normalize_dz(v_dz) and l.en_norm = coalesce(public.normalize_en(v_en), '');
      end if;

      insert into public.dialect_forms (lexeme_id, dialect_id, form, note)
      values (v_lexeme, p_dialect_id, btrim(r.e->>'form'), nullif(btrim(r.e->>'note'), ''))
      returning dialect_forms.id, dialect_forms.entry_no into form_id, entry_no;
    exception
      when unique_violation then
        -- Only the same word + spelling + region is "exists"; anything else
        -- (e.g. a numbering clash) is a real error for the whole call.
        get stacked diagnostics v_constraint = constraint_name;
        if v_constraint is distinct from 'dialect_forms_unique_variant' then
          raise;
        end if;
        error := 'exists';
      when check_violation or invalid_parameter_value or string_data_right_truncation then
        error := 'invalid';
    end;
    return next;
  end loop;
end $$;

-- SECURITY DEFINER: the warning must also cover other contributors' pending
-- entries, which RLS hides. Only for dialects the caller may write; returns
-- word fields and an is_mine flag, never who submitted. Up to 3 matches per
-- spelling, oldest first.
create function public.find_form_matches(p_dialect_id smallint, p_forms text[])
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
    select m.form_norm, m.entry_no, m.dz, m.en, m.form, m.status, m.is_mine
      from (select f.form_norm, f.entry_no, l.dz::text as dz, l.en, f.form::text as form, f.status,
                   f.created_by = (select auth.uid()) as is_mine,
                   row_number() over (partition by f.form_norm order by f.entry_no) as rn
              from public.dialect_forms f
              join public.lexemes l on l.id = f.lexeme_id
             where f.dialect_id = p_dialect_id
               and f.form_norm = any (select public.normalize_dz(x) from unnest(p_forms) as x)) m
     where m.rn <= 3
     order by m.form_norm, m.entry_no;
end $$;

revoke execute on function public.submit_entries(smallint, jsonb) from public, anon;
revoke execute on function public.find_form_matches(smallint, text[]) from public, anon;
grant execute on function public.submit_entries(smallint, jsonb) to authenticated;
grant execute on function public.find_form_matches(smallint, text[]) to authenticated;
