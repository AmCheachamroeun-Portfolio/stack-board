-- Attachment verification. A new file is readable only by the person who uploaded it until the server has
-- downloaded it and checked its size, type and leading bytes. Files that exist already are marked 'legacy'
-- and stay readable as before: they were never checked.
-- A checked file cannot be swapped afterwards: while a record points at a path, nobody can upload to it or
-- remove the object, only the record. Removing the record queues the object for deletion.
-- Type and signature checks catch mislabelled files. They do not show that a file is free of malware.

alter table public.attachments
  add column check_status text not null default 'legacy'
    constraint attachments_check_status check (check_status in ('pending', 'passed', 'legacy')),
  add column verified_at timestamptz;
-- Only rows made from now on start unchecked. Clients have no grant on either column.
alter table public.attachments alter column check_status set default 'pending';
create index attachments_pending_idx on public.attachments (created_at) where check_status = 'pending';

create function private.check_attachment_record() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Control characters, path separators and the marks that make "gpj.exe" read as "exe.jpg".
  if new.file_name ~ '[\u0001-\u001F\u007F-\u009F؜‎‏‪-‮⁦-⁩/\\]' then
    raise exception 'That file name contains characters that are not allowed';
  end if;
  -- A record may not adopt an object that somebody else uploaded.
  if auth.uid() is not null and exists (select 1 from storage.objects o
      where o.bucket_id = 'attachments' and o.name = new.storage_path
        and o.owner_id is distinct from auth.uid()::text) then
    raise exception 'That file was uploaded by someone else';
  end if;
  return new;
end $$;
create trigger check_attachment_record before insert on public.attachments
  for each row execute function private.check_attachment_record();
revoke execute on function private.check_attachment_record() from public, anon, authenticated;

-- Whether any record points at a path, including records the caller cannot see.
create function private.attachment_path_recorded(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.attachments a where a.storage_path = p_path);
$$;
revoke execute on function private.attachment_path_recorded(text) from public, anon;
grant execute on function private.attachment_path_recorded(text) to authenticated, service_role;

-- Records must use the four-part path the app creates, with a plain file name.
alter policy attachments_insert on public.attachments
  with check (
    private.can_edit_project(project_id) and uploader_id = auth.uid()
    and storage_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,200}$'
    and split_part(storage_path, '/', 1) = (select p.workspace_id::text from public.projects p where p.id = project_id)
    and split_part(storage_path, '/', 2) = project_id::text
    and split_part(storage_path, '/', 3) = task_id::text
  );

-- Reading: a recorded file follows its record, which row level security limits to projects the caller can see.
-- Until checked it is readable only by its uploader. An object without a record is visible to its uploader, and
-- to project managers so that it can be removed.
alter policy attachments_read on storage.objects
  using (
    bucket_id = 'attachments' and (
      exists (select 1 from public.attachments a
        where a.storage_path = objects.name
          and (a.check_status <> 'pending' or objects.owner_id = auth.uid()::text))
      or (private.can_view_project(private.to_uuid(split_part(objects.name, '/', 2)))
        and not private.attachment_path_recorded(objects.name)
        and (objects.owner_id = auth.uid()::text
          or private.can_manage_project(private.to_uuid(split_part(objects.name, '/', 2)))))
    )
  );
alter policy attachments_upload on storage.objects
  with check (
    bucket_id = 'attachments'
    and private.can_edit_project(private.to_uuid(split_part(name, '/', 2)))
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,200}$'
    and not private.attachment_path_recorded(name)
    and exists (select 1 from public.tasks t join public.projects p on p.id = t.project_id
      -- Qualified on purpose: projects also has a "name" column.
      where t.id = private.to_uuid(split_part(objects.name, '/', 3))
        and p.id = private.to_uuid(split_part(objects.name, '/', 2))
        and p.workspace_id = private.to_uuid(split_part(objects.name, '/', 1)))
  );
alter policy attachments_remove on storage.objects
  using (
    bucket_id = 'attachments'
    and private.can_edit_project(private.to_uuid(split_part(name, '/', 2)))
    and not private.attachment_path_recorded(name)
    and (owner_id = auth.uid()::text or private.can_manage_project(private.to_uuid(split_part(name, '/', 2))))
  );

-- Uploads that never got a record, for the maintenance job to remove. Server only.
create function public.list_orphan_attachment_objects(p_limit integer default 100)
returns setof text language sql stable security definer set search_path = '' as $$
  select o.name from storage.objects o
  where o.bucket_id = 'attachments' and o.created_at < now() - interval '1 day'
    and not exists (select 1 from public.attachments a where a.storage_path = o.name)
  order by o.created_at
  limit least(greatest(coalesce(p_limit, 100), 1), 500);
$$;
revoke execute on function public.list_orphan_attachment_objects(integer) from public, anon, authenticated;
grant execute on function public.list_orphan_attachment_objects(integer) to service_role;
