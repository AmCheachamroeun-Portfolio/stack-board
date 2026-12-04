-- Capacity planning: how many hours people have, so assigned work can be compared with it.
-- Workload itself is not stored. get_workload gathers it from tasks, assignees and time entries on demand.

create table public.workspace_capacity (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  weekly_hours numeric(5, 2) not null default 40,
  -- ISO weekdays: 1 is Monday, 7 is Sunday.
  working_days smallint[] not null default '{1,2,3,4,5}'
    check (cardinality(working_days) between 1 and 7 and working_days <@ '{1,2,3,4,5,6,7}'::smallint[]),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  check (weekly_hours >= 0 and weekly_hours <= 24 * cardinality(working_days))
);

-- One person's difference from the workspace default. A null column means "same as the default".
create table public.member_capacity (
  workspace_id uuid not null,
  user_id uuid not null,
  weekly_hours numeric(5, 2) check (weekly_hours between 0 and 168),
  working_days smallint[]
    check (cardinality(working_days) between 1 and 7 and working_days <@ '{1,2,3,4,5,6,7}'::smallint[]),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (workspace_id, user_id),
  foreign key (workspace_id, user_id) references public.workspace_members (workspace_id, user_id) on delete cascade,
  check (weekly_hours is not null or working_days is not null)
);

-- The share of a person's capacity reserved for one project.
create table public.project_allocations (
  project_id uuid not null,
  workspace_id uuid not null,
  user_id uuid not null,
  percent smallint not null check (percent between 0 and 100),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (project_id, user_id),
  foreign key (project_id, workspace_id) references public.projects (id, workspace_id) on delete cascade,
  foreign key (workspace_id, user_id) references public.workspace_members (workspace_id, user_id) on delete cascade
);
create index project_allocations_person_idx on public.project_allocations (workspace_id, user_id);

-- Days on which a person has a different number of hours. Deliberately no reason field.
create table public.availability_exceptions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  user_id uuid not null,
  start_date date not null,
  end_date date not null,
  hours_per_day numeric(4, 2) not null default 0 check (hours_per_day between 0 and 24),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (workspace_id, user_id) references public.workspace_members (workspace_id, user_id) on delete cascade,
  constraint availability_exceptions_period check (end_date >= start_date and end_date - start_date <= 366)
);
create index availability_exceptions_person_idx on public.availability_exceptions (workspace_id, user_id, end_date);

alter table public.workspace_capacity enable row level security;
alter table public.member_capacity enable row level security;
alter table public.project_allocations enable row level security;
alter table public.availability_exceptions enable row level security;

revoke all on public.workspace_capacity, public.member_capacity, public.project_allocations,
  public.availability_exceptions from anon, authenticated;
grant all on public.workspace_capacity, public.member_capacity, public.project_allocations,
  public.availability_exceptions to service_role;
-- Settings are written only through the functions below.
grant select on public.workspace_capacity, public.member_capacity, public.project_allocations,
  public.availability_exceptions to authenticated;
grant insert (workspace_id, user_id, start_date, end_date, hours_per_day), delete
  on public.availability_exceptions to authenticated;

create policy workspace_capacity_select on public.workspace_capacity for select to authenticated
  using (workspace_id in (select private.member_workspace_ids()));
create policy member_capacity_select on public.member_capacity for select to authenticated
  using (workspace_id in (select private.member_workspace_ids()));
create policy project_allocations_select on public.project_allocations for select to authenticated
  using (project_id in (select private.viewable_project_ids()));
create policy availability_select on public.availability_exceptions for select to authenticated
  using (workspace_id in (select private.member_workspace_ids()));
create policy availability_insert on public.availability_exceptions for insert to authenticated
  with check (private.is_admin(workspace_id));
create policy availability_delete on public.availability_exceptions for delete to authenticated
  using (private.is_admin(workspace_id));

create function public.set_workspace_capacity(p_workspace uuid, p_weekly_hours numeric, p_working_days smallint[])
returns void language plpgsql security definer set search_path = '' as $$
declare days smallint[];
begin
  perform private.require_user();
  perform private.require(private.is_admin(p_workspace));
  days := array(select distinct d from unnest(p_working_days) d where d between 1 and 7 order by 1);
  if cardinality(days) = 0 then raise exception 'Choose at least one working day'; end if;
  if p_weekly_hours is null or p_weekly_hours < 0 or p_weekly_hours > 24 * cardinality(days) then
    raise exception 'Weekly hours must fit into the working days';
  end if;
  insert into public.workspace_capacity as c (workspace_id, weekly_hours, working_days, updated_by)
    values (p_workspace, p_weekly_hours, days, auth.uid())
    on conflict (workspace_id) do update
    set weekly_hours = excluded.weekly_hours, working_days = excluded.working_days,
        updated_by = excluded.updated_by, updated_at = now();
end $$;

-- Leaving both values out removes the person's adjustment.
create function public.set_member_capacity(p_workspace uuid, p_user uuid,
  p_weekly_hours numeric default null, p_working_days smallint[] default null)
returns void language plpgsql security definer set search_path = '' as $$
declare days smallint[]; effective_days integer; effective_hours numeric;
begin
  perform private.require_user();
  perform private.require(private.is_admin(p_workspace));
  if not exists (select 1 from public.workspace_members where workspace_id = p_workspace and user_id = p_user) then
    raise exception 'That person is not in this workspace';
  end if;
  if p_weekly_hours is null and p_working_days is null then
    delete from public.member_capacity where workspace_id = p_workspace and user_id = p_user;
    return;
  end if;
  if p_working_days is not null then
    days := array(select distinct d from unnest(p_working_days) d where d between 1 and 7 order by 1);
    if cardinality(days) = 0 then raise exception 'Choose at least one working day'; end if;
  end if;
  select coalesce(cardinality(days), cardinality(w.working_days), 5), coalesce(p_weekly_hours, w.weekly_hours, 40)
    into effective_days, effective_hours
    from (select 1) one left join public.workspace_capacity w on w.workspace_id = p_workspace;
  if effective_hours < 0 or effective_hours > 24 * effective_days then
    raise exception 'Weekly hours must fit into the working days';
  end if;
  insert into public.member_capacity (workspace_id, user_id, weekly_hours, working_days, updated_by)
    values (p_workspace, p_user, p_weekly_hours, days, auth.uid())
    on conflict (workspace_id, user_id) do update
    set weekly_hours = excluded.weekly_hours, working_days = excluded.working_days,
        updated_by = excluded.updated_by, updated_at = now();
end $$;

-- Leaving the share out removes the allocation.
create function public.set_project_allocation(p_project uuid, p_user uuid, p_percent integer default null)
returns void language plpgsql security definer set search_path = '' as $$
declare ws uuid;
begin
  perform private.require_user();
  perform private.require(private.can_manage_project(p_project));
  if p_percent is null then
    delete from public.project_allocations where project_id = p_project and user_id = p_user;
    return;
  end if;
  if p_percent < 0 or p_percent > 100 then raise exception 'A share is between 0 and 100 percent'; end if;
  if not private.user_can_view_project(p_project, p_user) then
    raise exception 'That person cannot access this project';
  end if;
  select workspace_id into ws from public.projects where id = p_project;
  insert into public.project_allocations (project_id, workspace_id, user_id, percent, updated_by)
    values (p_project, ws, p_user, p_percent, auth.uid())
    on conflict (project_id, user_id) do update
    set percent = excluded.percent, updated_by = excluded.updated_by, updated_at = now();
end $$;

-- Everything the workload page needs in one request. Runs as the caller, so row level security decides
-- which projects, tasks and time entries are counted.
create function public.get_workload(p_workspace uuid, p_from date, p_to date, p_project uuid default null)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare result jsonb;
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 183 then
    raise exception 'Choose a period of up to six months';
  end if;
  if not exists (select 1 from public.workspaces where id = p_workspace)
    or (p_project is not null
        and not exists (select 1 from public.projects where id = p_project and workspace_id = p_workspace)) then
    return null;
  end if;

  with scope as (
    select id from public.projects
    where workspace_id = p_workspace and case when p_project is null then archived_at is null else id = p_project end
  ), work as (
    -- Every open task, whatever its dates, and those finished in the period (a day of slack for time zones).
    select t.id, t.project_id, t.number, t.title, t.priority, t.milestone_id, t.start_date, t.due_date,
      t.estimate_hours, t.completed_at, c.category
    from public.tasks t
    join scope s on s.id = t.project_id
    join public.board_columns c on c.id = t.column_id
    where t.archived_at is null
      and (t.completed_at is null or (t.completed_at >= p_from - 1 and t.completed_at < p_to + 2))
  ), assignees as (
    select task_id, jsonb_agg(user_id order by created_at, user_id) as ids
    from public.task_assignees where project_id in (select id from scope) group by task_id
  ), entries as (
    select task_id, user_id, work_date, duration_seconds from public.time_entries
    where project_id in (select id from scope) and duration_seconds is not null
  ), spent as (
    select task_id, sum(duration_seconds)::bigint as seconds from entries group by task_id
  ), period as (
    select user_id, task_id, sum(duration_seconds)::bigint as seconds from entries
    where work_date between p_from and p_to and user_id is not null group by user_id, task_id
  )
  select jsonb_build_object(
    'default', coalesce(
      (select jsonb_build_object('weekly_hours', weekly_hours, 'working_days', working_days)
         from public.workspace_capacity where workspace_id = p_workspace),
      jsonb_build_object('weekly_hours', 40, 'working_days', jsonb_build_array(1, 2, 3, 4, 5))),
    'can_configure', private.is_admin(p_workspace),
    'can_allocate', p_project is not null and private.can_manage_project(p_project),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
          'user_id', m.user_id, 'role', m.role, 'full_name', pr.full_name, 'avatar_path', pr.avatar_path,
          'weekly_hours', mc.weekly_hours, 'working_days', mc.working_days, 'allocation', pa.percent,
          'allocated_total', (select sum(a.percent) from public.project_allocations a
             join public.projects p on p.id = a.project_id and p.archived_at is null
             where a.workspace_id = p_workspace and a.user_id = m.user_id)
        ) order by lower(pr.full_name), m.user_id)
      from public.workspace_members m
      join public.profiles pr on pr.id = m.user_id
      left join public.member_capacity mc on mc.workspace_id = m.workspace_id and mc.user_id = m.user_id
      left join public.project_allocations pa on pa.project_id = p_project and pa.user_id = m.user_id
      where m.workspace_id = p_workspace and (p_project is null or exists (
        select 1 from public.projects p where p.id = p_project and (p.visibility = 'workspace'
          or m.role in ('owner', 'admin')
          or exists (select 1 from public.project_members x where x.project_id = p.id and x.user_id = m.user_id))))
    ), '[]'),
    'exceptions', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'user_id', user_id, 'start_date', start_date,
          'end_date', end_date, 'hours_per_day', hours_per_day) order by start_date, id)
      from public.availability_exceptions
      where workspace_id = p_workspace and end_date >= least(p_from, current_date - 1)
    ), '[]'),
    'tasks', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', w.id, 'project_id', w.project_id, 'number', w.number, 'title', w.title, 'priority', w.priority,
          'category', w.category, 'milestone_id', w.milestone_id, 'start_date', w.start_date,
          'due_date', w.due_date, 'estimate_hours', w.estimate_hours, 'completed_at', w.completed_at,
          'tracked_seconds', coalesce(s.seconds, 0), 'assignee_ids', coalesce(a.ids, '[]')
        ) order by w.due_date nulls last, w.project_id, w.number)
      from work w left join assignees a on a.task_id = w.id left join spent s on s.task_id = w.id
    ), '[]'),
    'time', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', x.user_id, 'task_id', x.task_id, 'seconds', x.seconds,
          'priority', t.priority, 'category', c.category, 'milestone_id', t.milestone_id))
      from period x
      join public.tasks t on t.id = x.task_id
      join public.board_columns c on c.id = t.column_id
    ), '[]'),
    'projects', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'key', key, 'archived', archived_at is not null)
        order by lower(name), id)
      from public.projects where workspace_id = p_workspace and (archived_at is null or id = p_project)
    ), '[]'),
    'milestones', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'name', name) order by target_date nulls last, created_at, id)
      from public.milestones where project_id = p_project and archived_at is null
    ), '[]')
  ) into result;
  return result;
end $$;

revoke execute on function public.set_workspace_capacity(uuid, numeric, smallint[]),
  public.set_member_capacity(uuid, uuid, numeric, smallint[]),
  public.set_project_allocation(uuid, uuid, integer),
  public.get_workload(uuid, date, date, uuid)
  from public, anon;
grant execute on function public.set_workspace_capacity(uuid, numeric, smallint[]),
  public.set_member_capacity(uuid, uuid, numeric, smallint[]),
  public.set_project_allocation(uuid, uuid, integer),
  public.get_workload(uuid, date, date, uuid)
  to authenticated, service_role;
