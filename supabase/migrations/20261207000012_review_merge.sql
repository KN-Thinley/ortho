-- 3.7 Admin review and lexeme merge. SECURITY INVOKER: RLS admin policies
-- apply and the audit log records the acting admin.
--
-- review_form errors: 42501 not admin; 22023 bad decision / missing reason;
-- P0002 unknown form.
-- merge_lexemes moves every form of p_source to p_target and deletes the
-- source. A form the target already has (same dialect, form and region) is
-- dropped from the source rather than moved; the counts are returned.

create function public.review_form(p_form bigint, p_decision public.form_status, p_note text default null)
returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can review' using errcode = '42501';
  end if;
  if p_decision not in ('approved', 'rejected') then
    raise exception 'Decision must be approved or rejected' using errcode = '22023';
  end if;
  if p_decision = 'rejected' and nullif(btrim(p_note), '') is null then
    raise exception 'Give a reason when rejecting' using errcode = '22023';
  end if;

  update public.dialect_forms
     set status = p_decision,
         review_note = case when p_decision = 'rejected' then btrim(p_note) end,
         reviewed_by = (select auth.uid()),
         reviewed_at = now()
   where id = p_form;
  if not found then
    raise exception 'Form not found' using errcode = 'P0002';
  end if;
end $$;

create function public.merge_lexemes(p_source bigint, p_target bigint)
returns table (moved int, dropped int)
language plpgsql security invoker set search_path = '' as $$
declare
  v_dropped int;
  v_moved int;
begin
  if not public.is_admin() then
    raise exception 'Only admins can merge' using errcode = '42501';
  end if;
  if p_source = p_target then
    raise exception 'Choose two different words' using errcode = '22023';
  end if;
  perform 1 from public.lexemes where id in (p_source, p_target) for update;
  if (select count(*) from public.lexemes where id in (p_source, p_target)) <> 2 then
    raise exception 'Lexeme not found' using errcode = 'P0002';
  end if;

  delete from public.dialect_forms s
   using public.dialect_forms t
   where s.lexeme_id = p_source and t.lexeme_id = p_target
     and t.dialect_id = s.dialect_id and t.form_norm = s.form_norm
     and coalesce(t.region, '') = coalesce(s.region, '');
  get diagnostics v_dropped = row_count;

  update public.dialect_forms set lexeme_id = p_target where lexeme_id = p_source;
  get diagnostics v_moved = row_count;

  delete from public.lexemes where id = p_source;
  return query select v_moved, v_dropped;
end $$;

revoke execute on function public.review_form(bigint, public.form_status, text) from public, anon;
revoke execute on function public.merge_lexemes(bigint, bigint) from public, anon;
grant execute on function public.review_form(bigint, public.form_status, text) to authenticated;
grant execute on function public.merge_lexemes(bigint, bigint) to authenticated;
