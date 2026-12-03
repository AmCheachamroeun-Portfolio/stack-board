-- Read models. SECURITY INVOKER, so row level security applies to every table they touch.
-- Each returns one JSON document to avoid request waterfalls and N+1 queries.

-- Everything the shell needs on first load, in one round trip.
create function public.get_context()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'profile', (select to_jsonb(p) from public.profiles p where p.id = auth.uid()),
    'preferences', (select to_jsonb(u) from public.user_preferences u where u.user_id = auth.uid()),
    'notification_preferences', (select to_jsonb(n) from public.notification_preferences n where n.user_id = auth.uid()),
    'workspaces', coalesce((select jsonb_agg(to_jsonb(w) || jsonb_build_object('role', m.role) order by w.is_personal desc, lower(w.name))
      from public.workspace_members m join public.workspaces w on w.id = m.workspace_id where m.user_id = auth.uid()), '[]')
  );
$$;

create function public.get_members(p_workspace uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('user_id', m.user_id, 'role', m.role, 'full_name', p.full_name,
    'email', p.email, 'avatar_path', p.avatar_path, 'joined_at', m.created_at) order by m.role, lower(p.full_name)), '[]')
  from public.workspace_members m join public.profiles p on p.id = m.user_id
  where m.workspace_id = p_workspace;
$$;

create function public.list_projects(p_workspace uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(row_to_json(x) order by x.name), '[]') from (
    select p.id, p.workspace_id, p.name, p.key, p.description, p.icon, p.color, p.visibility, p.owner_id,
      p.start_date, p.due_date, p.sprints_enabled, p.archived_at,
      exists (select 1 from public.project_favorites f where f.project_id = p.id and f.user_id = auth.uid()) as is_favorite,
      count(t.id)::int as task_count,
      count(t.completed_at)::int as completed_count
    from public.projects p
    left join public.tasks t on t.project_id = p.id and t.archived_at is null
    where p.workspace_id = p_workspace
    group by p.id
  ) x;
$$;

create function private.task_card(t public.tasks) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', t.id, 'project_id', t.project_id, 'number', t.number, 'title', t.title, 'column_id', t.column_id,
    'position', t.position, 'priority', t.priority, 'type', t.type, 'reporter_id', t.reporter_id,
    'start_date', t.start_date, 'due_date', t.due_date, 'estimate_hours', t.estimate_hours,
    'story_points', t.story_points, 'sprint_id', t.sprint_id, 'parent_task_id', t.parent_task_id,
    'completed_at', t.completed_at, 'archived_at', t.archived_at, 'version', t.version,
    'created_at', t.created_at, 'updated_at', t.updated_at,
    'assignee_ids', coalesce((select jsonb_agg(a.user_id order by a.created_at) from public.task_assignees a where a.task_id = t.id), '[]'),
    'label_ids', coalesce((select jsonb_agg(l.label_id) from public.task_labels l where l.task_id = t.id), '[]'),
    'checklist_total', (select count(*) from public.checklist_items c where c.task_id = t.id),
    'checklist_done', (select count(*) from public.checklist_items c where c.task_id = t.id and c.is_done),
    'comment_count', (select count(*) from public.comments c where c.task_id = t.id),
    'attachment_count', (select count(*) from public.attachments f where f.task_id = t.id),
    'blocked_by', (select count(*) from public.task_dependencies d join public.tasks b on b.id = d.blocking_task_id
                   where d.blocked_task_id = t.id and b.completed_at is null and b.archived_at is null)
  );
$$;
grant execute on function private.task_card(public.tasks) to authenticated;

create function public.get_board(p_project uuid)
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

create function public.get_task(p_task uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.task_card(t) || jsonb_build_object(
    'description', t.description, 'content_version', t.content_version, 'created_by', t.created_by,
    'checklist', coalesce((select jsonb_agg(to_jsonb(c) order by c.position, c.created_at) from public.checklist_items c where c.task_id = t.id), '[]'),
    'comments', coalesce((select jsonb_agg(to_jsonb(c) order by c.created_at) from public.comments c where c.task_id = t.id), '[]'),
    'attachments', coalesce((select jsonb_agg(to_jsonb(f) order by f.created_at) from public.attachments f where f.task_id = t.id), '[]'),
    'dependencies', coalesce((select jsonb_agg(jsonb_build_object('blocking_task_id', d.blocking_task_id, 'blocked_task_id', d.blocked_task_id))
      from public.task_dependencies d where d.blocking_task_id = t.id or d.blocked_task_id = t.id), '[]'),
    'activity', coalesce((select jsonb_agg(to_jsonb(a) order by a.created_at desc) from (
      select * from public.activity_logs where task_id = t.id order by created_at desc limit 40) a), '[]')
  )
  from public.tasks t where t.id = p_task;
$$;

create function private.task_summary(t public.tasks, p public.projects) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', t.id, 'number', t.number, 'title', t.title, 'priority', t.priority, 'type', t.type,
    'due_date', t.due_date, 'completed_at', t.completed_at, 'project_id', p.id, 'project_name', p.name,
    'project_key', p.key, 'project_color', p.color,
    'column_name', (select name from public.board_columns where id = t.column_id));
$$;
grant execute on function private.task_summary(public.tasks, public.projects) to authenticated;

create function public.get_my_tasks(p_workspace uuid)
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

create function public.get_home(p_workspace uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'tasks', public.get_my_tasks(p_workspace),
    'recent_projects', coalesce((select jsonb_agg(row_to_json(r)) from (
      select p.id, p.name, p.key, p.icon, p.color, v.visited_at from public.project_visits v
      join public.projects p on p.id = v.project_id
      where v.user_id = auth.uid() and p.workspace_id = p_workspace and p.archived_at is null
      order by v.visited_at desc limit 6) r), '[]'),
    'activity', coalesce((select jsonb_agg(row_to_json(r)) from (
      select a.id, a.action, a.meta, a.created_at, a.task_id, a.project_id, pr.full_name as actor_name, pr.avatar_path
      from public.activity_logs a left join public.profiles pr on pr.id = a.actor_id
      where a.workspace_id = p_workspace order by a.created_at desc limit 15) r), '[]')
  );
$$;

create function public.get_analytics(p_project uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with open_tasks as (select * from public.tasks where project_id = p_project and archived_at is null)
  select jsonb_build_object(
    'total', (select count(*) from open_tasks),
    'completed', (select count(completed_at) from open_tasks),
    'overdue', (select count(*) from open_tasks where completed_at is null and due_date < current_date),
    'by_status', coalesce((select jsonb_agg(jsonb_build_object('name', c.name, 'color', c.color,
        'count', (select count(*) from open_tasks t where t.column_id = c.id)) order by c.position)
      from public.board_columns c where c.project_id = p_project), '[]'),
    'by_priority', coalesce((select jsonb_object_agg(priority, n) from (select priority, count(*) n from open_tasks group by priority) q), '{}'),
    'workload', coalesce((select jsonb_agg(row_to_json(q) order by q.open desc) from (
      select pr.id as user_id, pr.full_name, count(*)::int as open, coalesce(sum(t.story_points), 0)::int as points
      from open_tasks t join public.task_assignees a on a.task_id = t.id join public.profiles pr on pr.id = a.user_id
      where t.completed_at is null group by pr.id, pr.full_name) q), '[]'),
    'trend', (select jsonb_agg(jsonb_build_object('week', w::date,
        'completed', (select count(*) from public.tasks t where t.project_id = p_project and t.completed_at >= w and t.completed_at < w + interval '7 days'),
        'created', (select count(*) from public.tasks t where t.project_id = p_project and t.created_at >= w and t.created_at < w + interval '7 days')
      ) order by w)
      from generate_series(date_trunc('week', now()) - interval '7 weeks', date_trunc('week', now()), interval '1 week') w)
  );
$$;

create function public.get_burndown(p_sprint uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with s as (select * from public.sprints where id = p_sprint and started_at is not null),
  days as (
    select d::date as day from s,
    generate_series(s.started_at::date, least(coalesce(s.completed_at, now()), now())::date, interval '1 day') d
  )
  select coalesce(jsonb_agg(jsonb_build_object('day', day,
    'remaining_points', (select coalesce(sum(scope_points - done_points), 0) from public.sprint_events e where e.sprint_id = p_sprint and e.created_at < day + 1),
    'remaining_count', (select coalesce(sum(scope_count - done_count), 0) from public.sprint_events e where e.sprint_id = p_sprint and e.created_at < day + 1),
    'scope_points', (select coalesce(sum(scope_points), 0) from public.sprint_events e where e.sprint_id = p_sprint and e.created_at < day + 1)
  ) order by day), '[]')
  from days;
$$;

create function public.search_workspace(p_workspace uuid, p_query text)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  term text := left(btrim(p_query), 80);
  pattern text;
  prefix tsquery;
begin
  if char_length(term) < 2 then return jsonb_build_object('tasks', '[]'::jsonb, 'projects', '[]'::jsonb, 'members', '[]'::jsonb); end if;
  pattern := '%' || replace(replace(replace(term, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  select to_tsquery('simple', string_agg(quote_literal(word) || ':*', ' & ')) into prefix
    from regexp_split_to_table(lower(regexp_replace(term, '[\\'']', ' ', 'g')), '\s+') word where word <> '';
  return jsonb_build_object(
    'tasks', coalesce((select jsonb_agg(x.item) from (
      select private.task_summary(t, p) as item from public.tasks t join public.projects p on p.id = t.project_id
      where p.workspace_id = p_workspace and t.archived_at is null
        and (t.search @@ prefix or t.title ilike pattern or p.key || '-' || lpad(t.number::text, greatest(3, length(t.number::text)), '0') ilike pattern)
      order by coalesce(ts_rank(t.search, prefix), 0) desc, t.updated_at desc limit 12) x), '[]'),
    'projects', coalesce((select jsonb_agg(row_to_json(x)) from (
      select id, name, key, icon, color from public.projects
      where workspace_id = p_workspace and archived_at is null and (name ilike pattern or key ilike pattern) order by name limit 6) x), '[]'),
    'members', coalesce((select jsonb_agg(row_to_json(x)) from (
      select pr.id, pr.full_name, pr.email, pr.avatar_path from public.workspace_members m join public.profiles pr on pr.id = m.user_id
      where m.workspace_id = p_workspace and (pr.full_name ilike pattern or pr.email ilike pattern) order by pr.full_name limit 6) x), '[]')
  );
end $$;

-- Account deletion preflight: refuses while the caller owns shared workspaces, then removes solo ones.
create function public.prepare_account_deletion()
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(); blocked text;
begin
  select string_agg(w.name, ', ') into blocked
    from public.workspace_members m join public.workspaces w on w.id = m.workspace_id
    where m.user_id = uid and m.role = 'owner'
      and exists (select 1 from public.workspace_members o where o.workspace_id = w.id and o.user_id <> uid);
  if blocked is not null then
    raise exception 'Transfer ownership of these workspaces first: %', blocked;
  end if;
  delete from public.workspaces w using public.workspace_members m
    where m.workspace_id = w.id and m.user_id = uid and m.role = 'owner';
end $$;

-- Scheduled work: only the service role (maintenance endpoint) or pg_cron may call this.
create function public.run_deadline_notifications()
returns integer language plpgsql security definer set search_path = '' as $$
declare r record; total integer := 0;
begin
  for r in
    select t.id, t.project_id, t.due_date, a.user_id, p.workspace_id, t as task
    from public.tasks t
    join public.task_assignees a on a.task_id = t.id
    join public.projects p on p.id = t.project_id
    where t.archived_at is null and t.completed_at is null and p.archived_at is null
      and t.due_date between current_date - 7 and current_date + 1 and t.due_date <> current_date
  loop
    perform private.notify(r.user_id,
      (case when r.due_date > current_date then 'deadline_upcoming' else 'task_overdue' end)::public.notification_type,
      r.workspace_id, r.project_id, r.id, private.task_details(r.task) || jsonb_build_object('due_date', r.due_date),
      case when r.due_date > current_date then 'upcoming:' else 'overdue:' end || r.id || ':' || r.due_date);
    total := total + 1;
  end loop;
  return total;
end $$;

-- Lock down execution: nothing is callable anonymously.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on function public.run_deadline_notifications() from authenticated;
