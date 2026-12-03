-- Read performance.
-- Before this migration every SELECT policy asked "may this user see project X?" once per row, through a
-- SECURITY DEFINER function Postgres cannot inline. A 500-task board repeated that check thousands of times.
-- The policies below build the caller's set of visible ids once per statement and test membership against it.
-- Who can see what is unchanged; only SELECT policies and read functions are touched, and no data is modified.

create function private.member_workspace_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select workspace_id from public.workspace_members where user_id = auth.uid();
$$;

-- Same rule as private.user_can_view_project, expressed as a set.
create function private.viewable_project_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.workspace_members m
  join public.projects p on p.workspace_id = m.workspace_id
  where m.user_id = auth.uid() and (
    p.visibility = 'workspace'
    or m.role in ('owner', 'admin')
    or exists (select 1 from public.project_members pm where pm.project_id = p.id and pm.user_id = m.user_id)
  );
$$;

create function private.coworker_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select b.user_id from public.workspace_members a
  join public.workspace_members b on b.workspace_id = a.workspace_id
  where a.user_id = auth.uid();
$$;

revoke execute on function private.member_workspace_ids(), private.viewable_project_ids(), private.coworker_ids() from public;
grant execute on function private.member_workspace_ids(), private.viewable_project_ids(), private.coworker_ids()
  to authenticated, service_role;

alter policy profiles_select on public.profiles
  using (id = (select auth.uid()) or id in (select private.coworker_ids()));
alter policy workspaces_select on public.workspaces using (id in (select private.member_workspace_ids()));
alter policy members_select on public.workspace_members using (workspace_id in (select private.member_workspace_ids()));
alter policy projects_select on public.projects using (id in (select private.viewable_project_ids()));
alter policy project_members_select on public.project_members using (project_id in (select private.viewable_project_ids()));
alter policy columns_select on public.board_columns using (project_id in (select private.viewable_project_ids()));
alter policy tasks_select on public.tasks using (project_id in (select private.viewable_project_ids()));
alter policy sprints_select on public.sprints using (project_id in (select private.viewable_project_ids()));
alter policy task_assignees_select on public.task_assignees using (project_id in (select private.viewable_project_ids()));
alter policy labels_select on public.labels using (project_id in (select private.viewable_project_ids()));
alter policy task_labels_select on public.task_labels using (project_id in (select private.viewable_project_ids()));
alter policy checklist_items_select on public.checklist_items using (project_id in (select private.viewable_project_ids()));
alter policy task_dependencies_select on public.task_dependencies using (project_id in (select private.viewable_project_ids()));
alter policy comments_select on public.comments using (project_id in (select private.viewable_project_ids()));
alter policy attachments_select on public.attachments using (project_id in (select private.viewable_project_ids()));
alter policy sprint_events_select on public.sprint_events using (project_id in (select private.viewable_project_ids()));
alter policy activity_select on public.activity_logs using (
  case when project_id is null then workspace_id in (select private.member_workspace_ids())
  else project_id in (select private.viewable_project_ids()) end
);
alter policy notifications_select on public.notifications using (
  user_id = (select auth.uid()) and (project_id is null or project_id in (select private.viewable_project_ids()))
);

-- The board reads each child table once and joins the totals on, instead of seven lookups per card.
create index checklist_items_project_idx on public.checklist_items (project_id);
create index comments_project_idx on public.comments (project_id);
create index attachments_project_idx on public.attachments (project_id);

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

-- Column names come from a join rather than a lookup per task.
create or replace function public.get_my_tasks(p_workspace uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(x.item order by x.due_date nulls last, x.created_at, x.id), '[]') from (
    select jsonb_build_object('id', t.id, 'number', t.number, 'title', t.title, 'priority', t.priority, 'type', t.type,
      'due_date', t.due_date, 'completed_at', t.completed_at, 'project_id', p.id, 'project_name', p.name,
      'project_key', p.key, 'project_color', p.color, 'column_name', c.name) as item, t.due_date, t.created_at, t.id
    from public.task_assignees a
    join public.tasks t on t.id = a.task_id
    join public.projects p on p.id = t.project_id
    left join public.board_columns c on c.id = t.column_id
    where a.user_id = auth.uid() and p.workspace_id = p_workspace and p.archived_at is null and t.archived_at is null
      and (t.completed_at is null or t.completed_at > now() - interval '30 days')
    limit 500
  ) x;
$$;

-- Lets the app refresh just the cards a change touched instead of downloading the whole board again.
-- Tasks blocked by a changed task are included, because their "blocked" count may have changed with it.
-- p_column additionally returns that column's positions, which a move may have renumbered.
create function public.get_task_cards(p_project uuid, p_ids uuid[], p_column uuid default null)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with asked as (select unnest(p_ids[1:200]) as id),
  wanted as (
    select id from asked
    union
    select d.blocked_task_id from public.task_dependencies d
    where d.project_id = p_project and d.blocking_task_id in (select id from asked)
  )
  select jsonb_build_object(
    'requested', coalesce((select jsonb_agg(id) from wanted), '[]'),
    'cards', coalesce((select jsonb_agg(private.task_card(t)) from public.tasks t
      where t.project_id = p_project and t.archived_at is null and t.id in (select id from wanted)), '[]'),
    'positions', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'position', t.position)) from public.tasks t
      where p_column is not null and t.project_id = p_project and t.column_id = p_column and t.archived_at is null), '[]')
  );
$$;
revoke execute on function public.get_task_cards(uuid, uuid[], uuid) from public, anon;
grant execute on function public.get_task_cards(uuid, uuid[], uuid) to authenticated, service_role;
