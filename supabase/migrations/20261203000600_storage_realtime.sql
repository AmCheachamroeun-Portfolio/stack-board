-- Private attachment bucket; public bucket limited to avatars and workspace logos.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('attachments', 'attachments', false, 10485760, array[
    'image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf', 'text/plain', 'text/csv', 'text/markdown',
    'application/zip', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation']),
  ('avatars', 'avatars', true, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- attachments/{workspace}/{project}/{task}/{random}-{name}
create policy attachments_read on storage.objects for select to authenticated
  using (bucket_id = 'attachments' and private.can_view_project(private.to_uuid(split_part(name, '/', 2))));
create policy attachments_upload on storage.objects for insert to authenticated
  with check (
    bucket_id = 'attachments'
    and private.can_edit_project(private.to_uuid(split_part(name, '/', 2)))
    and exists (select 1 from public.tasks t join public.projects p on p.id = t.project_id
      -- Qualified on purpose: projects also has a "name" column.
      where t.id = private.to_uuid(split_part(objects.name, '/', 3))
        and p.id = private.to_uuid(split_part(objects.name, '/', 2))
        and p.workspace_id = private.to_uuid(split_part(objects.name, '/', 1)))
  );
create policy attachments_remove on storage.objects for delete to authenticated
  using (bucket_id = 'attachments' and private.can_edit_project(private.to_uuid(split_part(name, '/', 2)))
    and (owner_id = auth.uid()::text or private.can_manage_project(private.to_uuid(split_part(name, '/', 2)))));

-- avatars/users/{user}/... and avatars/workspaces/{workspace}/...
create function private.can_write_avatar(object_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case split_part(object_name, '/', 1)
    when 'users' then split_part(object_name, '/', 2) = auth.uid()::text
    when 'workspaces' then private.is_admin(private.to_uuid(split_part(object_name, '/', 2)))
    else false end;
$$;
grant execute on function private.can_write_avatar(text) to authenticated;
create policy avatars_read on storage.objects for select to authenticated using (bucket_id = 'avatars' and private.can_write_avatar(name));
create policy avatars_insert on storage.objects for insert to authenticated with check (bucket_id = 'avatars' and private.can_write_avatar(name));
create policy avatars_delete on storage.objects for delete to authenticated using (bucket_id = 'avatars' and private.can_write_avatar(name));

-- Realtime: persisted changes (filtered by RLS per subscriber) ...
alter publication supabase_realtime add table public.tasks, public.board_columns, public.task_assignees,
  public.task_labels, public.comments, public.checklist_items, public.notifications;

-- ... and private Broadcast/Presence channels named "project:{id}".
create policy project_channel_read on realtime.messages for select to authenticated
  using (split_part(realtime.topic(), ':', 1) = 'project'
    and private.can_view_project(private.to_uuid(split_part(realtime.topic(), ':', 2))));
create policy project_channel_write on realtime.messages for insert to authenticated
  with check (split_part(realtime.topic(), ':', 1) = 'project'
    and private.can_view_project(private.to_uuid(split_part(realtime.topic(), ':', 2))));
