-- Time tracking: timers and manual entries on tasks. Additive: no existing data is changed.
-- A running timer is one row with a start time. Nothing is written while it runs.

create table public.time_entries (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null,
  project_id uuid not null,
  user_id uuid default auth.uid() references public.profiles (id) on delete set null,
  -- The calendar day the work counts towards, in the person's own time zone.
  work_date date not null,
  duration_seconds integer check (duration_seconds between 0 and 2678400),
  description text not null default '' check (char_length(description) <= 500),
  started_at timestamptz,
  ended_at timestamptz,
  source text not null default 'manual' check (source in ('manual', 'timer')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint time_entry_shape check (
    (source = 'manual' and started_at is null and ended_at is null and duration_seconds is not null)
    or (source = 'timer' and started_at is not null and (ended_at is null) = (duration_seconds is null)
      and (ended_at is null or ended_at >= started_at))),
  foreign key (task_id, project_id) references public.tasks (id, project_id) on update cascade on delete cascade
);
-- However many tabs or devices press start, a person has one running timer.
create unique index time_entries_one_running on public.time_entries (user_id) where ended_at is null and source = 'timer';
create index time_entries_task_idx on public.time_entries (task_id, work_date desc);
create index time_entries_person_idx on public.time_entries (user_id, work_date desc);
create index time_entries_project_idx on public.time_entries (project_id, work_date);

create function private.check_time_entry() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- "Tomorrow" is allowed because someone east of the server is already there.
  if new.work_date > current_date + 1 then raise exception 'Time cannot be logged for a future date'; end if;
  if new.work_date < date '2000-01-01' then raise exception 'That date is too far in the past'; end if;
  new.description := btrim(new.description);
  if tg_op = 'INSERT' then
    if new.source = 'manual' and new.duration_seconds not between 60 and 86400 then
      raise exception 'Enter between 1 minute and 24 hours';
    end if;
  else
    -- Stopping a timer records what really elapsed; only a typed duration is limited.
    if new.duration_seconds is distinct from old.duration_seconds and not (old.ended_at is null and new.ended_at is not null) then
      if old.source = 'timer' and old.ended_at is null then raise exception 'Stop the timer before changing it'; end if;
      if new.duration_seconds not between 60 and 86400 then raise exception 'Enter between 1 minute and 24 hours'; end if;
    end if;
    new.updated_at := now();
  end if;
  return new;
end $$;
create trigger check_time_entry before insert or update of work_date, duration_seconds, description, ended_at
  on public.time_entries for each row execute function private.check_time_entry();

alter table public.time_entries enable row level security;
revoke all on public.time_entries from anon, authenticated;
grant select, delete on public.time_entries to authenticated;
-- Who, when it started and when it stopped are never taken from the client.
grant insert (task_id, project_id, work_date, duration_seconds, description) on public.time_entries to authenticated;
grant update (work_date, duration_seconds, description) on public.time_entries to authenticated;
grant all on public.time_entries to service_role;
create policy time_entries_select on public.time_entries for select to authenticated
  using (project_id in (select private.viewable_project_ids()));
create policy time_entries_insert on public.time_entries for insert to authenticated
  with check (user_id = (select auth.uid()) and private.can_edit_project(project_id));
create policy time_entries_update on public.time_entries for update to authenticated
  using (user_id = (select auth.uid()) and private.can_edit_project(project_id))
  with check (user_id = (select auth.uid()) and private.can_edit_project(project_id));
create policy time_entries_delete on public.time_entries for delete to authenticated
  using ((user_id = (select auth.uid()) and private.can_edit_project(project_id)) or private.can_manage_project(project_id));

create function private.stop_running(p_user uuid) returns void
language sql security definer set search_path = '' as $$
  update public.time_entries
  set ended_at = greatest(now(), started_at),
    duration_seconds = least(2678400, greatest(0, floor(extract(epoch from now() - started_at))))::integer
  where user_id = p_user and ended_at is null and source = 'timer';
$$;

-- Starting a timer stops whichever one was running. Pressing start twice on a task changes nothing.
create function public.start_timer(p_task uuid, p_timezone text default 'UTC') returns public.time_entries
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(); t public.tasks; entry public.time_entries;
begin
  perform pg_advisory_xact_lock(hashtextextended('stackboard:timer:' || uid::text, 0));
  select * into t from public.tasks where id = p_task;
  perform private.require(t.id is not null and private.can_edit_project(t.project_id));
  if t.archived_at is not null then raise exception 'Restore the task before tracking time on it'; end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone) then
    raise exception 'Unknown time zone';
  end if;
  select * into entry from public.time_entries where user_id = uid and ended_at is null and source = 'timer';
  if entry.task_id = p_task then return entry; end if;
  perform private.stop_running(uid);
  insert into public.time_entries (task_id, project_id, user_id, work_date, started_at, source)
  values (t.id, t.project_id, uid, (now() at time zone p_timezone)::date, now(), 'timer')
  returning * into entry;
  return entry;
end $$;

-- A person can always stop their own timer, even after losing access to the project. Repeating it is harmless.
create function public.stop_timer(p_entry uuid) returns public.time_entries
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(); entry public.time_entries;
begin
  perform pg_advisory_xact_lock(hashtextextended('stackboard:timer:' || uid::text, 0));
  select * into entry from public.time_entries where id = p_entry and user_id = uid;
  perform private.require(entry.id is not null);
  if entry.ended_at is null and entry.source = 'timer' then
    perform private.stop_running(uid);
    select * into entry from public.time_entries where id = p_entry;
  end if;
  return entry;
end $$;

-- Definer, so that a timer on a project the person can no longer open is still visible and stoppable.
-- Task names are only included while they may still read them.
create function public.get_active_timer() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('server_now', now(), 'timer', (
    select jsonb_build_object('id', e.id, 'task_id', e.task_id, 'project_id', e.project_id, 'started_at', e.started_at,
      'task_number', case when v.ok then t.number end, 'task_title', case when v.ok then t.title end,
      'project_key', case when v.ok then p.key end)
    from public.time_entries e
    join public.tasks t on t.id = e.task_id
    join public.projects p on p.id = e.project_id
    cross join lateral (select private.can_view_project(e.project_id) as ok) v
    where e.user_id = auth.uid() and e.ended_at is null and e.source = 'timer'
  ));
$$;

create function public.get_task_time(p_task uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with mine as (select * from public.time_entries where task_id = p_task),
  people as (
    select m.user_id, pr.full_name, coalesce(sum(m.duration_seconds), 0)::bigint as seconds
    from mine m left join public.profiles pr on pr.id = m.user_id group by m.user_id, pr.full_name
  )
  select jsonb_build_object(
    'total_seconds', (select coalesce(sum(duration_seconds), 0) from mine),
    'people', coalesce((select jsonb_agg(row_to_json(people) order by people.seconds desc) from people), '[]'),
    'entries', coalesce((select jsonb_agg(row_to_json(x) order by x.work_date desc, x.created_at desc) from (
      select m.id, m.user_id, pr.full_name, m.work_date, m.duration_seconds, m.description, m.source, m.started_at, m.created_at
      from mine m left join public.profiles pr on pr.id = m.user_id
      order by m.work_date desc, m.created_at desc limit 100) x), '[]')
  );
$$;

create function public.get_my_time(p_workspace uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
begin
  if p_to < p_from or p_to - p_from > 62 then raise exception 'Choose a period of up to two months'; end if;
  return (select coalesce(jsonb_agg(row_to_json(x) order by x.work_date desc, x.created_at desc), '[]') from (
    select e.id, e.task_id, e.project_id, e.work_date, e.duration_seconds, e.description, e.source, e.started_at,
      e.created_at, t.number as task_number, t.title as task_title, p.key as project_key, p.name as project_name
    from public.time_entries e
    join public.tasks t on t.id = e.task_id
    join public.projects p on p.id = e.project_id
    where e.user_id = auth.uid() and p.workspace_id = p_workspace and e.work_date between p_from and p_to
    order by e.work_date desc, e.created_at desc limit 1000) x);
end $$;

-- Finished time only. The period filters tracked time; estimates and "all time" describe the tasks themselves.
create function public.get_project_time(p_project uuid, p_from date default null, p_to date default null) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with entries as (
    select * from public.time_entries where project_id = p_project and duration_seconds is not null
  ), period as (
    select * from entries where (p_from is null or work_date >= p_from) and (p_to is null or work_date <= p_to)
  ), per_task as (
    select task_id, sum(duration_seconds)::bigint as seconds from period group by task_id
  ), all_time as (
    select task_id, sum(duration_seconds)::bigint as seconds from entries group by task_id
  )
  select jsonb_build_object(
    'total_seconds', (select coalesce(sum(duration_seconds), 0) from period),
    'people', coalesce((select jsonb_agg(row_to_json(q) order by q.seconds desc) from (
      select e.user_id, pr.full_name, sum(e.duration_seconds)::bigint as seconds
      from period e left join public.profiles pr on pr.id = e.user_id group by e.user_id, pr.full_name) q), '[]'),
    'tasks', coalesce((select jsonb_agg(row_to_json(q) order by q.seconds desc, q.number) from (
      select t.id as task_id, t.number, t.title, t.estimate_hours, k.seconds, a.seconds as total_seconds
      from per_task k join all_time a using (task_id) join public.tasks t on t.id = k.task_id
      order by k.seconds desc, t.number limit 100) q), '[]'),
    -- Open and finished tasks that carry an estimate, and what has been spent on exactly those.
    'estimated_hours', (select coalesce(sum(estimate_hours), 0) from public.tasks
      where project_id = p_project and archived_at is null and estimate_hours is not null),
    'spent_on_estimated', (select coalesce(sum(a.seconds), 0) from all_time a join public.tasks t on t.id = a.task_id
      where t.archived_at is null and t.estimate_hours is not null)
  );
$$;

-- Timers do not keep running for someone who has left.
create function private.stop_timers_on_departure() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'profiles' then
    perform private.stop_running(old.id);
  elsif exists (
    select 1 from public.time_entries e
    where e.user_id = old.user_id and e.ended_at is null and not private.user_can_view_project(e.project_id, old.user_id)
  ) then
    perform private.stop_running(old.user_id);
  end if;
  return old;
end $$;
create trigger stop_timers_of_deleted_account before delete on public.profiles
  for each row execute function private.stop_timers_on_departure();
create trigger stop_timers_of_removed_member after delete on public.workspace_members
  for each row execute function private.stop_timers_on_departure();
create trigger stop_timers_of_removed_project_member after delete on public.project_members
  for each row execute function private.stop_timers_on_departure();

revoke execute on function private.check_time_entry(), private.stop_running(uuid), private.stop_timers_on_departure()
  from public, anon, authenticated;
revoke execute on function public.start_timer(uuid, text), public.stop_timer(uuid), public.get_active_timer(),
  public.get_task_time(uuid), public.get_my_time(uuid, date, date), public.get_project_time(uuid, date, date)
  from public, anon;
grant execute on function public.start_timer(uuid, text), public.stop_timer(uuid), public.get_active_timer(),
  public.get_task_time(uuid), public.get_my_time(uuid, date, date), public.get_project_time(uuid, date, date)
  to authenticated, service_role;
