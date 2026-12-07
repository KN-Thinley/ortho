-- 1.4 Authorization helpers and row level security.
--
-- Helpers are SECURITY DEFINER so policies can read profiles without
-- recursing into profiles' own RLS. An inactive user is never admin/active.

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles
     where id = (select auth.uid()) and role = 'admin' and is_active
  );
$$;

create function public.is_active_user() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles
     where id = (select auth.uid()) and is_active
  );
$$;

-- Active admin, or active contributor assigned to this (active) dialect.
create function public.can_write_dialect(p_dialect_id smallint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
      from public.profiles p
      join public.dialects d on d.id = p_dialect_id and d.is_active
     where p.id = (select auth.uid())
       and p.is_active
       and (p.role = 'admin'
            or exists (select 1 from public.contributor_dialects cd
                        where cd.user_id = p.id and cd.dialect_id = p_dialect_id))
  );
$$;

-- ---------- dialects ----------
create policy dialects_select on public.dialects
  for select to anon, authenticated using (true);
create policy dialects_admin_write on public.dialects
  for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

-- ---------- profiles ----------
-- Inserted only by the on_auth_user_created trigger; never deleted directly.
create policy profiles_select on public.profiles
  for select to authenticated
  using ((id = (select auth.uid()) and is_active) or (select public.is_admin()));
create policy profiles_admin_update on public.profiles
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

-- ---------- contributor_dialects ----------
create policy contributor_dialects_select on public.contributor_dialects
  for select to authenticated
  using ((user_id = (select auth.uid()) and (select public.is_active_user())) or (select public.is_admin()));
create policy contributor_dialects_admin_write on public.contributor_dialects
  for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

-- ---------- lexemes ----------
create policy lexemes_select on public.lexemes
  for select to authenticated using ((select public.is_active_user()));
create policy lexemes_insert on public.lexemes
  for insert to authenticated
  with check ((select public.is_active_user()) and created_by = (select auth.uid()));
create policy lexemes_admin_update on public.lexemes
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy lexemes_admin_delete on public.lexemes
  for delete to authenticated using ((select public.is_admin()));

-- ---------- dialect_forms ----------
create policy dialect_forms_select on public.dialect_forms
  for select to authenticated
  using (
    (select public.is_admin())
    or ((select public.is_active_user()) and (created_by = (select auth.uid()) or status = 'approved'))
  );
create policy dialect_forms_insert on public.dialect_forms
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and status = 'pending'
    and public.can_write_dialect(dialect_id)
  );
create policy dialect_forms_admin_update on public.dialect_forms
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
-- Owners may edit while pending, or resubmit a rejected form (the guard
-- trigger resets it to pending before this WITH CHECK runs).
create policy dialect_forms_owner_update on public.dialect_forms
  for update to authenticated
  using (created_by = (select auth.uid()) and status in ('pending', 'rejected') and public.can_write_dialect(dialect_id))
  with check (created_by = (select auth.uid()) and status = 'pending' and public.can_write_dialect(dialect_id));
create policy dialect_forms_delete on public.dialect_forms
  for delete to authenticated
  using (
    (select public.is_admin())
    or (created_by = (select auth.uid()) and status in ('pending', 'rejected') and (select public.is_active_user()))
  );

-- Column-level guard for non-admin writes (RLS can't compare OLD and NEW).
-- Applies to end-user requests only; definer functions and service_role
-- run as other roles and do their own checks.
create function public.dialect_forms_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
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

  if old.status = 'rejected' then
    new.status := 'pending';
    new.review_note := null;
    new.reviewed_by := null;
    new.reviewed_at := null;
  end if;
  return new;
end $$;

create trigger dialect_forms_guard
  before insert or update on public.dialect_forms
  for each row execute function public.dialect_forms_guard();
