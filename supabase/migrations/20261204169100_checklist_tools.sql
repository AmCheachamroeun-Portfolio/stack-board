create table public.checklist_templates (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  items text[] not null check (cardinality(items) between 1 and 200),
  created_at timestamptz not null default now()
);

create unique index checklist_templates_project_name_idx on public.checklist_templates (project_id, lower(name));
alter table public.checklist_templates enable row level security;
revoke all on public.checklist_templates from public, anon, authenticated;
grant select, delete on public.checklist_templates to authenticated;
grant all on public.checklist_templates to service_role;
create policy checklist_templates_select on public.checklist_templates for select to authenticated
  using (private.can_view_project(project_id));
create policy checklist_templates_delete on public.checklist_templates for delete to authenticated
  using (private.can_edit_project(project_id));

create function public.add_checklist_item(p_task uuid, p_content text) returns void
language plpgsql security definer set search_path = '' as $$
declare project uuid;
begin
  select t.project_id into project from public.tasks t
  where t.id = p_task and t.archived_at is null and private.can_edit_project(t.project_id)
  for no key update;
  perform private.require(project is not null);
  if p_content is null or char_length(btrim(p_content)) not between 1 and 300 then
    raise exception 'Enter a checklist item of up to 300 characters.';
  end if;
  insert into public.checklist_items (task_id, project_id, content, position)
  select p_task, project, btrim(p_content),
    greatest(coalesce(max(i.position), 0), extract(epoch from clock_timestamp())) + 1
  from public.checklist_items i where i.task_id = p_task;
end $$;

create function public.save_checklist_template(p_task uuid, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  project uuid;
  contents text[];
  template uuid;
begin
  select t.project_id into project from public.tasks t
  where t.id = p_task and t.archived_at is null and private.can_edit_project(t.project_id)
  for no key update;
  perform private.require(project is not null);
  if p_name is null or char_length(btrim(p_name)) not between 1 and 80 then
    raise exception 'Enter a checklist template name.';
  end if;
  select array_agg(i.content order by i.position, i.id) into contents
  from (select id, content, position from public.checklist_items where task_id = p_task order by position, id limit 201) i;
  if coalesce(cardinality(contents), 0) not between 1 and 200 then
    raise exception 'A checklist template must contain 1 to 200 items.';
  end if;
  insert into public.checklist_templates (project_id, name, items)
  values (project, btrim(p_name), contents)
  on conflict (project_id, lower(name)) do nothing returning id into template;
  if template is null then raise exception 'A checklist template with this name already exists.'; end if;
  return template;
end $$;

create function public.append_task_checklist(p_task uuid, p_source uuid default null, p_template uuid default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  project uuid;
  contents text[];
  last_position double precision;
begin
  if (p_source is null) = (p_template is null) or p_source = p_task then
    raise exception 'Choose a checklist to copy.';
  end if;
  perform id from public.tasks where id in (p_task, p_source) order by id for no key update;
  select t.project_id into project from public.tasks t
  where t.id = p_task and t.archived_at is null and private.can_edit_project(t.project_id);
  perform private.require(project is not null);
  if p_source is not null then
    perform private.require(exists (
      select 1 from public.tasks src
      join public.projects sp on sp.id = src.project_id
      join public.projects dst on dst.id = project and dst.workspace_id = sp.workspace_id
      where src.id = p_source and src.archived_at is null and private.can_view_project(src.project_id)
    ));
    select array_agg(i.content order by i.position, i.id) into contents
    from (select id, content, position from public.checklist_items where task_id = p_source order by position, id limit 201) i;
  else
    select f.items into contents from public.checklist_templates f where f.id = p_template and f.project_id = project;
    perform private.require(contents is not null);
  end if;
  if coalesce(cardinality(contents), 0) not between 1 and 200 then
    raise exception 'Copy a checklist with 1 to 200 items.';
  end if;
  select greatest(coalesce(max(i.position), 0), extract(epoch from clock_timestamp()))
  into last_position from public.checklist_items i where i.task_id = p_task;
  insert into public.checklist_items (task_id, project_id, content, position)
  select p_task, project, item.content, last_position + item.position
  from unnest(contents) with ordinality item(content, position);
  return cardinality(contents);
end $$;

create function public.convert_checklist_item(p_task uuid, p_item uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  parent public.tasks;
  item public.checklist_items;
  child public.tasks;
begin
  select * into parent from public.tasks t
  where t.id = p_task and t.archived_at is null and private.can_edit_project(t.project_id)
  for no key update;
  perform private.require(parent.id is not null);
  select * into item from public.checklist_items i
  where i.id = p_item and i.task_id = p_task for no key update;
  if item.id is null then raise exception 'That checklist item could not be found.'; end if;
  child := public.create_task(
    p_project => parent.project_id, p_title => left(btrim(item.content), 200),
    p_sprint => parent.sprint_id, p_parent => parent.id
  );
  if char_length(btrim(item.content)) > 200 then
    update public.tasks set
      description = jsonb_build_object('type', 'doc', 'content', jsonb_build_array(
        jsonb_build_object('type', 'paragraph', 'content', jsonb_build_array(
          jsonb_build_object('type', 'text', 'text', item.content))))),
      description_text = item.content
    where id = child.id;
  end if;
  delete from public.checklist_items where id = item.id;
  return child.id;
end $$;

revoke execute on function public.add_checklist_item(uuid, text), public.save_checklist_template(uuid, text),
  public.append_task_checklist(uuid, uuid, uuid), public.convert_checklist_item(uuid, uuid) from public, anon;
grant execute on function public.add_checklist_item(uuid, text), public.save_checklist_template(uuid, text),
  public.append_task_checklist(uuid, uuid, uuid), public.convert_checklist_item(uuid, uuid) to authenticated;
