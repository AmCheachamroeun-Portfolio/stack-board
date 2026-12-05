alter table public.task_recurrences
  drop constraint task_recurrences_frequency_check,
  add constraint task_recurrences_frequency_check check (frequency in ('daily', 'weekly', 'monthly', 'yearly')),
  add column interval_count integer not null default 1 check (interval_count between 1 and 52),
  add column weekdays integer[] not null default '{}' check (
    cardinality(weekdays) <= 7 and weekdays <@ array[1, 2, 3, 4, 5, 6, 7]
    and array_position(weekdays, null) is null and (frequency = 'weekly' or cardinality(weekdays) = 0)
  ),
  add column ends_on date,
  add column max_occurrences integer check (max_occurrences between 1 and 10000),
  add column occurrence_count integer not null default 1 check (occurrence_count > 0),
  add column paused boolean not null default false,
  add column skip_next boolean not null default false;

create function private.next_series_date(r public.task_recurrences, p_after date) returns date
language plpgsql immutable set search_path = '' as $$
declare
  stride integer := r.interval_count;
  anchor_monday date := r.anchor_date - (extract(isodow from r.anchor_date)::integer - 1);
  months_apart integer;
  cycle integer;
  base date := greatest(r.anchor_date, p_after);
  candidate date;
begin
  if r.frequency = 'daily' then
    return r.anchor_date + stride * ((base - r.anchor_date) / stride + 1);
  elsif r.frequency = 'weekly' then
    stride := stride * 7;
    select min(d.day + stride * greatest(0, floor((base - d.day)::numeric / stride)::integer + 1))
      into candidate
    from unnest(case when cardinality(r.weekdays) > 0 then r.weekdays
      else array[extract(isodow from r.anchor_date)::integer] end) as weekday(value)
    cross join lateral (select anchor_monday + weekday.value - 1 as day) d;
    return candidate;
  end if;
  if r.frequency = 'yearly' then stride := stride * 12; end if;
  months_apart := (extract(year from base)::integer - extract(year from r.anchor_date)::integer) * 12
    + extract(month from base)::integer - extract(month from r.anchor_date)::integer;
  cycle := greatest(1, months_apart / stride);
  candidate := (r.anchor_date + make_interval(months => cycle * stride))::date;
  if candidate <= base then
    candidate := (r.anchor_date + make_interval(months => (cycle + 1) * stride))::date;
  end if;
  return candidate;
end $$;

create function private.generate_task_occurrence(source public.tasks) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  r public.task_recurrences;
  col uuid;
  n integer;
  today date;
  due date;
  created uuid;
begin
  -- The calling task update or settings RPC holds the task row before the rule row.
  select * into r from public.task_recurrences where task_id = source.id for update;
  if not found or r.generated_at is not null or r.paused or source.archived_at is not null then return null; end if;
  if not exists (
    select 1 from public.projects p join public.workspaces w on w.id = p.workspace_id
    where p.id = source.project_id and p.archived_at is null and w.archived_at is null
  ) then return null; end if;
  today := (now() at time zone r.timezone)::date;
  due := private.next_series_date(r, greatest(coalesce(source.due_date, today), today));
  if r.skip_next then due := private.next_series_date(r, due); end if;
  if r.occurrence_count >= r.max_occurrences or due > r.ends_on then
    update public.task_recurrences set generated_at = now() where task_id = source.id;
    return null;
  end if;
  select id into col from public.board_columns where project_id = source.project_id and category <> 'completed'
    order by (category <> 'unstarted'), position, id limit 1;
  if col is null then return null; end if;
  update public.projects set task_counter = task_counter + 1 where id = source.project_id returning task_counter into n;
  insert into public.tasks (project_id, number, title, description, description_text, column_id, position, priority,
    type, estimate_hours, story_points, reporter_id, created_by, due_date, start_date, parent_task_id, milestone_id)
  values (source.project_id, n, source.title, source.description, source.description_text, col,
    (select coalesce(max(position), 0) + 1024 from public.tasks where column_id = col),
    source.priority, source.type, source.estimate_hours, source.story_points, source.reporter_id,
    coalesce(auth.uid(), source.created_by), due, due - (source.due_date - source.start_date), source.parent_task_id,
    (select m.id from public.milestones m
       where m.id = source.milestone_id and m.archived_at is null and m.completed_at is null))
  returning id into created;
  insert into public.task_assignees (task_id, project_id, user_id)
    select created, a.project_id, a.user_id from public.task_assignees a
    where a.task_id = source.id and private.user_can_view_project(source.project_id, a.user_id) on conflict do nothing;
  insert into public.task_labels (task_id, project_id, label_id)
    select created, project_id, label_id from public.task_labels where task_id = source.id;
  insert into public.task_field_values (task_id, project_id, field_id, value)
    select created, project_id, field_id, value from public.task_field_values where task_id = source.id;
  insert into public.checklist_items (task_id, project_id, content, position)
    select created, project_id, content, position from public.checklist_items where task_id = source.id;
  insert into public.task_recurrences (
    task_id, project_id, frequency, timezone, anchor_date, interval_count, weekdays, ends_on,
    max_occurrences, occurrence_count
  ) values (created, source.project_id, r.frequency, r.timezone, r.anchor_date, r.interval_count,
    r.weekdays, r.ends_on, r.max_occurrences, r.occurrence_count + 1);
  update public.task_recurrences set next_task_id = created, generated_at = now() where task_id = source.id;
  return created;
end $$;

create or replace function private.spawn_next_occurrence() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.generate_task_occurrence(new);
  return null;
end $$;

create function public.configure_task_recurrence(
  p_task uuid, p_frequency text, p_interval integer, p_weekdays integer[], p_ends_on date,
  p_max integer, p_paused boolean, p_skip_next boolean, p_timezone text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare source public.tasks; existing public.task_recurrences;
begin
  select * into source from public.tasks t where t.id = p_task and t.archived_at is null
    and private.can_edit_project(t.project_id) for no key update;
  perform private.require(source.id is not null);
  select * into existing from public.task_recurrences where task_id = p_task for update;
  if existing.generated_at is not null then raise exception 'This occurrence can no longer be edited.'; end if;
  if p_frequency is null then
    delete from public.task_recurrences where task_id = p_task;
    return null;
  end if;
  if p_frequency not in ('daily', 'weekly', 'monthly', 'yearly')
    or coalesce(p_interval, 0) not between 1 and 52 or (p_max is not null and p_max not between 1 and 10000)
    or coalesce(cardinality(p_weekdays), 0) > 7
    or not coalesce(p_weekdays, '{}') <@ array[1, 2, 3, 4, 5, 6, 7]
    or array_position(p_weekdays, null) is not null or (p_frequency <> 'weekly' and cardinality(p_weekdays) > 0)
    or p_paused is null or p_skip_next is null then
    raise exception 'Choose a valid recurrence schedule.';
  end if;
  insert into public.task_recurrences (
    task_id, project_id, frequency, timezone, interval_count, weekdays, ends_on, max_occurrences, paused, skip_next
  ) values (p_task, source.project_id, p_frequency, coalesce(existing.timezone, p_timezone), p_interval,
    coalesce(p_weekdays, '{}'), p_ends_on, p_max, p_paused, p_skip_next)
  on conflict (task_id) do update set frequency = excluded.frequency, interval_count = excluded.interval_count,
    weekdays = excluded.weekdays, ends_on = excluded.ends_on, max_occurrences = excluded.max_occurrences,
    paused = excluded.paused, skip_next = excluded.skip_next;
  if existing.paused and not p_paused and source.completed_at is not null then
    return private.generate_task_occurrence(source);
  end if;
  return null;
end $$;

create function public.preview_task_recurrence(p_task uuid) returns date[]
language plpgsql stable security invoker set search_path = '' as $$
declare
  r public.task_recurrences;
  base date;
  today date;
  result date[] := '{}';
begin
  select * into r from public.task_recurrences where task_id = p_task;
  if not found or r.generated_at is not null or r.paused then return result; end if;
  today := (now() at time zone r.timezone)::date;
  select greatest(t.due_date, today) into base from public.tasks t where t.id = p_task;
  if base is null then return result; end if;
  if r.skip_next then base := private.next_series_date(r, base); end if;
  for i in 1..5 loop
    base := private.next_series_date(r, base);
    exit when r.occurrence_count + i > r.max_occurrences or base > r.ends_on;
    result := array_append(result, base);
  end loop;
  return result;
end $$;

revoke execute on function private.next_series_date(public.task_recurrences, date),
  private.generate_task_occurrence(public.tasks) from public, anon, authenticated;
grant execute on function private.next_series_date(public.task_recurrences, date) to authenticated;
revoke execute on function public.configure_task_recurrence(uuid, text, integer, integer[], date, integer, boolean, boolean, text),
  public.preview_task_recurrence(uuid) from public, anon;
grant execute on function public.configure_task_recurrence(uuid, text, integer, integer[], date, integer, boolean, boolean, text),
  public.preview_task_recurrence(uuid) to authenticated;
