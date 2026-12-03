-- Authorization helpers. SECURITY DEFINER so policies can consult membership without recursing into RLS.
create function private.role_in(ws uuid, uid uuid default auth.uid()) returns public.workspace_role
language sql stable security definer set search_path = '' as $$
  select role from public.workspace_members where workspace_id = ws and user_id = uid;
$$;

create function private.is_member(ws uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.role_in(ws) is not null;
$$;

create function private.is_admin(ws uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.role_in(ws) in ('owner', 'admin'), false);
$$;

create function private.user_can_view_project(pid uuid, uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.projects p
    join public.workspace_members m on m.workspace_id = p.workspace_id and m.user_id = uid
    where p.id = pid and (
      p.visibility = 'workspace'
      or m.role in ('owner', 'admin')
      or exists (select 1 from public.project_members pm where pm.project_id = p.id and pm.user_id = uid)
    )
  );
$$;

create function private.can_view_project(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.user_can_view_project(pid, auth.uid());
$$;

create function private.can_edit_project(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can_view_project(pid) and exists (
    select 1 from public.projects p
    join public.workspaces w on w.id = p.workspace_id
    join public.workspace_members m on m.workspace_id = p.workspace_id and m.user_id = auth.uid()
    where p.id = pid and p.archived_at is null and w.archived_at is null and m.role <> 'viewer'
  );
$$;

create function private.can_manage_project(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.projects p
    join public.workspace_members m on m.workspace_id = p.workspace_id and m.user_id = auth.uid()
    where p.id = pid and (m.role in ('owner', 'admin') or (m.role = 'member' and p.owner_id = auth.uid()))
  );
$$;

create function private.shares_workspace(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workspace_members a
    join public.workspace_members b on b.workspace_id = a.workspace_id
    where a.user_id = auth.uid() and b.user_id = other
  );
$$;

-- Parses a uuid without raising, for storage paths and realtime topics supplied by clients.
create function private.to_uuid(value text) returns uuid
language sql immutable set search_path = '' as $$
  select case when value ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then value::uuid end;
$$;

grant usage on schema private to authenticated, service_role;
grant execute on all functions in schema private to authenticated, service_role;

-- Start from zero privileges, then grant exactly what the client needs.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

grant select on public.profiles, public.workspaces, public.workspace_members, public.projects,
  public.project_members, public.project_favorites, public.project_visits, public.board_columns,
  public.sprints, public.tasks, public.task_assignees, public.labels, public.task_labels,
  public.checklist_items, public.task_dependencies, public.comments, public.attachments,
  public.activity_logs, public.notifications, public.notification_preferences,
  public.user_preferences, public.sprint_events to authenticated;
grant select (id, workspace_id, email, role, invited_by, expires_at, accepted_at, declined_at, revoked_at, created_at)
  on public.workspace_invitations to authenticated;

-- Column-level grants stop mass assignment of ownership, counters, positions and workspace links.
grant update (full_name, avatar_path, onboarded_at) on public.profiles to authenticated;
grant update (name, icon, color, logo_path, default_project_visibility) on public.workspaces to authenticated;
grant update (name, description, icon, color, visibility, owner_id, start_date, due_date, sprints_enabled, archived_at)
  on public.projects to authenticated;
grant delete on public.projects to authenticated;
grant insert, delete on public.project_members, public.project_favorites to authenticated;
grant insert, update on public.project_visits to authenticated;
grant insert (project_id, name, color, category, position, wip_limit) on public.board_columns to authenticated;
grant update (name, color, category, wip_limit) on public.board_columns to authenticated;
grant insert (project_id, name, goal, start_date, end_date) on public.sprints to authenticated;
grant update (name, goal, start_date, end_date) on public.sprints to authenticated;
grant delete on public.sprints to authenticated;
grant update (title, description, description_text, priority, type, start_date, due_date, estimate_hours,
  story_points, sprint_id, parent_task_id, archived_at) on public.tasks to authenticated;
grant delete on public.tasks to authenticated;
grant insert, delete on public.task_assignees, public.task_labels, public.task_dependencies to authenticated;
grant insert (project_id, name, color), update (name, color), delete on public.labels to authenticated;
grant insert (task_id, project_id, content, is_done, position), update (content, is_done, position), delete
  on public.checklist_items to authenticated;
grant insert (task_id, project_id, parent_id, body, body_text), update (body, body_text), delete
  on public.comments to authenticated;
grant insert (task_id, project_id, storage_path, file_name, mime_type, size_bytes), delete
  on public.attachments to authenticated;
grant update (read_at), delete on public.notifications to authenticated;
grant insert, update on public.notification_preferences, public.user_preferences to authenticated;

create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or private.shares_workspace(id));
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy workspaces_select on public.workspaces for select to authenticated using (private.is_member(id));
create policy workspaces_update on public.workspaces for update to authenticated
  using (private.is_admin(id)) with check (private.is_admin(id));

create policy members_select on public.workspace_members for select to authenticated
  using (private.is_member(workspace_id));
create policy invitations_select on public.workspace_invitations for select to authenticated
  using (private.is_admin(workspace_id));

create policy projects_select on public.projects for select to authenticated using (private.can_view_project(id));
create policy projects_update on public.projects for update to authenticated
  using (private.can_manage_project(id)) with check (private.can_manage_project(id));
create policy projects_delete on public.projects for delete to authenticated using (private.can_manage_project(id));

create policy project_members_select on public.project_members for select to authenticated
  using (private.can_view_project(project_id));
create policy project_members_insert on public.project_members for insert to authenticated
  with check (private.can_manage_project(project_id));
create policy project_members_delete on public.project_members for delete to authenticated
  using (private.can_manage_project(project_id));

create policy favorites_own on public.project_favorites for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and private.can_view_project(project_id));
create policy visits_own on public.project_visits for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and private.can_view_project(project_id));

create policy columns_select on public.board_columns for select to authenticated
  using (private.can_view_project(project_id));
create policy columns_insert on public.board_columns for insert to authenticated
  with check (private.can_manage_project(project_id));
create policy columns_update on public.board_columns for update to authenticated
  using (private.can_manage_project(project_id)) with check (private.can_manage_project(project_id));

create policy tasks_select on public.tasks for select to authenticated using (private.can_view_project(project_id));
create policy tasks_update on public.tasks for update to authenticated
  using (private.can_edit_project(project_id)) with check (private.can_edit_project(project_id));
create policy tasks_delete on public.tasks for delete to authenticated
  using (private.can_edit_project(project_id) and (created_by = auth.uid() or private.can_manage_project(project_id)));

-- Project-scoped child tables share one shape: viewers read, editors write.
do $$
declare t text;
begin
  foreach t in array array['sprints', 'task_assignees', 'labels', 'task_labels', 'checklist_items', 'task_dependencies'] loop
    execute format('create policy %I on public.%I for select to authenticated using (private.can_view_project(project_id))', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (private.can_edit_project(project_id))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (private.can_edit_project(project_id)) with check (private.can_edit_project(project_id))', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (private.can_edit_project(project_id))', t || '_delete', t);
  end loop;
end $$;

create policy comments_select on public.comments for select to authenticated
  using (private.can_view_project(project_id));
create policy comments_insert on public.comments for insert to authenticated
  with check (private.can_edit_project(project_id) and author_id = auth.uid());
create policy comments_update on public.comments for update to authenticated
  using (private.can_edit_project(project_id) and author_id = auth.uid())
  with check (private.can_edit_project(project_id) and author_id = auth.uid());
create policy comments_delete on public.comments for delete to authenticated
  using (private.can_edit_project(project_id) and (author_id = auth.uid() or private.can_manage_project(project_id)));

create policy attachments_select on public.attachments for select to authenticated
  using (private.can_view_project(project_id));
create policy attachments_insert on public.attachments for insert to authenticated
  with check (
    private.can_edit_project(project_id) and uploader_id = auth.uid()
    and split_part(storage_path, '/', 1) = (select p.workspace_id::text from public.projects p where p.id = project_id)
    and split_part(storage_path, '/', 2) = project_id::text
    and split_part(storage_path, '/', 3) = task_id::text
  );
create policy attachments_delete on public.attachments for delete to authenticated
  using (private.can_edit_project(project_id) and (uploader_id = auth.uid() or private.can_manage_project(project_id)));

create policy activity_select on public.activity_logs for select to authenticated
  using (case when project_id is null then private.is_member(workspace_id) else private.can_view_project(project_id) end);

create policy notifications_select on public.notifications for select to authenticated
  using (user_id = auth.uid() and (project_id is null or private.can_view_project(project_id)));
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_delete on public.notifications for delete to authenticated using (user_id = auth.uid());

create policy notification_preferences_own on public.notification_preferences for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy user_preferences_own on public.user_preferences for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and (last_workspace_id is null or private.is_member(last_workspace_id)));

create policy sprint_events_select on public.sprint_events for select to authenticated
  using (private.can_view_project(project_id));
