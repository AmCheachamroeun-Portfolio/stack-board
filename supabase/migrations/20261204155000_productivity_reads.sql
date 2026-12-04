-- Recently opened tasks, the workspace timeline and the personal weekly summary.
-- Additive: one new table, three reads and indexes.

create table public.recent_tasks (
  user_id uuid not null references public.profiles (id) on delete cascade,
  task_id uuid not null references public.tasks (id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (user_id, task_id)
);
create index recent_tasks_order_idx on public.recent_tasks (user_id, viewed_at desc);
create index recent_tasks_task_idx on public.recent_tasks (task_id);
alter table public.recent_tasks enable row level security;
revoke all on public.recent_tasks from anon, authenticated;
grant select, delete on public.recent_tasks to authenticated;
grant all on public.recent_tasks to service_role;
create policy recent_tasks_select on public.recent_tasks for select to authenticated
  using (user_id = (select auth.uid()));
create policy recent_tasks_delete on public.recent_tasks for delete to authenticated
  using (user_id = (select auth.uid()));

-- One row per task however often it is opened, and only the 30 newest are kept.
create function public.record_task_view(p_task uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(); pid uuid;
begin
  select project_id into pid from public.tasks where id = p_task;
  perform private.require(pid is not null and private.can_view_project(pid));
  -- Simultaneous opens in different tabs still retain at most 30 rows.
  perform pg_advisory_xact_lock(hashtextextended('stackboard:recent:' || uid::text, 0));
  insert into public.recent_tasks (user_id, task_id) values (uid, p_task)
    on conflict (user_id, task_id) do update set viewed_at = now();
  delete from public.recent_tasks where user_id = uid and task_id in (
    select task_id from public.recent_tasks where user_id = uid order by viewed_at desc, task_id offset 30);
end $$;

-- Row level security on tasks hides anything the caller can no longer open.
create function public.get_recent_tasks(p_workspace uuid, p_limit integer default 10) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(x.item order by x.viewed_at desc), '[]') from (
    select jsonb_build_object('id', t.id, 'number', t.number, 'title', t.title, 'priority', t.priority,
      'due_date', t.due_date, 'completed_at', t.completed_at, 'project_id', p.id, 'project_name', p.name,
      'project_key', p.key, 'project_color', p.color, 'viewed_at', r.viewed_at) as item, r.viewed_at
    from public.recent_tasks r
    join public.tasks t on t.id = r.task_id
    join public.projects p on p.id = t.project_id
    where r.user_id = (select auth.uid()) and p.workspace_id = p_workspace and t.archived_at is null
    order by r.viewed_at desc
    limit least(greatest(coalesce(p_limit, 10), 1), 30)
  ) x;
$$;

create index tasks_schedule_idx on public.tasks (project_id, due_date, start_date) where archived_at is null;
create index tasks_start_idx on public.tasks (project_id, start_date)
  where archived_at is null and start_date is not null;

-- Dated tasks of every project the caller can open, within a window.
create function public.get_workspace_timeline(p_workspace uuid, p_from date, p_to date,
  p_projects uuid[] default null, p_assignee uuid default null, p_priority public.task_priority default null,
  p_category public.column_category default null, p_milestone uuid default null,
  p_include_completed boolean default true)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare result jsonb;
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then
    raise exception 'Choose a period of up to 400 days';
  end if;
  with scope as (
    select p.id, p.name, p.key, p.color, private.can_edit_project(p.id) as can_edit
    from public.projects p
    where p.workspace_id = p_workspace and p.archived_at is null
      and p.id in (select private.viewable_project_ids())
  ), chosen as (
    select s.id from scope s where p_projects is null or s.id = any (p_projects)
  ), matching as (
    select t.id, t.project_id, t.number, t.title, t.priority, t.type, t.start_date, t.due_date, t.completed_at,
      t.milestone_id, t.column_id, t.version, c.category, c.name as column_name
    from public.tasks t
    join public.board_columns c on c.id = t.column_id
    where t.project_id in (select id from chosen) and t.archived_at is null
      and (t.start_date is not null or t.due_date is not null)
      and coalesce(t.start_date, t.due_date) <= p_to and coalesce(t.due_date, t.start_date) >= p_from
      and (p_include_completed or t.completed_at is null)
      and (p_priority is null or t.priority = p_priority)
      and (p_category is null or c.category = p_category)
      and (p_milestone is null or t.milestone_id = p_milestone)
      and (p_assignee is null or exists (select 1 from public.task_assignees a
        where a.task_id = t.id and a.user_id = p_assignee))
  ), page as (
    select * from matching order by coalesce(start_date, due_date), project_id, number limit 500
  )
  select jsonb_build_object(
    'total', (select count(*) from matching),
    'projects', coalesce((select jsonb_agg(to_jsonb(s) order by lower(s.name)) from scope s), '[]'),
    'tasks', coalesce((select jsonb_agg(to_jsonb(x) || jsonb_build_object('assignee_ids', coalesce(
        (select jsonb_agg(a.user_id order by a.created_at) from public.task_assignees a where a.task_id = x.id), '[]'))
      order by coalesce(x.start_date, x.due_date), x.project_id, x.number) from page x), '[]'),
    'milestones', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'project_id', m.project_id,
        'name', m.name, 'target_date', m.target_date, 'completed_at', m.completed_at) order by m.target_date nulls last, m.name)
      from public.milestones m where m.project_id in (select id from scope) and m.archived_at is null), '[]'),
    'members', coalesce((select jsonb_agg(jsonb_build_object('user_id', pr.id, 'full_name', pr.full_name,
        'avatar_path', pr.avatar_path) order by pr.full_name)
      from public.workspace_members w join public.profiles pr on pr.id = w.user_id
      where w.workspace_id = p_workspace), '[]')
  ) into result;
  return result;
end $$;

-- The caller's own week: what they finished, what is late or coming, what reached them and the time logged.
create function public.get_weekly_summary(p_workspace uuid, p_from date, p_to date, p_timezone text default 'UTC')
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare uid uuid := auth.uid(); starts timestamptz; ends timestamptz; previous_start timestamptz;
  today date; span integer; result jsonb;
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 31 then
    raise exception 'Choose a period of up to a month';
  end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone) then
    raise exception 'Unknown time zone';
  end if;
  starts := p_from::timestamp at time zone p_timezone;
  ends := (p_to + 1)::timestamp at time zone p_timezone;
  today := (now() at time zone p_timezone)::date;
  span := p_to - p_from + 1;
  previous_start := (p_from - span)::timestamp at time zone p_timezone;
  with scope as (
    select p.id, p.name, p.key, p.color from public.projects p
    where p.workspace_id = p_workspace and p.archived_at is null
  ), mine as (
    select t.id, t.number, t.title, t.priority, t.due_date, t.completed_at, t.created_at, a.created_at as assigned_at,
      s.id as project_id, s.name as project_name, s.key as project_key, s.color as project_color
    from public.task_assignees a
    join public.tasks t on t.id = a.task_id
    join scope s on s.id = t.project_id
    where a.user_id = uid and t.archived_at is null
  ), done as (
    select * from mine where completed_at >= starts and completed_at < ends
  ), late as (
    select * from mine where completed_at is null and due_date < today
  ), coming as (
    select * from mine where completed_at is null and due_date >= today and due_date <= today + 7
  ), arrived as (
    select * from mine where assigned_at >= starts and assigned_at < ends
  ), logged as (
    select e.work_date, e.duration_seconds from public.time_entries e
    where e.user_id = uid and e.project_id in (select id from scope) and e.duration_seconds is not null
      and e.work_date between p_from - span and p_to
  ), happened as (
    select l.project_id, count(*) as changes, count(*) filter (where l.actor_id = uid) as by_me
    from public.activity_logs l
    where l.workspace_id = p_workspace and l.project_id in (select id from scope)
      and l.created_at >= starts and l.created_at < ends
    group by l.project_id
  )
  select jsonb_build_object(
    'completed', jsonb_build_object('count', (select count(*) from done),
      'previous', (select count(*) from mine where completed_at >= previous_start and completed_at < starts),
      'tasks', coalesce((select jsonb_agg(to_jsonb(x) order by x.completed_at desc) from (select * from done order by completed_at desc limit 20) x), '[]')),
    'overdue', jsonb_build_object('count', (select count(*) from late),
      'tasks', coalesce((select jsonb_agg(to_jsonb(x) order by x.due_date) from (select * from late order by due_date limit 20) x), '[]')),
    'upcoming', jsonb_build_object('count', (select count(*) from coming),
      'tasks', coalesce((select jsonb_agg(to_jsonb(x) order by x.due_date) from (select * from coming order by due_date limit 20) x), '[]')),
    'assigned', jsonb_build_object('count', (select count(*) from arrived),
      'open', (select count(*) from mine where completed_at is null),
      'tasks', coalesce((select jsonb_agg(to_jsonb(x) order by x.assigned_at desc) from (select * from arrived order by assigned_at desc limit 20) x), '[]')),
    'time', jsonb_build_object(
      'seconds', coalesce((select sum(duration_seconds) from logged where work_date >= p_from), 0),
      'previous_seconds', coalesce((select sum(duration_seconds) from logged where work_date < p_from), 0),
      'days', coalesce((select jsonb_object_agg(work_date, seconds) from (
        select work_date, sum(duration_seconds) as seconds from logged where work_date >= p_from group by work_date) d), '{}')),
    'projects', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'key', s.key, 'color', s.color,
        'changes', h.changes, 'by_me', h.by_me,
        'completed', (select count(*) from done d where d.project_id = s.id)) order by h.changes desc, s.name)
      from happened h join scope s on s.id = h.project_id), '[]')
  ) into result;
  return result;
end $$;

create index activity_workspace_project_idx on public.activity_logs (workspace_id, project_id, created_at desc);

-- The server sends digests, so check the recipient's access explicitly instead of relying on RLS.
create function public.get_pending_notification_digest(p_user uuid) returns setof public.notifications
language sql stable security definer set search_path = '' as $$
  select n.* from public.notifications n
  where n.user_id = p_user and n.read_at is null and n.emailed_at is null
    and n.created_at >= now() - interval '48 hours'
    and (n.project_id is null or private.user_can_view_project(n.project_id, p_user))
  order by n.created_at desc, n.id desc
  limit 20;
$$;
revoke execute on function public.get_pending_notification_digest(uuid) from public, anon, authenticated;
grant execute on function public.get_pending_notification_digest(uuid) to service_role;

revoke execute on function public.record_task_view(uuid), public.get_recent_tasks(uuid, integer),
  public.get_workspace_timeline(uuid, date, date, uuid[], uuid, public.task_priority, public.column_category, uuid, boolean),
  public.get_weekly_summary(uuid, date, date, text) from public, anon;
grant execute on function public.record_task_view(uuid), public.get_recent_tasks(uuid, integer),
  public.get_workspace_timeline(uuid, date, date, uuid[], uuid, public.task_priority, public.column_category, uuid, boolean),
  public.get_weekly_summary(uuid, date, date, text) to authenticated, service_role;
