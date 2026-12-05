create table public.workspace_audit_events (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid,
  actor_id uuid references public.profiles(id) on delete set null,
  entity_id uuid not null,
  event text not null,
  context jsonb not null default '{}',
  created_at timestamptz not null default clock_timestamp()
);
create index workspace_audit_event_order_idx on public.workspace_audit_events (workspace_id, id desc);
create index workspace_audit_actor_idx on public.workspace_audit_events (workspace_id, actor_id, created_at desc, id desc);
create index workspace_audit_event_type_idx on public.workspace_audit_events (workspace_id, event, created_at desc, id desc);
create index workspace_audit_profile_idx on public.workspace_audit_events(actor_id);
alter table public.workspace_audit_events enable row level security;
revoke all on public.workspace_audit_events from public, anon, authenticated;
grant select on public.workspace_audit_events to authenticated;
grant select on public.workspace_audit_events to service_role;
create policy workspace_audit_read on public.workspace_audit_events for select to authenticated
  using (private.is_admin(workspace_id));

create function private.record_workspace_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  before_row jsonb := case when tg_op = 'INSERT' then '{}' else to_jsonb(old) end;
  after_row jsonb := case when tg_op = 'DELETE' then '{}' else to_jsonb(new) end;
  row_data jsonb := case when tg_op = 'DELETE' then before_row else after_row end;
  workspace uuid := (row_data ->> 'workspace_id')::uuid;
  project uuid := (row_data ->> 'project_id')::uuid;
  entity uuid := (row_data ->> 'id')::uuid;
  action text;
  details jsonb := '{}';
begin
  case tg_table_name
    when 'workspaces' then
      workspace := entity;
      if (before_row - 'updated_at') is not distinct from (after_row - 'updated_at') then return null; end if;
      action := 'workspace.updated';
    when 'workspace_members' then
      entity := (row_data ->> 'user_id')::uuid;
      if tg_op = 'UPDATE' and before_row -> 'role' is not distinct from after_row -> 'role' then return null; end if;
      action := 'member.' || case tg_op when 'INSERT' then 'added' when 'DELETE' then 'removed' else 'role_changed' end;
      details := jsonb_strip_nulls(jsonb_build_object('previous_role', before_row ->> 'role', 'role', after_row ->> 'role'));
    when 'workspace_invitations' then
      action := case
        when tg_op = 'INSERT' then 'invitation.created'
        when tg_op = 'DELETE' then 'invitation.removed'
        when before_row -> 'accepted_at' is distinct from after_row -> 'accepted_at' then 'invitation.accepted'
        when before_row -> 'declined_at' is distinct from after_row -> 'declined_at' then 'invitation.declined'
        when before_row -> 'revoked_at' is distinct from after_row -> 'revoked_at' then 'invitation.revoked'
        when before_row -> 'role' is distinct from after_row -> 'role' or
          before_row -> 'expires_at' is distinct from after_row -> 'expires_at' then 'invitation.updated'
      end;
      details := jsonb_build_object('role', row_data ->> 'role');
    when 'projects' then
      project := entity;
      action := case
        when tg_op = 'INSERT' then 'project.created'
        when tg_op = 'DELETE' then 'project.deleted'
        when before_row -> 'archived_at' is distinct from after_row -> 'archived_at' then
          case when after_row ->> 'archived_at' is null then 'project.restored' else 'project.archived' end
        when before_row -> 'visibility' is distinct from after_row -> 'visibility' then 'project.visibility_changed'
        when (before_row - 'updated_at' - 'task_counter') is distinct from (after_row - 'updated_at' - 'task_counter') then 'project.updated'
      end;
      details := jsonb_build_object('visibility', row_data ->> 'visibility');
    when 'project_members' then
      entity := (row_data ->> 'user_id')::uuid;
      action := case tg_op when 'INSERT' then 'project.access_added' when 'DELETE' then 'project.access_removed' end;
    when 'tasks', 'project_notes' then
      action := case
        when tg_op = 'DELETE' then 'task.deleted'
        when before_row -> 'archived_at' is distinct from after_row -> 'archived_at' then
          case when tg_table_name = 'tasks' then 'task.' else 'note.' end ||
          case when after_row ->> 'archived_at' is null then 'restored' else 'archived' end
      end;
    else
      if tg_op = 'UPDATE' and (before_row - 'updated_at') is not distinct from (after_row - 'updated_at') then return null; end if;
      action := case tg_table_name
        when 'custom_fields' then 'custom_field'
        when 'automation_rules' then 'automation_rule'
        when 'task_templates' then 'task_template'
        when 'project_templates' then 'project_template'
        when 'checklist_templates' then 'checklist_template'
      end || '.' || case tg_op when 'INSERT' then 'created' when 'DELETE' then 'deleted' else 'updated' end;
  end case;
  if action is null or entity is null then return null; end if;
  if workspace is null and project is not null then
    select p.workspace_id into workspace from public.projects p where p.id = project;
  end if;
  if workspace is null or not exists (select 1 from public.workspaces where id = workspace) then return null; end if;
  insert into public.workspace_audit_events (workspace_id, project_id, actor_id, entity_id, event, context)
  values (workspace, project, (select id from public.profiles where id = auth.uid()), entity, action, details);
  return null;
end $$;
revoke execute on function private.record_workspace_audit() from public, anon, authenticated;

create trigger audit_workspace after update of name, icon, color, default_project_visibility, archived_at, logo_path
  on public.workspaces for each row execute function private.record_workspace_audit();
create trigger audit_workspace_member after insert or delete or update of role on public.workspace_members
  for each row execute function private.record_workspace_audit();
create trigger audit_workspace_invitation after insert or delete or update of role, expires_at, accepted_at, declined_at, revoked_at
  on public.workspace_invitations for each row execute function private.record_workspace_audit();
create trigger audit_project after insert or delete or update of name, key, visibility, description, icon, color,
  start_date, due_date, sprints_enabled, owner_id, health, archived_at on public.projects
  for each row execute function private.record_workspace_audit();
create trigger audit_project_member after insert or delete on public.project_members
  for each row execute function private.record_workspace_audit();
create trigger audit_task_removal after delete or update of archived_at on public.tasks
  for each row execute function private.record_workspace_audit();
create trigger audit_note_archive after update of archived_at on public.project_notes
  for each row execute function private.record_workspace_audit();
create trigger audit_custom_fields after insert or update or delete on public.custom_fields
  for each row execute function private.record_workspace_audit();
create trigger audit_automation_rules after insert or update or delete on public.automation_rules
  for each row execute function private.record_workspace_audit();
create trigger audit_task_templates after insert or update or delete on public.task_templates
  for each row execute function private.record_workspace_audit();
create trigger audit_project_templates after insert or update or delete on public.project_templates
  for each row execute function private.record_workspace_audit();
create trigger audit_checklist_templates after insert or update or delete on public.checklist_templates
  for each row execute function private.record_workspace_audit();
