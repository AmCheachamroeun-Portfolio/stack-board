-- Personal task reminders, delivered into the existing notification inbox.
-- Additive: three preferences with defaults and one new table.
--
-- Delivery: pg_cron runs public.run_task_reminders() every five minutes where the extension exists. The app
-- also asks for the signed-in person's own due reminders while it is open, so reminders still arrive without it.

alter table public.notification_preferences
  add column task_reminders boolean not null default true,
  add column reminder_lead_days smallint not null default 1
    constraint reminder_lead_days_range check (reminder_lead_days between 0 and 30),
  add column reminder_time time not null default '09:00';

create table public.task_reminders (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null,
  project_id uuid not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('at', 'before_due')),
  -- When to send. Empty while a "before the due date" reminder is on a task that has no due date.
  remind_at timestamptz,
  days_before smallint check (days_before between 0 and 30),
  at_time time,
  timezone text not null default 'UTC' check (char_length(timezone) <= 64),
  note text not null default '' check (char_length(note) <= 200),
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((kind = 'at' and days_before is null and at_time is null and remind_at is not null)
    or (kind = 'before_due' and days_before is not null and at_time is not null)),
  foreign key (task_id, project_id) references public.tasks (id, project_id) on update cascade on delete cascade
);
-- The same reminder cannot be set twice.
create unique index task_reminders_at_once on public.task_reminders (user_id, task_id, remind_at) where kind = 'at';
create unique index task_reminders_before_once on public.task_reminders (user_id, task_id, days_before, at_time)
  where kind = 'before_due';
create index task_reminders_due_idx on public.task_reminders (remind_at) where delivered_at is null;
create index task_reminders_user_due_idx on public.task_reminders (user_id, remind_at) where delivered_at is null;
create index task_reminders_task_idx on public.task_reminders (task_id);
create index task_reminders_project_idx on public.task_reminders (project_id);

alter table public.task_reminders enable row level security;
revoke all on public.task_reminders from anon, authenticated;
grant select, delete on public.task_reminders to authenticated;
grant all on public.task_reminders to service_role;
-- Reminders are private: nobody sees another person's, whatever their role.
create policy task_reminders_select on public.task_reminders for select to authenticated
  using (user_id = (select auth.uid()) and project_id in (select private.viewable_project_ids()));
create policy task_reminders_delete on public.task_reminders for delete to authenticated
  using (user_id = (select auth.uid()));

-- The instant a "before the due date" reminder means, in the time zone it was set in.
create function private.reminder_moment(p_due date, p_days integer, p_time time, p_zone text) returns timestamptz
language sql stable set search_path = '' as $$
  select ((p_due - p_days) + p_time) at time zone p_zone;
$$;

create function public.set_task_reminder(p_task uuid, p_kind text, p_at timestamptz default null,
  p_days_before integer default null, p_time time default null, p_timezone text default 'UTC',
  p_note text default '', p_id uuid default null)
returns public.task_reminders language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(); t public.tasks; moment timestamptz; result public.task_reminders;
begin
  -- Read the deadline and project under the same lock used by task moves and date changes.
  select * into t from public.tasks where id = p_task for share;
  -- Setting a reminder changes nothing about the task, so viewers may do it too.
  perform private.require(t.id is not null and private.can_view_project(t.project_id));
  if t.archived_at is not null then raise exception 'Restore the task before setting a reminder on it'; end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone) then
    raise exception 'Unknown time zone';
  end if;
  if p_kind = 'at' then
    if p_at is null then raise exception 'Choose a date and time'; end if;
    moment := date_trunc('minute', p_at);
    if moment <= now() then raise exception 'That time has already passed'; end if;
    if moment > now() + interval '2 years' then raise exception 'Choose a time within two years'; end if;
  elsif p_kind = 'before_due' then
    if p_days_before is null or p_time is null or p_days_before not between 0 and 30 then
      raise exception 'Choose how long before the due date, and a time';
    end if;
    if t.due_date is null then raise exception 'Give the task a due date first'; end if;
    moment := private.reminder_moment(t.due_date, p_days_before, p_time, p_timezone);
    if moment <= now() then raise exception 'That time has already passed'; end if;
  else
    raise exception 'Unknown kind of reminder';
  end if;
  -- Two quick presses must not both get past the limit.
  perform pg_advisory_xact_lock(hashtextextended('stackboard:reminder:' || uid::text, 0));
  if p_id is null then
    if (select count(*) from public.task_reminders where task_id = t.id and user_id = uid) >= 10 then
      raise exception 'Up to 10 reminders per task';
    end if;
    insert into public.task_reminders (task_id, project_id, user_id, kind, remind_at, days_before, at_time, timezone, note)
      values (t.id, t.project_id, uid, p_kind, moment,
        case when p_kind = 'before_due' then p_days_before end, case when p_kind = 'before_due' then p_time end,
        p_timezone, left(btrim(coalesce(p_note, '')), 200))
      returning * into result;
  else
    update public.task_reminders set kind = p_kind, remind_at = moment,
        days_before = case when p_kind = 'before_due' then p_days_before end,
        at_time = case when p_kind = 'before_due' then p_time end,
        timezone = p_timezone, note = left(btrim(coalesce(p_note, '')), 200), delivered_at = null, updated_at = now()
      where id = p_id and user_id = uid and task_id = t.id
      returning * into result;
    perform private.require(result.id is not null);
  end if;
  return result;
end $$;

-- A moved deadline moves the reminders that count from it. One that would already be past is not sent late.
create function private.follow_due_date() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.task_reminders r set
    remind_at = private.reminder_moment(new.due_date, r.days_before, r.at_time, r.timezone),
    delivered_at = case
      when private.reminder_moment(new.due_date, r.days_before, r.at_time, r.timezone) < now() - interval '1 hour'
      then now() end,
    updated_at = now()
  where r.task_id = new.id and r.kind = 'before_due';
  return null;
end $$;
create trigger follow_due_date after update of due_date on public.tasks
  for each row when (old.due_date is distinct from new.due_date) execute function private.follow_due_date();

-- Sends what is due. Rows are claimed with a lock, and the notification carries a key made from the reminder
-- and its moment, so two callers at once cannot send anything twice.
create function private.deliver_reminders(p_user uuid, p_limit integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare r public.task_reminders; t public.tasks; ws uuid; wanted boolean; sent integer := 0;
begin
  for r in
    select * from public.task_reminders
    where delivered_at is null and remind_at <= now() and (p_user is null or user_id = p_user)
    order by remind_at limit p_limit for update skip locked
  loop
    update public.task_reminders set delivered_at = now() where id = r.id;
    select * into t from public.tasks where id = r.task_id;
    if t.archived_at is not null or (r.kind = 'before_due' and t.completed_at is not null) then continue; end if;
    if not private.user_can_view_project(r.project_id, r.user_id) then continue; end if;
    select task_reminders into wanted from public.notification_preferences where user_id = r.user_id;
    if wanted is false then continue; end if;
    select workspace_id into ws from public.projects where id = r.project_id;
    insert into public.notifications (user_id, workspace_id, project_id, task_id, type, data, dedupe_key)
      values (r.user_id, ws, r.project_id, r.task_id, 'task_reminder',
        private.task_details(t) || jsonb_strip_nulls(jsonb_build_object('note', nullif(r.note, ''), 'due_date', t.due_date)),
        'reminder:' || r.id || ':' || floor(extract(epoch from r.remind_at))::bigint)
      on conflict (user_id, dedupe_key) do nothing;
    if found then sent := sent + 1; end if;
  end loop;
  return sent;
end $$;

create function public.run_task_reminders() returns integer
language sql security definer set search_path = '' as $$
  select private.deliver_reminders(null, 500);
$$;

create function public.deliver_my_reminders() returns integer
language plpgsql security definer set search_path = '' as $$
begin
  return private.deliver_reminders(private.require_user(), 20);
end $$;

create function public.get_my_reminders(p_workspace uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(x.item order by x.remind_at nulls last, x.id), '[]') from (
    select jsonb_build_object('id', r.id, 'task_id', r.task_id, 'project_id', r.project_id, 'kind', r.kind,
      'remind_at', r.remind_at, 'days_before', r.days_before, 'note', r.note, 'title', t.title, 'number', t.number,
      'project_key', p.key) as item, r.remind_at, r.id
    from public.task_reminders r
    join public.tasks t on t.id = r.task_id
    join public.projects p on p.id = r.project_id
    where r.user_id = (select auth.uid()) and r.delivered_at is null and p.workspace_id = p_workspace
      and t.archived_at is null
    order by r.remind_at nulls last limit 100
  ) x;
$$;

revoke execute on function private.reminder_moment(date, integer, time, text), private.follow_due_date(),
  private.deliver_reminders(uuid, integer) from public, anon, authenticated;
revoke execute on function public.set_task_reminder(uuid, text, timestamptz, integer, time, text, text, uuid),
  public.deliver_my_reminders(), public.get_my_reminders(uuid) from public, anon;
grant execute on function public.set_task_reminder(uuid, text, timestamptz, integer, time, text, text, uuid),
  public.deliver_my_reminders(), public.get_my_reminders(uuid) to authenticated, service_role;
revoke execute on function public.run_task_reminders() from public, anon, authenticated;
grant execute on function public.run_task_reminders() to service_role;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('stackboard-reminders', '*/5 * * * *', 'select public.run_task_reminders()');
  end if;
end $$;
