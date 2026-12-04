-- A workspace's own project templates. Additive: one new table and two functions.
-- A template is a snapshot of a project's shape. It holds no people, dates, comments, attachments, tracked
-- time, links or history. Creating a project from it makes everything anew, with new identifiers.

create table public.project_templates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  description text not null default '' check (char_length(description) <= 500),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object' and octet_length(snapshot::text) <= 1000000),
  -- How much is in it, so a list of templates never has to read the snapshots.
  summary jsonb not null default '{}',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index project_templates_name_idx on public.project_templates (workspace_id, lower(btrim(name)));
create trigger touch_updated_at before update on public.project_templates
  for each row execute function private.touch_updated_at();

create function private.can_change_project_template(ws uuid, author uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.role_in(ws) in ('owner', 'admin') or (private.role_in(ws) = 'member' and author = auth.uid()), false)
    and exists (select 1 from public.workspaces w where w.id = ws and w.archived_at is null);
$$;

-- A template can keep the surrounding text without carrying the identity of a mentioned person.
create function private.without_mentions(doc jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
begin
  if doc is null or jsonb_typeof(doc) <> 'object' then return doc; end if;
  if doc ->> 'type' = 'mention' then
    return jsonb_build_object('type', 'text', 'text', '@…');
  end if;
  if jsonb_typeof(doc -> 'content') = 'array' then
    return jsonb_set(doc, '{content}', (
      select coalesce(jsonb_agg(private.without_mentions(c.value) order by c.n), '[]')
      from jsonb_array_elements(doc -> 'content') with ordinality as c(value, n)));
  end if;
  return doc;
end $$;

-- Derive search text from the same sanitized document as the snapshot.
create function private.template_plain_text(doc jsonb) returns text
language plpgsql immutable set search_path = '' as $$
declare text_content text := '';
begin
  if doc ->> 'type' = 'text' then return coalesce(doc ->> 'text', ''); end if;
  if jsonb_typeof(doc -> 'content') = 'array' then
    select coalesce(string_agg(private.template_plain_text(c.value), '' order by c.n), '')
      into text_content from jsonb_array_elements(doc -> 'content') with ordinality as c(value, n);
  end if;
  if doc ->> 'type' in ('paragraph', 'heading', 'codeBlock', 'listItem', 'taskItem') then
    text_content := text_content || chr(10);
  end if;
  return text_content;
end $$;

create function public.save_project_as_template(p_project uuid, p_name text, p_description text default '',
  p_include_tasks boolean default false, p_include_descriptions boolean default false)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user(); src public.projects; shape jsonb; tasks jsonb := '[]'; made uuid;
begin
  select * into src from public.projects where id = p_project;
  -- A template is readable by the whole workspace, so only someone who runs the project may publish its shape.
  perform private.require(src.id is not null and private.can_manage_project(src.id));
  perform private.require_creator(src.workspace_id);
  perform pg_advisory_xact_lock(hashtextextended(src.workspace_id::text, 6));
  if (select count(*) from public.project_templates where workspace_id = src.workspace_id) >= 50 then
    raise exception 'A workspace can keep up to 50 project templates';
  end if;
  if exists (select 1 from public.project_templates
      where workspace_id = src.workspace_id and lower(btrim(name)) = lower(btrim(p_name))) then
    raise exception 'A project template with that name already exists';
  end if;

  if coalesce(p_include_tasks, false) then
    if (select count(*) from public.tasks
        where project_id = src.id and archived_at is null and completed_at is null) > 200 then
      raise exception 'A template keeps up to 200 open tasks. Save it without tasks, or finish or archive some first.';
    end if;
    with picked as (
      select t.*, (row_number() over (order by t.number) - 1)::integer as ref from public.tasks t
      where t.project_id = src.id and t.archived_at is null and t.completed_at is null
    )
    select coalesce(jsonb_agg(jsonb_build_object(
      'title', t.title,
      'description', case when p_include_descriptions then private.without_mentions(t.description) end,
      'priority', t.priority, 'type', t.type, 'estimate_hours', t.estimate_hours, 'story_points', t.story_points,
      'column', (select c.place from (select id, row_number() over (order by position, id) - 1 as place
          from public.board_columns where project_id = src.id) c where c.id = t.column_id),
      'parent', (select x.ref from picked x where x.id = t.parent_task_id),
      'milestone', (select m.name from public.milestones m where m.id = t.milestone_id and m.archived_at is null),
      'labels', coalesce((select jsonb_agg(l.name) from public.task_labels tl join public.labels l on l.id = tl.label_id
          where tl.task_id = t.id), '[]'),
      'fields', coalesce((select jsonb_object_agg(f.name, v.value) from public.task_field_values v
          join public.custom_fields f on f.id = v.field_id where v.task_id = t.id), '{}'),
      'checklist', coalesce((select jsonb_agg(i.content order by i.position) from public.checklist_items i
          where i.task_id = t.id), '[]')
    ) order by t.ref), '[]') into tasks from picked t;
  end if;

  shape := jsonb_build_object(
    'version', 1,
    'project', jsonb_build_object('description', case when p_include_descriptions then src.description else '' end,
      'icon', src.icon, 'color', src.color,
      'visibility', src.visibility, 'sprints', src.sprints_enabled),
    'columns', (select jsonb_agg(jsonb_build_object('name', name, 'color', color, 'category', category,
        'wip_limit', wip_limit) order by position, id) from public.board_columns where project_id = src.id),
    'labels', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'color', color) order by lower(name))
        from public.labels where project_id = src.id), '[]'),
    'fields', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'kind', kind, 'options', options,
        'show_on_card', show_on_card) order by position, id) from public.custom_fields where project_id = src.id), '[]'),
    'milestones', coalesce((select jsonb_agg(jsonb_build_object('name', name,
        'description', case when p_include_descriptions then description else '' end)
        order by target_date nulls last, created_at) from public.milestones
        where project_id = src.id and archived_at is null), '[]'),
    'task_templates', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'title', title,
        'description', case when p_include_descriptions then private.without_mentions(description) end,
        'priority', priority, 'type', type, 'estimate_hours', estimate_hours, 'story_points', story_points,
        'label_names', to_jsonb(label_names), 'label_colors', to_jsonb(label_colors),
        'checklist', to_jsonb(checklist), 'subtasks', to_jsonb(subtasks), 'milestone_name', milestone_name) order by created_at)
        from public.task_templates where project_id = src.id and archived_at is null), '[]'),
    'tasks', tasks);
  if octet_length(shape::text) > 1000000 then
    raise exception 'This project is too large for one template. Save it without task descriptions or without tasks.';
  end if;

  insert into public.project_templates (workspace_id, name, description, snapshot, summary, created_by)
  values (src.workspace_id, btrim(p_name), left(btrim(coalesce(p_description, '')), 500), shape,
    jsonb_build_object('columns', jsonb_array_length(shape -> 'columns'), 'labels', jsonb_array_length(shape -> 'labels'),
      'fields', jsonb_array_length(shape -> 'fields'), 'milestones', jsonb_array_length(shape -> 'milestones'),
      'task_templates', jsonb_array_length(shape -> 'task_templates'), 'tasks', jsonb_array_length(shape -> 'tasks')),
    uid)
  returning id into made;
  return made;
end $$;

create function public.create_project_from_custom_template(p_template uuid, p_name text, p_key text,
  p_description text default null, p_icon text default null, p_color text default null,
  p_visibility public.project_visibility default null, p_start_date date default null, p_due_date date default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user(); tpl public.project_templates; defaults jsonb; pid uuid;
  item record; made uuid; ids uuid[] := '{}'; column_ids uuid[] := '{}';
begin
  select * into tpl from public.project_templates where id = p_template;
  perform private.require(tpl.id is not null and private.is_member(tpl.workspace_id));
  defaults := tpl.snapshot -> 'project';
  pid := public.create_project(tpl.workspace_id, p_name, p_key,
    coalesce(p_description, defaults ->> 'description', ''), coalesce(p_icon, defaults ->> 'icon', 'layers'),
    coalesce(p_color, defaults ->> 'color', 'viridian'),
    coalesce(p_visibility, (defaults ->> 'visibility')::public.project_visibility),
    p_start_date, p_due_date, coalesce((defaults ->> 'sprints')::boolean, false));

  delete from public.board_columns where project_id = pid;
  for item in select value, n from jsonb_array_elements(tpl.snapshot -> 'columns') with ordinality as x(value, n) order by n loop
    insert into public.board_columns (project_id, name, color, category, position, wip_limit)
    values (pid, item.value ->> 'name', item.value ->> 'color', (item.value ->> 'category')::public.column_category,
      item.n * 1024, (item.value ->> 'wip_limit')::integer)
    returning id into made;
    column_ids := column_ids || made;
  end loop;

  insert into public.labels (project_id, name, color)
    select pid, x ->> 'name', x ->> 'color' from jsonb_array_elements(tpl.snapshot -> 'labels') x;
  insert into public.custom_fields (project_id, name, kind, options, show_on_card, position)
    select pid, x.value ->> 'name', x.value ->> 'kind', x.value -> 'options',
      coalesce((x.value ->> 'show_on_card')::boolean, false), x.n * 1024
    from jsonb_array_elements(tpl.snapshot -> 'fields') with ordinality as x(value, n);
  insert into public.milestones (project_id, name, description)
    select pid, x ->> 'name', coalesce(x ->> 'description', '')
    from jsonb_array_elements(tpl.snapshot -> 'milestones') x;
  insert into public.task_templates (workspace_id, project_id, name, title, description, description_text, priority,
    type, estimate_hours, story_points, label_names, label_colors, checklist, subtasks, milestone_name)
    select tpl.workspace_id, pid, x ->> 'name', x ->> 'title', nullif(x -> 'description', 'null'),
      left(btrim(private.template_plain_text(x -> 'description'), E' \n\r\t'), 50000),
      (x ->> 'priority')::public.task_priority,
      (x ->> 'type')::public.task_type, (x ->> 'estimate_hours')::numeric, (x ->> 'story_points')::integer,
      array(select jsonb_array_elements_text(x -> 'label_names')),
      array(select jsonb_array_elements_text(x -> 'label_colors')),
      array(select jsonb_array_elements_text(x -> 'checklist')),
      array(select jsonb_array_elements_text(x -> 'subtasks')), x ->> 'milestone_name'
    from jsonb_array_elements(tpl.snapshot -> 'task_templates') x;

  for item in select value, n from jsonb_array_elements(tpl.snapshot -> 'tasks') with ordinality as x(value, n) order by n loop
    insert into public.tasks (project_id, number, title, description, description_text, column_id, position, priority,
      type, estimate_hours, story_points, milestone_id, reporter_id, created_by)
    values (pid, item.n, item.value ->> 'title', nullif(item.value -> 'description', 'null'),
      left(btrim(private.template_plain_text(item.value -> 'description'), E' \n\r\t'), 50000),
      coalesce(column_ids[(item.value ->> 'column')::integer + 1], column_ids[1]), item.n * 1024,
      (item.value ->> 'priority')::public.task_priority, (item.value ->> 'type')::public.task_type,
      (item.value ->> 'estimate_hours')::numeric, (item.value ->> 'story_points')::integer,
      (select m.id from public.milestones m where m.project_id = pid and m.name = item.value ->> 'milestone' limit 1),
      uid, uid)
    returning id into made;
    ids := ids || made;
    insert into public.task_labels (task_id, project_id, label_id)
      select made, pid, l.id from public.labels l
      where l.project_id = pid and l.name in (select jsonb_array_elements_text(item.value -> 'labels'));
    insert into public.checklist_items (task_id, project_id, content, position)
      select made, pid, c.value, c.n * 1024
      from jsonb_array_elements_text(item.value -> 'checklist') with ordinality as c(value, n);
    insert into public.task_field_values (task_id, project_id, field_id, value)
      select made, pid, f.id, v.value from jsonb_each(item.value -> 'fields') v
      join public.custom_fields f on f.project_id = pid and f.name = v.key;
  end loop;
  -- Parents are joined up once every task exists.
  for item in select value, n from jsonb_array_elements(tpl.snapshot -> 'tasks') with ordinality as x(value, n)
    where jsonb_typeof(value -> 'parent') = 'number' loop
    update public.tasks set parent_task_id = ids[(item.value ->> 'parent')::integer + 1] where id = ids[item.n];
  end loop;
  update public.projects set task_counter = cardinality(ids) where id = pid;
  return pid;
end $$;

alter table public.project_templates enable row level security;
revoke all on public.project_templates from anon, authenticated;
grant select, delete on public.project_templates to authenticated;
grant update (name, description) on public.project_templates to authenticated;
grant all on public.project_templates to service_role;
create policy project_templates_select on public.project_templates for select to authenticated
  using (workspace_id in (select private.member_workspace_ids()));
create policy project_templates_update on public.project_templates for update to authenticated
  using (private.can_change_project_template(workspace_id, created_by))
  with check (private.can_change_project_template(workspace_id, created_by));
create policy project_templates_delete on public.project_templates for delete to authenticated
  using (private.can_change_project_template(workspace_id, created_by));

revoke execute on function private.without_mentions(jsonb), private.template_plain_text(jsonb)
  from public, anon, authenticated;
revoke execute on function private.can_change_project_template(uuid, uuid) from public, anon;
grant execute on function private.can_change_project_template(uuid, uuid) to authenticated, service_role;
revoke execute on function public.save_project_as_template(uuid, text, text, boolean, boolean),
  public.create_project_from_custom_template(uuid, text, text, text, text, text, public.project_visibility, date, date)
  from public, anon;
grant execute on function public.save_project_as_template(uuid, text, text, boolean, boolean),
  public.create_project_from_custom_template(uuid, text, text, text, text, text, public.project_visibility, date, date)
  to authenticated, service_role;
