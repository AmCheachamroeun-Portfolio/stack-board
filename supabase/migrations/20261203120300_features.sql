-- Saved views, project templates, CSV import and repeating tasks. Additive: no existing data is changed.

-- Saved views: a person's own filter, sort and grouping presets for a project. ------------------------------
create table public.saved_views (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  settings jsonb not null check (jsonb_typeof(settings) = 'object' and pg_column_size(settings) <= 4000),
  created_at timestamptz not null default now(),
  unique (user_id, project_id, name)
);
create index saved_views_project_idx on public.saved_views (project_id);
alter table public.saved_views enable row level security;
-- Supabase grants new tables to the API roles by default; grant back only what is needed.
revoke all on public.saved_views from anon, authenticated;
grant select, delete on public.saved_views to authenticated;
grant insert (project_id, name, settings) on public.saved_views to authenticated;
grant all on public.saved_views to service_role;
create policy saved_views_select on public.saved_views for select to authenticated
  using (user_id = (select auth.uid()) and project_id in (select private.viewable_project_ids()));
create policy saved_views_insert on public.saved_views for insert to authenticated
  with check (user_id = auth.uid() and private.can_view_project(project_id));
create policy saved_views_delete on public.saved_views for delete to authenticated
  using (user_id = (select auth.uid()));

-- Repeating tasks. ------------------------------------------------------------------------------------------
-- The rule lives on the open occurrence. Completing it creates the next one and the rule moves along.
create table public.task_recurrences (
  task_id uuid primary key,
  project_id uuid not null,
  frequency text not null check (frequency in ('daily', 'weekly', 'monthly')),
  -- Decides what "today" means for the person who set the rule.
  timezone text not null default 'UTC' check (char_length(timezone) <= 64),
  -- The date the series counts from. Set by a trigger; clients cannot write it.
  anchor_date date not null,
  next_task_id uuid references public.tasks (id) on delete set null,
  generated_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (task_id, project_id) references public.tasks (id, project_id) on delete cascade
);
create index task_recurrences_project_idx on public.task_recurrences (project_id);
create index task_recurrences_next_idx on public.task_recurrences (next_task_id);
alter table public.task_recurrences enable row level security;
revoke all on public.task_recurrences from anon, authenticated;
grant select, delete on public.task_recurrences to authenticated;
grant insert (task_id, project_id, frequency, timezone) on public.task_recurrences to authenticated;
grant update (frequency, timezone) on public.task_recurrences to authenticated;
grant all on public.task_recurrences to service_role;
create policy task_recurrences_select on public.task_recurrences for select to authenticated
  using (project_id in (select private.viewable_project_ids()));
create policy task_recurrences_insert on public.task_recurrences for insert to authenticated
  with check (private.can_edit_project(project_id));
create policy task_recurrences_update on public.task_recurrences for update to authenticated
  using (private.can_edit_project(project_id)) with check (private.can_edit_project(project_id));
create policy task_recurrences_delete on public.task_recurrences for delete to authenticated
  using (private.can_edit_project(project_id));

create function private.prepare_recurrence() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.timezone) then
    raise exception 'Unknown time zone';
  end if;
  -- Counting from a fixed date keeps "the 31st" from drifting to the 28th after one February.
  if new.anchor_date is null then
    new.anchor_date := coalesce((select due_date from public.tasks where id = new.task_id),
      (now() at time zone new.timezone)::date);
  end if;
  return new;
end $$;
create trigger prepare_recurrence before insert or update on public.task_recurrences
  for each row execute function private.prepare_recurrence();

-- The first date of the series strictly after p_after.
create function private.next_occurrence(p_frequency text, p_anchor date, p_after date) returns date
language plpgsql immutable set search_path = '' as $$
declare k integer; d date;
begin
  if p_frequency = 'daily' then return greatest(p_after, p_anchor) + 1; end if;
  if p_frequency = 'weekly' then
    return p_anchor + 7 * greatest(1, floor((p_after - p_anchor) / 7.0)::integer + 1);
  end if;
  k := greatest(1, (extract(year from p_after)::integer - extract(year from p_anchor)::integer) * 12
    + extract(month from p_after)::integer - extract(month from p_anchor)::integer);
  loop
    d := (p_anchor + make_interval(months => k))::date;
    exit when d > p_after;
    k := k + 1;
  end loop;
  return d;
end $$;

create function private.spawn_next_occurrence() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r public.task_recurrences; col uuid; n integer; today date; due date; created uuid;
begin
  -- The row lock and next_task_id make this happen once, however often the task is reopened and finished.
  select * into r from public.task_recurrences where task_id = new.id for update;
  if not found or r.generated_at is not null or new.archived_at is not null then return null; end if;
  select id into col from public.board_columns where project_id = new.project_id and category <> 'completed'
    order by (category <> 'unstarted'), position limit 1;
  if col is null then return null; end if;
  today := (now() at time zone r.timezone)::date;
  due := private.next_occurrence(r.frequency, r.anchor_date, greatest(coalesce(new.due_date, today), today));
  update public.projects set task_counter = task_counter + 1 where id = new.project_id returning task_counter into n;
  insert into public.tasks (project_id, number, title, description, description_text, column_id, position, priority,
    type, estimate_hours, story_points, reporter_id, created_by, due_date, start_date, parent_task_id)
  values (new.project_id, n, new.title, new.description, new.description_text, col,
    (select coalesce(max(position), 0) + 1024 from public.tasks where column_id = col),
    new.priority, new.type, new.estimate_hours, new.story_points, new.reporter_id, coalesce(auth.uid(), new.created_by),
    due, due - (new.due_date - new.start_date), new.parent_task_id)
  returning id into created;
  insert into public.task_assignees (task_id, project_id, user_id)
    select created, project_id, user_id from public.task_assignees where task_id = new.id on conflict do nothing;
  insert into public.task_labels (task_id, project_id, label_id)
    select created, project_id, label_id from public.task_labels where task_id = new.id;
  insert into public.checklist_items (task_id, project_id, content, position)
    select created, project_id, content, position from public.checklist_items where task_id = new.id;
  insert into public.task_recurrences (task_id, project_id, frequency, timezone, anchor_date)
    values (created, new.project_id, r.frequency, r.timezone, r.anchor_date);
  update public.task_recurrences set next_task_id = created, generated_at = now() where task_id = new.id;
  return null;
end $$;
-- Moving an occurrence to another date moves the rest of the series with it.
create function private.reanchor_recurrence() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.task_recurrences set anchor_date = new.due_date where task_id = new.id and generated_at is null;
  return null;
end $$;
create trigger reanchor_recurrence after update of due_date on public.tasks
  for each row when (new.due_date is not null and old.due_date is distinct from new.due_date)
  execute function private.reanchor_recurrence();

-- Fires on any update because completed_at is set by another trigger, not by the statement itself.
create trigger spawn_next_occurrence after update on public.tasks
  for each row when (old.completed_at is null and new.completed_at is not null)
  execute function private.spawn_next_occurrence();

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

create or replace function public.get_task_cards(p_project uuid, p_ids uuid[], p_column uuid default null)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with asked as (select unnest(p_ids[1:200]) as id),
  wanted as (
    select id from asked
    union
    select d.blocked_task_id from public.task_dependencies d
    where d.project_id = p_project and d.blocking_task_id in (select id from asked)
    -- Completing a repeating task creates the next one, which the app has not heard of yet.
    union
    select r.next_task_id from public.task_recurrences r
    where r.project_id = p_project and r.next_task_id is not null and r.task_id in (select id from asked)
  )
  select jsonb_build_object(
    'requested', coalesce((select jsonb_agg(id) from wanted), '[]'),
    'cards', coalesce((select jsonb_agg(private.task_card(t)) from public.tasks t
      where t.project_id = p_project and t.archived_at is null and t.id in (select id from wanted)), '[]'),
    'positions', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'position', t.position)) from public.tasks t
      where p_column is not null and t.project_id = p_project and t.column_id = p_column and t.archived_at is null), '[]')
  );
$$;

-- Project templates. ---------------------------------------------------------------------------------------
create function public.create_project_from_template(p_template text, p_workspace uuid, p_name text, p_key text,
  p_description text default '', p_icon text default 'layers', p_color text default 'viridian',
  p_visibility public.project_visibility default null, p_start_date date default null, p_due_date date default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare pid uuid; spec jsonb;
begin
  spec := case p_template
    when 'software' then '{"sprints":true,
      "columns":[["Backlog","slate","backlog",null],["To Do","sky","unstarted",null],["In Progress","amber","started",4],["In Review","violet","started",null],["Done","viridian","completed",null]],
      "labels":[["Feature","viridian"],["Bug","red"],["Chore","slate"],["Docs","sky"]]}'
    when 'bugs' then '{"sprints":false,
      "columns":[["Reported","slate","backlog",null],["Triaged","sky","unstarted",null],["Fixing","amber","started",null],["Verifying","violet","started",null],["Closed","viridian","completed",null]],
      "labels":[["Critical","red"],["Regression","orange"],["Interface","violet"],["Backend","sky"]]}'
    when 'personal' then '{"sprints":false,
      "columns":[["Someday","slate","backlog",null],["This week","sky","unstarted",null],["Doing","amber","started",2],["Done","viridian","completed",null]],
      "labels":[["Home","amber"],["Work","sky"],["Errand","slate"]]}'
    when 'team' then '{"sprints":false,
      "columns":[["To Do","sky","unstarted",null],["In Progress","amber","started",null],["Waiting","violet","started",null],["Done","viridian","completed",null]],
      "labels":[["Planning","violet"],["Follow-up","amber"]]}'
  end;
  if spec is null then raise exception 'Unknown template'; end if;
  -- create_project performs the permission checks.
  pid := public.create_project(p_workspace, p_name, p_key, p_description, p_icon, p_color, p_visibility,
    p_start_date, p_due_date, (spec ->> 'sprints')::boolean);
  delete from public.board_columns where project_id = pid;
  insert into public.board_columns (project_id, name, color, category, wip_limit, position)
    select pid, c ->> 0, c ->> 1, (c ->> 2)::public.column_category, (c ->> 3)::integer, n * 1024
    from jsonb_array_elements(spec -> 'columns') with ordinality x(c, n);
  insert into public.labels (project_id, name, color)
    select pid, l ->> 0, l ->> 1 from jsonb_array_elements(spec -> 'labels') l;
  return pid;
end $$;

-- CSV import: all rows or none, each through the same checks as a task created by hand. ---------------------
create function public.import_tasks(p_project uuid, p_rows jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare item jsonb; t public.tasks; total integer := 0;
begin
  perform private.require(private.can_edit_project(p_project));
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) not between 1 and 200 then
    raise exception 'Import between 1 and 200 tasks at a time';
  end if;
  for item in select value from jsonb_array_elements(p_rows) loop
    t := public.create_task(p_project, item ->> 'title', (item ->> 'column_id')::uuid,
      coalesce(item ->> 'priority', 'none')::public.task_priority, coalesce(item ->> 'type', 'task')::public.task_type,
      (item ->> 'due_date')::date);
    update public.tasks set start_date = (item ->> 'start_date')::date, story_points = (item ->> 'story_points')::integer,
      estimate_hours = (item ->> 'estimate_hours')::numeric
      where id = t.id and (item ->> 'start_date' is not null or item ->> 'story_points' is not null
        or item ->> 'estimate_hours' is not null);
    -- The composite foreign key refuses labels that belong to another project.
    insert into public.task_labels (task_id, project_id, label_id)
      select t.id, p_project, value::uuid from jsonb_array_elements_text(coalesce(item -> 'label_ids', '[]'))
      on conflict do nothing;
    total := total + 1;
  end loop;
  return total;
end $$;

revoke execute on function public.create_project_from_template(text, uuid, text, text, text, text, text, public.project_visibility, date, date),
  public.import_tasks(uuid, jsonb) from public, anon;
grant execute on function public.create_project_from_template(text, uuid, text, text, text, text, text, public.project_visibility, date, date),
  public.import_tasks(uuid, jsonb) to authenticated, service_role;
revoke execute on function private.prepare_recurrence(), private.next_occurrence(text, date, date),
  private.spawn_next_occurrence(), private.reanchor_recurrence() from public, anon, authenticated;
