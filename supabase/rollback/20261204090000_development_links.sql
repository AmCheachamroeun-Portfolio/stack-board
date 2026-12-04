-- Manual rollback of 20261204090000. NOT a migration: nothing runs this automatically.
-- Run it only on purpose, in the SQL editor, after taking a backup. DELETES development links and listed repositories. Roll back the later 202612041… ones first.
-- Afterwards record it:  pnpm exec supabase migration repair --status reverted 20261204090000 --remote
begin;

create or replace function public.get_board(p_project uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with assignees as (
    select task_id, jsonb_agg(user_id order by created_at) as ids
    from public.task_assignees where project_id = p_project group by task_id
  ), task_label_ids as (
    select task_id, jsonb_agg(label_id) as ids
    from public.task_labels where project_id = p_project group by task_id
  ), checklist as (
    select task_id, count(*) as total, count(*) filter (where is_done) as done
    from public.checklist_items where project_id = p_project group by task_id
  ), comment_totals as (
    select task_id, count(*) as total from public.comments where project_id = p_project group by task_id
  ), attachment_totals as (
    select task_id, count(*) as total from public.attachments where project_id = p_project group by task_id
  ), blockers as (
    select d.blocked_task_id as task_id, count(*) as total
    from public.task_dependencies d
    join public.tasks b on b.id = d.blocking_task_id
    where d.project_id = p_project and b.completed_at is null and b.archived_at is null
    group by d.blocked_task_id
  ), cards as (
    select jsonb_agg(jsonb_build_object(
      'id', t.id, 'project_id', t.project_id, 'number', t.number, 'title', t.title, 'column_id', t.column_id,
      'position', t.position, 'priority', t.priority, 'type', t.type, 'reporter_id', t.reporter_id,
      'start_date', t.start_date, 'due_date', t.due_date, 'estimate_hours', t.estimate_hours,
      'story_points', t.story_points, 'sprint_id', t.sprint_id, 'parent_task_id', t.parent_task_id,
      'completed_at', t.completed_at, 'archived_at', t.archived_at, 'version', t.version,
      'created_at', t.created_at, 'updated_at', t.updated_at,
      'assignee_ids', coalesce(a.ids, '[]'),
      'label_ids', coalesce(l.ids, '[]'),
      'checklist_total', coalesce(c.total, 0),
      'checklist_done', coalesce(c.done, 0),
      'comment_count', coalesce(m.total, 0),
      'attachment_count', coalesce(f.total, 0),
      'blocked_by', coalesce(b.total, 0)
    ) order by t.position, t.id) as list
    from public.tasks t
    left join assignees a on a.task_id = t.id
    left join task_label_ids l on l.task_id = t.id
    left join checklist c on c.task_id = t.id
    left join comment_totals m on m.task_id = t.id
    left join attachment_totals f on f.task_id = t.id
    left join blockers b on b.task_id = t.id
    where t.project_id = p_project and t.archived_at is null
  )
  select jsonb_build_object(
    'project', to_jsonb(p) - 'task_counter',
    'can_edit', private.can_edit_project(p.id),
    'can_manage', private.can_manage_project(p.id),
    'columns', coalesce((select jsonb_agg(to_jsonb(c) order by c.position, c.id) from public.board_columns c where c.project_id = p.id), '[]'),
    'tasks', coalesce((select list from cards), '[]'),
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

create or replace function public.get_task(p_task uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.task_card(t) || jsonb_build_object(
    'description', t.description, 'content_version', t.content_version, 'created_by', t.created_by,
    'checklist', coalesce((select jsonb_agg(to_jsonb(c) order by c.position, c.created_at) from public.checklist_items c where c.task_id = t.id), '[]'),
    'comments', coalesce((select jsonb_agg(to_jsonb(c) order by c.created_at) from public.comments c where c.task_id = t.id), '[]'),
    'attachments', coalesce((select jsonb_agg(to_jsonb(f) order by f.created_at) from public.attachments f where f.task_id = t.id), '[]'),
    'dependencies', coalesce((select jsonb_agg(jsonb_build_object('blocking_task_id', d.blocking_task_id, 'blocked_task_id', d.blocked_task_id))
      from public.task_dependencies d where d.blocking_task_id = t.id or d.blocked_task_id = t.id), '[]'),
    'activity', coalesce((select jsonb_agg(to_jsonb(a) order by a.created_at desc) from (
      select * from public.activity_logs where task_id = t.id order by created_at desc limit 40) a), '[]'),
    'recurrence', (select jsonb_build_object('frequency', r.frequency, 'timezone', r.timezone, 'next_task_id', r.next_task_id,
      'spent', r.generated_at is not null)
      from public.task_recurrences r where r.task_id = t.id)
  )
  from public.tasks t where t.id = p_task;
$$;

drop table public.development_links;
drop table public.project_repositories;
drop function private.prepare_development_link();
drop function private.log_development_link();
drop function private.prepare_project_repository();
drop function private.parse_github_url(text);

commit;
