-- Team availability: leave and temporary unavailability that people can record for themselves, public holidays
-- for a workspace, and a workload read that serves the calendar. Existing exceptions become 'adjustment' and
-- keep the same effect. This is for planning only: no balances, approvals or reasons are stored.

alter table public.availability_exceptions
  add column kind text not null default 'adjustment'
    constraint availability_exceptions_kind check (kind in ('leave', 'unavailable', 'adjustment')),
  add constraint availability_exceptions_leave_hours check (kind <> 'leave' or hours_per_day = 0);

create table public.workspace_holidays (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  day date not null check (day between date '2000-01-01' and date '2100-12-31'),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (workspace_id, day)
);

-- Anyone who can take part in a workspace (not a viewer) may record their own time away.
create function private.can_record_availability(ws uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workspace_members m join public.workspaces w on w.id = m.workspace_id
    where m.workspace_id = ws and m.user_id = auth.uid() and m.role <> 'viewer' and w.archived_at is null
  );
$$;
revoke execute on function private.can_record_availability(uuid) from public, anon;
grant execute on function private.can_record_availability(uuid) to authenticated, service_role;

-- Members can now write rows, so the table needs a ceiling.
create function private.limit_availability() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.workspace_id::text || new.user_id::text, 6));
  if (select count(*) from public.availability_exceptions
      where workspace_id = new.workspace_id and user_id = new.user_id) >= 500 then
    raise exception 'This person already has 500 availability entries. Remove old ones first.';
  end if;
  return new;
end $$;
create trigger limit_availability before insert on public.availability_exceptions
  for each row execute function private.limit_availability();

create function private.limit_holidays() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.name := btrim(new.name);
  perform pg_advisory_xact_lock(hashtextextended(new.workspace_id::text, 7));
  if (select count(*) from public.workspace_holidays where workspace_id = new.workspace_id) >= 500 then
    raise exception 'A workspace can keep up to 500 holidays. Remove old ones first.';
  end if;
  return new;
end $$;
create trigger limit_holidays before insert on public.workspace_holidays
  for each row execute function private.limit_holidays();
revoke execute on function private.limit_availability(), private.limit_holidays() from public, anon, authenticated;

alter table public.workspace_holidays enable row level security;
revoke all on public.workspace_holidays from anon, authenticated;
grant select, delete on public.workspace_holidays to authenticated;
grant insert (workspace_id, day, name) on public.workspace_holidays to authenticated;
grant all on public.workspace_holidays to service_role;
create policy workspace_holidays_select on public.workspace_holidays for select to authenticated
  using (workspace_id in (select private.member_workspace_ids()));
create policy workspace_holidays_insert on public.workspace_holidays for insert to authenticated
  with check (private.is_admin(workspace_id));
create policy workspace_holidays_delete on public.workspace_holidays for delete to authenticated
  using (private.is_admin(workspace_id));

grant insert (kind) on public.availability_exceptions to authenticated;
-- Admins manage everyone. Others manage the leave and unavailability they recorded for themselves; they cannot
-- write or remove an adjustment, which could raise their hours.
alter policy availability_insert on public.availability_exceptions
  with check (
    private.is_admin(workspace_id)
    or (user_id = (select auth.uid()) and kind in ('leave', 'unavailable')
        and private.can_record_availability(workspace_id))
  );
alter policy availability_delete on public.availability_exceptions
  using (
    private.is_admin(workspace_id)
    or (user_id = (select auth.uid()) and created_by = (select auth.uid()) and kind in ('leave', 'unavailable')
        and private.can_record_availability(workspace_id))
  );

-- Same signature as before; the result gains fields. An older app ignores them.
-- Time entries are now read only for the tasks that are returned, instead of every entry in scope.
create or replace function public.get_workload(p_workspace uuid, p_from date, p_to date, p_project uuid default null)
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
  ), work as materialized (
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
  ), spent as (
    select task_id, sum(duration_seconds)::bigint as seconds from public.time_entries
    where task_id in (select id from work) and duration_seconds is not null
    group by task_id
  ), period as (
    select user_id, task_id, sum(duration_seconds)::bigint as seconds from public.time_entries
    where project_id in (select id from scope) and work_date between p_from and p_to
      and duration_seconds is not null and user_id is not null
    group by user_id, task_id
  )
  select jsonb_build_object(
    'default', coalesce(
      (select jsonb_build_object('weekly_hours', weekly_hours, 'working_days', working_days)
         from public.workspace_capacity where workspace_id = p_workspace),
      jsonb_build_object('weekly_hours', 40, 'working_days', jsonb_build_array(1, 2, 3, 4, 5))),
    'user_id', auth.uid(),
    'can_configure', private.is_admin(p_workspace),
    'can_record_own', private.can_record_availability(p_workspace),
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
          'end_date', end_date, 'hours_per_day', hours_per_day, 'kind', kind, 'created_by', created_by)
        order by start_date, id)
      from public.availability_exceptions
      where workspace_id = p_workspace and end_date >= least(p_from, current_date - 1)
    ), '[]'),
    -- Overdue and long-running work is placed outside the period too, so holidays after it are included.
    'holidays', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'day', day, 'name', name) order by day)
      from public.workspace_holidays
      where workspace_id = p_workspace and day >= least(p_from, current_date - 1)
        and day <= greatest(p_to, current_date) + 366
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
      select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'project_id', m.project_id)
        order by m.target_date nulls last, m.created_at, m.id)
      from public.milestones m where m.project_id in (select id from scope) and m.archived_at is null
    ), '[]')
  ) into result;
  return result;
end $$;

-- Live updates. Capacity settings are announced by the app over a private channel named "workspace:{id}",
-- which avoids publishing those tables. Logged time is published like tasks, filtered by row level security.
alter publication supabase_realtime add table public.time_entries;
create policy workspace_channel_read on realtime.messages for select to authenticated
  using (split_part(realtime.topic(), ':', 1) = 'workspace'
    and private.is_member(private.to_uuid(split_part(realtime.topic(), ':', 2))));
create policy workspace_channel_write on realtime.messages for insert to authenticated
  with check (split_part(realtime.topic(), ':', 1) = 'workspace'
    and private.can_record_availability(private.to_uuid(split_part(realtime.topic(), ':', 2))));
