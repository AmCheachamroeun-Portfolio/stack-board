-- Task templates: reusable starting points for new tasks. Additive: no existing data is changed.
-- A template holds only the shape of a task. Comments, history, tracked time, attachments, links,
-- assignees and dates are never part of it.

-- Lists are typed columns with the same limits the real tables enforce, so a stored template can always be used.
create function private.text_list_ok(list text[], max_items integer, max_length integer) returns boolean
language sql immutable set search_path = '' as $$
  select list is not null and coalesce(array_ndims(list), 1) = 1 and cardinality(list) <= max_items
    and not exists (
      select 1 from unnest(list) item where item is null or char_length(btrim(item)) not between 1 and max_length);
$$;
revoke execute on function private.text_list_ok(text[], integer, integer) from public, anon;
grant execute on function private.text_list_ok(text[], integer, integer) to authenticated, service_role;

create table public.task_templates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  -- Empty means the template is offered in every project of the workspace.
  project_id uuid references public.projects (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  description jsonb check (private.doc_is_safe(description)),
  description_text text not null default '' check (char_length(description_text) <= 50000),
  priority public.task_priority not null default 'none',
  type public.task_type not null default 'task',
  estimate_hours numeric(7, 2) check (estimate_hours >= 0),
  story_points integer check (story_points between 0 and 100),
  -- Labels are remembered by name and colour, because each project owns its own labels.
  label_names text[] not null default '{}' check (private.text_list_ok(label_names, 20, 32)),
  label_colors text[] not null default '{}' check (private.text_list_ok(label_colors, 20, 24)),
  checklist text[] not null default '{}' check (private.text_list_ok(checklist, 50, 300)),
  subtasks text[] not null default '{}' check (private.text_list_ok(subtasks, 30, 200)),
  archived_at timestamptz,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint task_template_labels_paired check (cardinality(label_names) = cardinality(label_colors))
);
create index task_templates_scope_idx on public.task_templates (workspace_id, project_id);
create index task_templates_project_idx on public.task_templates (project_id) where project_id is not null;

create function private.prepare_task_template() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- A project template always belongs to that project's workspace, whatever the client sent.
  if new.project_id is not null then
    select p.workspace_id into new.workspace_id from public.projects p where p.id = new.project_id;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.workspace_id::text, 5));
  if (select count(*) from public.task_templates where workspace_id = new.workspace_id) >= 200 then
    raise exception 'A workspace can keep up to 200 task templates. Delete archived ones to make room.';
  end if;
  return new;
end $$;
create trigger prepare_task_template before insert on public.task_templates
  for each row execute function private.prepare_task_template();
create trigger touch_updated_at before update on public.task_templates
  for each row execute function private.touch_updated_at();

-- Project templates belong to the project's editors; workspace templates to owners and admins.
create function private.can_write_template(ws uuid, pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when pid is not null then private.can_edit_project(pid)
    else private.is_admin(ws)
      and exists (select 1 from public.workspaces w where w.id = ws and w.archived_at is null)
  end;
$$;
revoke execute on function private.can_write_template(uuid, uuid) from public, anon;
grant execute on function private.can_write_template(uuid, uuid) to authenticated, service_role;

alter table public.task_templates enable row level security;
revoke all on public.task_templates from anon, authenticated;
grant select, delete on public.task_templates to authenticated;
grant insert (workspace_id, project_id, name, title, description, description_text, priority, type,
  estimate_hours, story_points, label_names, label_colors, checklist, subtasks)
  on public.task_templates to authenticated;
-- Where a template lives is fixed when it is made.
grant update (name, title, description, description_text, priority, type, estimate_hours, story_points,
  label_names, label_colors, checklist, subtasks, archived_at)
  on public.task_templates to authenticated;
grant all on public.task_templates to service_role;
create policy task_templates_select on public.task_templates for select to authenticated
  using (
    (project_id is null and workspace_id in (select private.member_workspace_ids()))
    or project_id in (select private.viewable_project_ids())
  );
create policy task_templates_insert on public.task_templates for insert to authenticated
  with check (private.can_write_template(workspace_id, project_id));
create policy task_templates_update on public.task_templates for update to authenticated
  using (private.can_write_template(workspace_id, project_id))
  with check (private.can_write_template(workspace_id, project_id));
create policy task_templates_delete on public.task_templates for delete to authenticated
  using (private.can_write_template(workspace_id, project_id));

-- One call makes the whole task, so a template is applied completely or not at all.
create function public.create_task_from_template(p_template uuid, p_project uuid, p_title text default null,
  p_column uuid default null, p_priority public.task_priority default null, p_type public.task_type default null,
  p_due_date date default null, p_assignees uuid[] default '{}')
returns public.tasks language plpgsql security definer set search_path = '' as $$
declare tpl public.task_templates; t public.tasks; entry text;
begin
  perform private.require_user();
  perform private.require(private.can_edit_project(p_project));
  select * into tpl from public.task_templates where id = p_template;
  -- One answer for "missing" and "not offered here", so templates elsewhere cannot be probed.
  perform private.require(tpl.id is not null
    and tpl.workspace_id = (select p.workspace_id from public.projects p where p.id = p_project)
    and (tpl.project_id is null or tpl.project_id = p_project));
  if tpl.archived_at is not null then raise exception 'That template is archived'; end if;

  t := public.create_task(p_project, coalesce(nullif(btrim(p_title), ''), tpl.title), p_column,
    coalesce(p_priority, tpl.priority), coalesce(p_type, tpl.type), p_due_date, null, null, p_assignees);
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

create function public.save_task_as_template(p_task uuid, p_name text, p_workspace_wide boolean default false)
returns public.task_templates language plpgsql security definer set search_path = '' as $$
declare src public.tasks; ws uuid; names text[]; colors text[]; items text[]; children text[]; tpl public.task_templates;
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

  insert into public.task_templates (workspace_id, project_id, name, title, description, description_text, priority,
    type, estimate_hours, story_points, label_names, label_colors, checklist, subtasks)
  values (ws, case when p_workspace_wide then null else src.project_id end, btrim(p_name), src.title,
    src.description, src.description_text, src.priority, src.type, src.estimate_hours, src.story_points,
    names, colors, items, children)
  returning * into tpl;
  return tpl;
end $$;

revoke execute on function private.prepare_task_template() from public, anon, authenticated;
revoke execute on function public.create_task_from_template(uuid, uuid, text, uuid, public.task_priority,
  public.task_type, date, uuid[]), public.save_task_as_template(uuid, text, boolean) from public, anon;
grant execute on function public.create_task_from_template(uuid, uuid, text, uuid, public.task_priority,
  public.task_type, date, uuid[]), public.save_task_as_template(uuid, text, boolean) to authenticated, service_role;
