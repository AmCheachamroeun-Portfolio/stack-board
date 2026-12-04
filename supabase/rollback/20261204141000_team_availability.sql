-- Manual rollback of 20261204141000. NOT a migration: nothing runs this automatically.
-- DELETES workspace holidays, and the difference between leave, unavailability and adjustments. Availability
-- entries themselves are kept and keep their hours; afterwards only administrators can manage them.
-- Afterwards record it:  pnpm exec supabase migration repair --status reverted 20261204141000 --remote
begin;

drop policy if exists workspace_channel_read on realtime.messages;
drop policy if exists workspace_channel_write on realtime.messages;
alter publication supabase_realtime drop table public.time_entries;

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

alter policy availability_insert on public.availability_exceptions with check (private.is_admin(workspace_id));
alter policy availability_delete on public.availability_exceptions using (private.is_admin(workspace_id));
drop trigger if exists limit_availability on public.availability_exceptions;
alter table public.availability_exceptions drop column if exists kind;
drop table if exists public.workspace_holidays;
drop function if exists private.limit_availability();
drop function if exists private.limit_holidays();
drop function if exists private.can_record_availability(uuid);

commit;
