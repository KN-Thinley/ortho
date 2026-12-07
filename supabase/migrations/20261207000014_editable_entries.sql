-- 3.9 Editable entry table: contributors edit saved entries in place until
-- they're approved.
--
-- update_entry changes an entry's Dzongkha, Tshangla, English and note. The
-- Dzongkha + English pair is a shared word (lexeme), so the entry is moved to
-- the matching word (found or created), never edits the shared one. A word
-- left with no entries by its creator's own edit or delete is removed.
--
-- The guard used "lexeme_id unchanged" to tell owner edits from merges; now
-- that owner edits can change lexeme_id too, merge_lexemes marks itself with
-- a transaction-local setting instead.

create or replace function public.dialect_forms_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE'
     and old.status = 'rejected'
     and new.created_by = (select auth.uid())
     and coalesce(current_setting('app.merging', true), '') <> 'on'
     and new.status is not distinct from old.status
     and new.review_note is not distinct from old.review_note
     and new.reviewed_by is not distinct from old.reviewed_by
     and new.reviewed_at is not distinct from old.reviewed_at then
    new.status := 'pending';
    new.review_note := null;
    new.reviewed_by := null;
    new.reviewed_at := null;
    return new;
  end if;

  if current_user not in ('authenticated', 'anon') or public.is_admin() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.status <> 'pending' or new.review_note is not null
       or new.reviewed_by is not null or new.reviewed_at is not null then
      raise exception 'Only pending forms can be submitted' using errcode = '42501';
    end if;
    return new;
  end if;

  if new.created_by is distinct from old.created_by
     or new.status is distinct from old.status
     or new.review_note is distinct from old.review_note
     or new.reviewed_by is distinct from old.reviewed_by
     or new.reviewed_at is distinct from old.reviewed_at then
    raise exception 'Contributors cannot change ownership or review fields' using errcode = '42501';
  end if;
  return new;
end $$;

create or replace function public.merge_lexemes(p_source bigint, p_target bigint)
returns table (moved int, dropped int, dropped_audio text[])
language plpgsql security invoker set search_path = '' as $$
declare
  v_dropped int;
  v_moved int;
  v_audio text[];
begin
  if not public.is_admin() then
    raise exception 'Only admins can merge' using errcode = '42501';
  end if;
  if p_source = p_target then
    raise exception 'Choose two different words' using errcode = '22023';
  end if;
  -- Moving forms to another word is not an owner edit: don't resubmit them.
  perform set_config('app.merging', 'on', true);
  perform 1 from public.lexemes where id in (p_source, p_target) for update;
  if (select count(*) from public.lexemes where id in (p_source, p_target)) <> 2 then
    raise exception 'Lexeme not found' using errcode = 'P0002';
  end if;

  with pairs as (
    select s.id as source_id, t.id as target_id,
           case s.status when 'approved' then 3 when 'pending' then 2 else 1 end as source_rank,
           case t.status when 'approved' then 3 when 'pending' then 2 else 1 end as target_rank
      from public.dialect_forms s
      join public.dialect_forms t
        on t.dialect_id = s.dialect_id and t.form_norm = s.form_norm
       and coalesce(t.region, '') = coalesce(s.region, '')
     where s.lexeme_id = p_source and t.lexeme_id = p_target),
  gone as (
    delete from public.dialect_forms
     where id in (select case when source_rank > target_rank then target_id else source_id end from pairs)
    returning audio_path)
  select count(*), coalesce(array_agg(audio_path) filter (where audio_path is not null), '{}')
    into v_dropped, v_audio
    from gone;

  update public.dialect_forms set lexeme_id = p_target where lexeme_id = p_source;
  get diagnostics v_moved = row_count;

  delete from public.lexemes where id = p_source;
  return query select v_moved, v_dropped, v_audio;
end $$;

-- SECURITY INVOKER: RLS decides (owner, pending or rejected); the guard
-- resubmits a rejected entry. Errors: 22023 missing word; P0002 not yours,
-- gone, or approved; 23505 exact copy of another entry.
create function public.update_entry(p_form_id bigint, p_dz text, p_form text, p_en text default null, p_note text default null)
returns table (entry_no int, status public.form_status)
language plpgsql security invoker set search_path = '' as $$
#variable_conflict use_column
declare
  v_dz text := nullif(btrim(p_dz), '');
  v_en text := nullif(btrim(p_en), '');
  v_lexeme bigint;
begin
  if v_dz is null or nullif(btrim(p_form), '') is null then
    raise exception 'Dzongkha word and form are required' using errcode = '22023';
  end if;
  perform 1 from public.dialect_forms f
   where f.id = p_form_id and f.created_by = (select auth.uid()) and f.status <> 'approved'
     for update;
  if not found then
    raise exception 'Entry not found or no longer editable' using errcode = 'P0002';
  end if;

  insert into public.lexemes (dz, en) values (v_dz, v_en)
  on conflict on constraint lexemes_pair_unique do nothing
  returning id into v_lexeme;
  if v_lexeme is null then
    select l.id into v_lexeme from public.lexemes l
     where l.dz_norm = public.normalize_dz(v_dz) and l.en_norm = coalesce(public.normalize_en(v_en), '');
  end if;

  update public.dialect_forms f
     set lexeme_id = v_lexeme, form = btrim(p_form), note = nullif(btrim(p_note), '')
   where f.id = p_form_id;

  return query select f.entry_no, f.status from public.dialect_forms f where f.id = p_form_id;
end $$;

revoke execute on function public.update_entry(bigint, text, text, text, text) from public, anon;
grant execute on function public.update_entry(bigint, text, text, text, text) to authenticated;

-- Removes a word its creator just left empty (edit or delete of their own
-- entry). Locks the word first, so a concurrent submit that reuses it is
-- either seen (and the word kept) or waits until the delete is done.
create function public.drop_orphan_lexeme() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- A merge empties and deletes words itself (and may briefly empty the target).
  if coalesce(current_setting('app.merging', true), '') = 'on'
     or (tg_op = 'UPDATE' and new.lexeme_id is not distinct from old.lexeme_id) then
    return null;
  end if;
  perform 1 from public.lexemes l where l.id = old.lexeme_id and l.created_by = old.created_by for update;
  if found and not exists (select 1 from public.dialect_forms f where f.lexeme_id = old.lexeme_id) then
    delete from public.lexemes l where l.id = old.lexeme_id;
  end if;
  return null;
end $$;
revoke execute on function public.drop_orphan_lexeme() from public, anon, authenticated;

create trigger dialect_forms_drop_orphan_lexeme after update of lexeme_id or delete on public.dialect_forms
  for each row execute function public.drop_orphan_lexeme();
