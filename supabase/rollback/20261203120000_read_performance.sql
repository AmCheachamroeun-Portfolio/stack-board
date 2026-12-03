-- Manual rollback of 20261203120000. NOT a migration: nothing runs this automatically.
-- Run it only on purpose, in the SQL editor, after taking a backup. Restores the original read policies and read functions. No data changes.
-- Afterwards record it:  pnpm exec supabase migration repair --status reverted 20261203120000 --remote
begin;

alter policy profiles_select on public.profiles using (id = auth.uid() or private.shares_workspace(id));
alter policy workspaces_select on public.workspaces using (private.is_member(id));
alter policy members_select on public.workspace_members using (private.is_member(workspace_id));
alter policy projects_select on public.projects using (private.can_view_project(id));
alter policy project_members_select on public.project_members using (private.can_view_project(project_id));
alter policy columns_select on public.board_columns using (private.can_view_project(project_id));
alter policy tasks_select on public.tasks using (private.can_view_project(project_id));
alter policy sprints_select on public.sprints using (private.can_view_project(project_id));
alter policy task_assignees_select on public.task_assignees using (private.can_view_project(project_id));
alter policy labels_select on public.labels using (private.can_view_project(project_id));
alter policy task_labels_select on public.task_labels using (private.can_view_project(project_id));
alter policy checklist_items_select on public.checklist_items using (private.can_view_project(project_id));
alter policy task_dependencies_select on public.task_dependencies using (private.can_view_project(project_id));
alter policy comments_select on public.comments using (private.can_view_project(project_id));
alter policy attachments_select on public.attachments using (private.can_view_project(project_id));
alter policy sprint_events_select on public.sprint_events using (private.can_view_project(project_id));
alter policy activity_select on public.activity_logs using (case when project_id is null then private.is_member(workspace_id) else private.can_view_project(project_id) end);
alter policy notifications_select on public.notifications using (user_id = auth.uid() and (project_id is null or private.can_view_project(project_id)));

create or replace function public.get_board(p_project uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'project', to_jsonb(p) - 'task_counter',
    'can_edit', private.can_edit_project(p.id),
    'can_manage', private.can_manage_project(p.id),
    'columns', coalesce((select jsonb_agg(to_jsonb(c) order by c.position, c.id) from public.board_columns c where c.project_id = p.id), '[]'),
    'tasks', coalesce((select jsonb_agg(private.task_card(t) order by t.position, t.id) from public.tasks t where t.project_id = p.id and t.archived_at is null), '[]'),
    'labels', coalesce((select jsonb_agg(to_jsonb(l) order by lower(l.name)) from public.labels l where l.project_id = p.id), '[]'),
    'sprints', coalesce((select jsonb_agg(to_jsonb(s) order by s.created_at) from public.sprints s where s.project_id = p.id), '[]'),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', m.user_id, 'role', m.role, 'full_name', pr.full_name,
        'avatar_path', pr.avatar_path, 'email', pr.email,
        'explicit', exists (select 1 from public.project_members pm where pm.project_id = p.id and pm.user_id = m.user_id)) order by pr.full_name)
      from public.workspace_members m join public.profiles pr on pr.id = m.user_id
      where m.workspace_id = p.workspace_id and (p.visibility = 'workspace' or m.role in ('owner', 'admin')
        or exists (select 1 from public.project_members pm where pm.project_id = p.id and pm.user_id = m.user_id))
    ), '[]')
  )
  from public.projects p where p.id = p_project;
$$;

create or replace function public.get_my_tasks(p_workspace uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(x.item order by x.due_date nulls last, x.created_at), '[]') from (
    select private.task_summary(t, p) as item, t.due_date, t.created_at
    from public.task_assignees a
    join public.tasks t on t.id = a.task_id
    join public.projects p on p.id = t.project_id
    where a.user_id = auth.uid() and p.workspace_id = p_workspace and p.archived_at is null and t.archived_at is null
      and (t.completed_at is null or t.completed_at > now() - interval '30 days')
    limit 500
  ) x;
$$;

-- The app falls back to reloading the whole board when this function is missing.
drop function if exists public.get_task_cards(uuid, uuid[], uuid);
drop index if exists public.checklist_items_project_idx, public.comments_project_idx, public.attachments_project_idx;
drop function private.member_workspace_ids();
drop function private.viewable_project_ids();
drop function private.coworker_ids();

commit;
