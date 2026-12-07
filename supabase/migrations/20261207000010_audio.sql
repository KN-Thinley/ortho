-- 3.4 Audio clips: private bucket + storage RLS.
--
-- Path: {user_id}/{dialect_form_id}.{ext}. Contributors write only into their
-- own folder, only for their own form while it is pending or rejected. Reads:
-- the owner, admins, or any active user once the form is approved. Playback
-- uses signed URLs created on the server.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'audio', 'audio', false, 2097152,
  array['audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/wav', 'audio/x-wav']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- The form id named by an audio path, or null if the path isn't well formed.
create function public.audio_form_id(p_name text) returns bigint
language sql immutable set search_path = '' as $$
  select case when p_name ~ '^[0-9a-f-]{36}/[0-9]{1,18}\.(webm|ogg|mp3|m4a|wav)$'
              then split_part(split_part(p_name, '/', 2), '.', 1)::bigint end;
$$;

create function public.can_write_audio(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_active_user()
     and split_part(p_name, '/', 1) = (select auth.uid())::text
     and exists (
       select 1 from public.dialect_forms f
        where f.id = public.audio_form_id(p_name)
          and f.created_by = (select auth.uid())
          and f.status in ('pending', 'rejected')
     );
$$;

create function public.can_read_audio(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin()
      or (public.is_active_user() and (
            split_part(p_name, '/', 1) = (select auth.uid())::text
            or exists (select 1 from public.dialect_forms f
                        where f.id = public.audio_form_id(p_name) and f.status = 'approved')));
$$;

create function public.can_delete_audio(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin()
      or (public.is_active_user()
          and split_part(p_name, '/', 1) = (select auth.uid())::text
          and not exists (select 1 from public.dialect_forms f
                           where f.id = public.audio_form_id(p_name) and f.status = 'approved'));
$$;

create policy audio_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'audio' and public.can_write_audio(name));
create policy audio_update on storage.objects for update to authenticated
  using (bucket_id = 'audio' and public.can_write_audio(name))
  with check (bucket_id = 'audio' and public.can_write_audio(name));
create policy audio_select on storage.objects for select to authenticated
  using (bucket_id = 'audio' and public.can_read_audio(name));
create policy audio_delete on storage.objects for delete to authenticated
  using (bucket_id = 'audio' and public.can_delete_audio(name));

-- audio_path on a form may only point at that owner's clip for that form.
alter table public.dialect_forms
  add constraint audio_path_matches_form
  check (audio_path is null
         or (public.audio_form_id(audio_path) = id and split_part(audio_path, '/', 1) = created_by::text));
