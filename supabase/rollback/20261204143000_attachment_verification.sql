-- Manual rollback of 20261204143000. NOT a migration: nothing runs this automatically.
-- Forgets which files were checked, and makes unchecked files readable by everyone who can see the project.
-- Run it only if that is acceptable. No file or record is deleted. Roll the app back as well.
-- Afterwards record it:  pnpm exec supabase migration repair --status reverted 20261204143000 --remote
begin;

alter policy attachments_insert on public.attachments
  with check (
    private.can_edit_project(project_id) and uploader_id = auth.uid()
    and split_part(storage_path, '/', 1) = (select p.workspace_id::text from public.projects p where p.id = project_id)
    and split_part(storage_path, '/', 2) = project_id::text
    and split_part(storage_path, '/', 3) = task_id::text
  );
alter policy attachments_read on storage.objects
  using (bucket_id = 'attachments' and private.can_view_project(private.to_uuid(split_part(name, '/', 2))));
alter policy attachments_upload on storage.objects
  with check (
    bucket_id = 'attachments'
    and private.can_edit_project(private.to_uuid(split_part(name, '/', 2)))
    and exists (select 1 from public.tasks t join public.projects p on p.id = t.project_id
      -- Qualified on purpose: projects also has a "name" column.
      where t.id = private.to_uuid(split_part(objects.name, '/', 3))
        and p.id = private.to_uuid(split_part(objects.name, '/', 2))
        and p.workspace_id = private.to_uuid(split_part(objects.name, '/', 1)))
  );
alter policy attachments_remove on storage.objects
  using (bucket_id = 'attachments' and private.can_edit_project(private.to_uuid(split_part(name, '/', 2)))
    and (owner_id = auth.uid()::text or private.can_manage_project(private.to_uuid(split_part(name, '/', 2)))));

drop function if exists public.list_orphan_attachment_objects(integer);
drop trigger if exists check_attachment_record on public.attachments;
drop function if exists private.check_attachment_record();
drop function if exists private.attachment_path_recorded(text);
drop index if exists public.attachments_pending_idx;
alter table public.attachments drop column if exists check_status, drop column if exists verified_at;

commit;
