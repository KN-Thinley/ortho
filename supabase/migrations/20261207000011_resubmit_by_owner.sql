-- Fix: an owner editing their own rejected form resubmits it (status back to
-- pending, review fields cleared) whatever their role. Previously admins were
-- skipped entirely, so an admin's own rejected entry stayed rejected after an
-- edit. Any owner update resubmits, even one that leaves the text as it is
-- (e.g. only the recording changed), except an explicit review (status or
-- review fields changed) or an admin merge (lexeme_id changed).

create or replace function public.dialect_forms_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE'
     and old.status = 'rejected'
     and new.created_by = (select auth.uid())
     and new.lexeme_id is not distinct from old.lexeme_id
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
