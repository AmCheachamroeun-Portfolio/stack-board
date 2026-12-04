-- Milestones in the remaining task flows: creating, bulk editing, importing, duplicating a project,
-- repeating tasks and task templates. No stored row is changed.
-- The composite foreign key from the milestones migration still guarantees that a task can only point at a
-- milestone of its own project, and check_task_milestone still refuses archived ones.

-- One readable message instead of a foreign key error.
create function private.require_project_milestone(p_milestone uuid, p_project uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_milestone is not null
     and not exists (select 1 from public.milestones m where m.id = p_milestone and m.project_id = p_project) then
    raise exception 'That milestone does not belong to this project';
  end if;
end $$;

-- The milestone of a given name that can still take new work.
create function private.open_milestone_named(p_project uuid, p_name text) returns uuid
language sql stable security definer set search_path = '' as $$
  select m.id from public.milestones m
  where m.project_id = p_project and lower(m.name) = lower(btrim(p_name))
    and m.archived_at is null and m.completed_at is null
  order by m.target_date nulls last, m.created_at, m.id
  limit 1;
$$;
revoke execute on function private.require_project_milestone(uuid, uuid), private.open_milestone_named(uuid, text)
  from public, anon, authenticated;

-- Creating a task. ------------------------------------------------------------------------------------------
-- Dropped first: adding a parameter with "create or replace" would leave two overloads behind.
drop function public.create_task(uuid, text, uuid, public.task_priority, public.task_type, date, uuid, uuid, uuid[]);
create function public.create_task(p_project uuid, p_title text, p_column uuid default null,
  p_priority public.task_priority default 'none', p_type public.task_type default 'task', p_due_date date default null,
  p_sprint uuid default null, p_parent uuid default null, p_assignees uuid[] default '{}',
  p_milestone uuid default null)
returns public.tasks language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(); col public.board_columns; n integer; t public.tasks; person uuid;
begin
  perform private.require(private.can_edit_project(p_project));
  perform private.require_project_milestone(p_milestone, p_project);
  -- The row lock taken here serialises numbering across concurrent callers.
  update public.projects set task_counter = task_counter + 1 where id = p_project returning task_counter into n;
  if p_column is null then
    select * into col from public.board_columns where project_id = p_project order by (category = 'completed'), position limit 1;
  else
    select * into col from public.board_columns where id = p_column and project_id = p_project;
  end if;
  if col.id is null then raise exception 'Column not found'; end if;
  insert into public.tasks (project_id, number, title, column_id, position, priority, type, due_date, sprint_id,
    parent_task_id, reporter_id, created_by, completed_at, milestone_id)
  values (p_project, n, btrim(p_title), col.id,
    (select coalesce(max(position), 0) + 1024 from public.tasks where column_id = col.id),
    p_priority, p_type, p_due_date, p_sprint, p_parent, uid, uid, case when col.category = 'completed' then now() end,
    p_milestone)
  returning * into t;
  foreach person in array coalesce(p_assignees, '{}') loop
    insert into public.task_assignees (task_id, project_id, user_id) values (t.id, p_project, person) on conflict do nothing;
  end loop;
  return t;
end $$;

-- Bulk editing. ---------------------------------------------------------------------------------------------
drop function public.bulk_update_tasks(uuid[], uuid, public.task_priority, boolean, uuid, boolean, uuid);
create function public.bulk_update_tasks(p_ids uuid[], p_column uuid default null, p_priority public.task_priority default null,
  p_archive boolean default null, p_assignee uuid default null, p_set_sprint boolean default false, p_sprint uuid default null,
  p_set_milestone boolean default false, p_milestone uuid default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare t public.tasks; total integer := 0;
begin
  if coalesce(cardinality(p_ids), 0) not between 1 and 200 then raise exception 'Select between 1 and 200 tasks'; end if;
  for t in select * from public.tasks where id = any (p_ids) order by position loop
    perform private.require(private.can_edit_project(t.project_id));
    if p_set_milestone then perform private.require_project_milestone(p_milestone, t.project_id); end if;
    if p_column is not null and p_column <> t.column_id then perform public.move_task(t.id, p_column); end if;
    update public.tasks set
      priority = coalesce(p_priority, priority),
      archived_at = case when p_archive is null then archived_at when p_archive then now() end,
      sprint_id = case when p_set_sprint then p_sprint else sprint_id end,
      milestone_id = case when p_set_milestone then p_milestone else milestone_id end
    where id = t.id and (p_priority is not null or p_archive is not null or p_set_sprint or p_set_milestone);
    if p_assignee is not null then
      insert into public.task_assignees (task_id, project_id, user_id) values (t.id, t.project_id, p_assignee) on conflict do nothing;
    end if;
    total := total + 1;
  end loop;
  if total <> cardinality(p_ids) then raise exception 'Some tasks could not be found'; end if;
  return total;
end $$;

-- Duplicating a project: milestones that are not archived come along under new ids, and the copied tasks
-- point at the copies. Target dates, owners and completion are not copied, as task dates are not.
create or replace function public.duplicate_project(p_project uuid, p_name text, p_key text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare src public.projects; pid uuid; old record; copy uuid; remap jsonb := '{}';
begin
  select * into src from public.projects where id = p_project;
  perform private.require(private.can_view_project(p_project));
  perform private.require_creator(src.workspace_id);
  pid := public.create_project(src.workspace_id, p_name, p_key, src.description, src.icon, src.color,
    src.visibility, null, null, src.sprints_enabled);
  delete from public.board_columns where project_id = pid;
  insert into public.board_columns (project_id, name, color, category, position, wip_limit)
    select pid, name, color, category, position, wip_limit from public.board_columns where project_id = p_project;
  insert into public.labels (project_id, name, color) select pid, name, color from public.labels where project_id = p_project;
  insert into public.project_members (project_id, workspace_id, user_id)
    select pid, workspace_id, user_id from public.project_members where project_id = p_project on conflict do nothing;
  for old in
    select id, name, description,
      row_number() over (order by target_date nulls last, created_at, id) as place
    from public.milestones where project_id = p_project and archived_at is null
    order by place
  loop
    -- Rows made in one transaction share a timestamp, so the original order is written into it.
    insert into public.milestones (project_id, name, description, created_at)
      values (pid, old.name, old.description, now() + old.place * interval '1 microsecond')
      returning id into copy;
    remap := remap || jsonb_build_object(old.id::text, copy);
  end loop;
  -- Open tasks are copied as a template; history, comments and assignments are not.
  insert into public.tasks (project_id, number, title, description, description_text, column_id, position, priority,
    type, estimate_hours, story_points, reporter_id, created_by, milestone_id)
  select pid, row_number() over (order by t.number), t.title, t.description, t.description_text, n.id, t.position,
    t.priority, t.type, t.estimate_hours, t.story_points, auth.uid(), auth.uid(), (remap ->> t.milestone_id::text)::uuid
  from public.tasks t
  join public.board_columns o on o.id = t.column_id
  join public.board_columns n on n.project_id = pid and n.position = o.position and n.name = o.name
  where t.project_id = p_project and t.archived_at is null and t.completed_at is null;
  update public.projects set task_counter = (select coalesce(max(number), 0) from public.tasks where project_id = pid)
    where id = pid;
  return pid;
end $$;

-- Repeating tasks: the next occurrence stays under the milestone only while that milestone is open.
-- A finished or archived milestone is a closed goal, so new work is not added to it behind anyone's back.
create or replace function private.spawn_next_occurrence() returns trigger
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
    type, estimate_hours, story_points, reporter_id, created_by, due_date, start_date, parent_task_id, milestone_id)
  values (new.project_id, n, new.title, new.description, new.description_text, col,
    (select coalesce(max(position), 0) + 1024 from public.tasks where column_id = col),
    new.priority, new.type, new.estimate_hours, new.story_points, new.reporter_id, coalesce(auth.uid(), new.created_by),
    due, due - (new.due_date - new.start_date), new.parent_task_id,
    (select m.id from public.milestones m
       where m.id = new.milestone_id and m.archived_at is null and m.completed_at is null))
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

-- Task templates remember a milestone by name, as they do labels, because each project owns its own. ---------
alter table public.task_templates add column milestone_name text
  constraint task_templates_milestone_name check (milestone_name is null or char_length(btrim(milestone_name)) between 1 and 80);
grant insert (milestone_name), update (milestone_name) on public.task_templates to authenticated;

drop function public.create_task_from_template(uuid, uuid, text, uuid, public.task_priority, public.task_type, date, uuid[]);
create function public.create_task_from_template(p_template uuid, p_project uuid, p_title text default null,
  p_column uuid default null, p_priority public.task_priority default null, p_type public.task_type default null,
  p_due_date date default null, p_assignees uuid[] default '{}',
  p_set_milestone boolean default false, p_milestone uuid default null)
returns public.tasks language plpgsql security definer set search_path = '' as $$
declare tpl public.task_templates; t public.tasks; entry text; goal uuid;
begin
  perform private.require_user();
  perform private.require(private.can_edit_project(p_project));
  select * into tpl from public.task_templates where id = p_template;
  -- One answer for "missing" and "not offered here", so templates elsewhere cannot be probed.
  perform private.require(tpl.id is not null
    and tpl.workspace_id = (select p.workspace_id from public.projects p where p.id = p_project)
    and (tpl.project_id is null or tpl.project_id = p_project));
  if tpl.archived_at is not null then raise exception 'That template is archived'; end if;
  -- What the person chose wins. Otherwise the template's milestone is used if this project has an open one
  -- of that name; a template never creates a milestone.
  goal := case when p_set_milestone then p_milestone
    when tpl.milestone_name is not null then private.open_milestone_named(p_project, tpl.milestone_name) end;

  t := public.create_task(p_project, coalesce(nullif(btrim(p_title), ''), tpl.title), p_column,
    coalesce(p_priority, tpl.priority), coalesce(p_type, tpl.type), p_due_date, null, null, p_assignees, goal);
  if tpl.description is not null or tpl.estimate_hours is not null or tpl.story_points is not null then
    update public.tasks set description = tpl.description, description_text = tpl.description_text,
      estimate_hours = tpl.estimate_hours, story_points = tpl.story_points
      where id = t.id;
  end if;
  -- A label of the same name is reused; otherwise the project gains it.
  insert into public.labels (project_id, name, color)
    select p_project, btrim(l.name), l.color from unnest(tpl.label_names, tpl.label_colors) as l(name, color)
    on conflict (project_id, lower(name)) do nothing;
  insert into public.task_labels (task_id, label_id, project_id)
    select t.id, l.id, p_project from public.labels l
    where l.project_id = p_project
      and lower(l.name) in (select lower(btrim(n)) from unnest(tpl.label_names) n)
    on conflict do nothing;
  insert into public.checklist_items (task_id, project_id, content, position)
    select t.id, p_project, btrim(c.content), c.n * 1024
    from unnest(tpl.checklist) with ordinality as c(content, n);
  for entry in select s.title from unnest(tpl.subtasks) with ordinality as s(title, n) order by s.n loop
    perform public.create_task(p_project, entry, null, 'none', 'task', null, null, t.id);
  end loop;
  select * into t from public.tasks where id = t.id;
  return t;
end $$;

create or replace function public.save_task_as_template(p_task uuid, p_name text, p_workspace_wide boolean default false)
returns public.task_templates language plpgsql security definer set search_path = '' as $$
declare src public.tasks; ws uuid; names text[]; colors text[]; items text[]; children text[]; goal text;
  tpl public.task_templates;
begin
  perform private.require_user();
  select * into src from public.tasks where id = p_task;
  perform private.require(src.id is not null and private.can_view_project(src.project_id));
  select p.workspace_id into ws from public.projects p where p.id = src.project_id;
  perform private.require(private.can_write_template(ws, case when p_workspace_wide then null else src.project_id end));

  select coalesce(array_agg(x.name order by lower(x.name)), '{}'), coalesce(array_agg(x.color order by lower(x.name)), '{}')
    into names, colors
    from (select l.name, l.color from public.task_labels tl join public.labels l on l.id = tl.label_id
      where tl.task_id = p_task order by lower(l.name) limit 20) x;
  select coalesce(array_agg(x.content order by x.position), '{}') into items
    from (select content, position from public.checklist_items where task_id = p_task order by position limit 50) x;
  select coalesce(array_agg(x.title order by x.number), '{}') into children
    from (select title, number from public.tasks where parent_task_id = p_task and archived_at is null
      order by number limit 30) x;
  select m.name into goal from public.milestones m where m.id = src.milestone_id and m.archived_at is null;

  insert into public.task_templates (workspace_id, project_id, name, title, description, description_text, priority,
    type, estimate_hours, story_points, label_names, label_colors, checklist, subtasks, milestone_name)
  values (ws, case when p_workspace_wide then null else src.project_id end, btrim(p_name), src.title,
    src.description, src.description_text, src.priority, src.type, src.estimate_hours, src.story_points,
    names, colors, items, children, goal)
  returning * into tpl;
  return tpl;
end $$;

-- CSV import. -----------------------------------------------------------------------------------------------
drop function public.import_tasks(uuid, jsonb);
create function public.import_tasks(p_project uuid, p_rows jsonb, p_with_milestones boolean default false)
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
      (item ->> 'due_date')::date, null, null, '{}',
      case when p_with_milestones then (item ->> 'milestone_id')::uuid end);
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

revoke execute on function
  public.create_task(uuid, text, uuid, public.task_priority, public.task_type, date, uuid, uuid, uuid[], uuid),
  public.bulk_update_tasks(uuid[], uuid, public.task_priority, boolean, uuid, boolean, uuid, boolean, uuid),
  public.create_task_from_template(uuid, uuid, text, uuid, public.task_priority, public.task_type, date, uuid[], boolean, uuid),
  public.import_tasks(uuid, jsonb, boolean)
  from public, anon;
grant execute on function
  public.create_task(uuid, text, uuid, public.task_priority, public.task_type, date, uuid, uuid, uuid[], uuid),
  public.bulk_update_tasks(uuid[], uuid, public.task_priority, boolean, uuid, boolean, uuid, boolean, uuid),
  public.create_task_from_template(uuid, uuid, text, uuid, public.task_priority, public.task_type, date, uuid[], boolean, uuid),
  public.import_tasks(uuid, jsonb, boolean)
  to authenticated, service_role;
