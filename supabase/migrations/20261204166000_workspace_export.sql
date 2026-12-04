create function public.export_workspace_rows(
  p_workspace uuid, p_dataset text, p_after text default '', p_project uuid default null
) returns table (cursor text, data jsonb)
language plpgsql stable security invoker set search_path = '' as $$
begin
  if not exists (
    select 1 from public.workspace_members m
    where m.workspace_id = p_workspace and m.user_id = auth.uid() and m.role in ('owner', 'admin')
  ) then
    raise exception 'Permission denied' using errcode = '42501';
  end if;
  if p_dataset is null or p_dataset not in (
    'projects', 'tasks', 'fields', 'field_values', 'milestones', 'sprints', 'time_entries', 'dependencies'
  ) then
    raise exception 'Unknown export dataset';
  end if;

  return query
  with projects as (
    select p.* from public.projects p
    where p.workspace_id = p_workspace and (p_project is null or p.id = p_project)
  ), rows as (
    select p.id::text as key, jsonb_build_object(
      'id', p.id, 'workspace_id', p.workspace_id, 'key', p.key, 'name', p.name, 'description', p.description,
      'visibility', p.visibility, 'start_date', p.start_date, 'due_date', p.due_date, 'archived_at', p.archived_at
    ) as row from projects p where p_dataset = 'projects'
    union all
    select t.id::text, jsonb_build_object(
      'id', t.id, 'project_id', t.project_id, 'number', t.number, 'column_id', t.column_id, 'title', t.title,
      'description', t.description, 'type', t.type, 'priority', t.priority, 'parent_task_id', t.parent_task_id,
      'start_date', t.start_date, 'due_date', t.due_date, 'estimate_hours', t.estimate_hours, 'story_points', t.story_points,
      'sprint_id', t.sprint_id, 'milestone_id', t.milestone_id, 'completed_at', t.completed_at, 'archived_at', t.archived_at
    ) from public.tasks t join projects p on p.id = t.project_id where p_dataset = 'tasks'
    union all
    select f.id::text, jsonb_build_object(
      'id', f.id, 'project_id', f.project_id, 'name', f.name, 'kind', f.kind, 'options', f.options
    ) from public.custom_fields f join projects p on p.id = f.project_id where p_dataset = 'fields'
    union all
    select v.task_id::text || ':' || v.field_id::text, jsonb_build_object(
      'project_id', v.project_id, 'task_id', v.task_id, 'field_id', v.field_id, 'value', v.value
    ) from public.task_field_values v join projects p on p.id = v.project_id where p_dataset = 'field_values'
    union all
    select m.id::text, jsonb_build_object(
      'id', m.id, 'project_id', m.project_id, 'name', m.name, 'description', m.description,
      'target_date', m.target_date, 'completed_at', m.completed_at, 'archived_at', m.archived_at
    ) from public.milestones m join projects p on p.id = m.project_id where p_dataset = 'milestones'
    union all
    select s.id::text, jsonb_build_object(
      'id', s.id, 'project_id', s.project_id, 'name', s.name, 'goal', s.goal,
      'start_date', s.start_date, 'end_date', s.end_date, 'status', s.status, 'completed_at', s.completed_at
    ) from public.sprints s join projects p on p.id = s.project_id where p_dataset = 'sprints'
    union all
    select e.id::text, jsonb_build_object(
      'id', e.id, 'project_id', e.project_id, 'task_id', e.task_id, 'user_id', e.user_id,
      'work_date', e.work_date, 'duration_seconds', e.duration_seconds, 'source', e.source, 'description', e.description
    ) from public.time_entries e join projects p on p.id = e.project_id where p_dataset = 'time_entries'
    union all
    select d.blocking_task_id::text || ':' || d.blocked_task_id::text, jsonb_build_object(
      'project_id', d.project_id, 'blocking_task_id', d.blocking_task_id, 'blocked_task_id', d.blocked_task_id
    ) from public.task_dependencies d join projects p on p.id = d.project_id where p_dataset = 'dependencies'
  )
  select rows.key, rows.row from rows
  where rows.key collate "C" > coalesce(p_after, '') collate "C"
  order by rows.key collate "C" limit 100;
end $$;

revoke execute on function public.export_workspace_rows(uuid, text, text, uuid) from public, anon;
grant execute on function public.export_workspace_rows(uuid, text, text, uuid) to authenticated;
