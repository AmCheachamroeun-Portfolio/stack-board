-- Custom task fields: each project defines its own, and tasks hold their values.
-- Additive: two new tables. Duplicating a task or project now carries field values with it.

create table public.custom_fields (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  kind text not null check (kind in ('text', 'number', 'date', 'single_select', 'multi_select', 'checkbox', 'url')),
  -- Choices for the two select kinds: [{"id","name","color"}]. Empty for every other kind.
  options jsonb not null default '[]' check (jsonb_typeof(options) = 'array'),
  show_on_card boolean not null default false,
  position double precision not null default extract(epoch from clock_timestamp()),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, project_id)
);
create unique index custom_fields_name_idx on public.custom_fields (project_id, lower(btrim(name)));

create table public.task_field_values (
  task_id uuid not null,
  project_id uuid not null,
  field_id uuid not null,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (task_id, field_id),
  foreign key (task_id, project_id) references public.tasks (id, project_id) on update cascade on delete cascade,
  foreign key (field_id, project_id) references public.custom_fields (id, project_id) on delete cascade
);
create index task_field_values_project_idx on public.task_field_values (project_id);
create index task_field_values_field_idx on public.task_field_values (field_id);

-- Definitions. --------------------------------------------------------------------------------------------------
create function private.prepare_custom_field() returns trigger
language plpgsql security definer set search_path = '' as $$
declare item jsonb; cleaned jsonb := '[]'; ids text[] := '{}'; names text[] := '{}'; oid text; label text;
begin
  new.name := btrim(new.name);
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtextextended(new.project_id::text, 3));
    if (select count(*) from public.custom_fields where project_id = new.project_id) >= 30 then
      raise exception 'A project can have up to 30 custom fields';
    end if;
  elsif new.kind <> old.kind or new.project_id <> old.project_id then
    raise exception 'The type of a field cannot be changed';
  end if;
  if new.kind not in ('single_select', 'multi_select') then
    new.options := '[]';
  else
    if jsonb_array_length(new.options) not between 1 and 50 then
      raise exception 'Give the field between 1 and 50 options';
    end if;
    for item in select value from jsonb_array_elements(new.options) loop
      oid := item ->> 'id';
      label := btrim(coalesce(item ->> 'name', ''));
      if oid is null or oid !~ '^[A-Za-z0-9-]{1,40}$' or oid in ('none', 'set') or oid = any (ids) then
        raise exception 'Field options need distinct identifiers';
      end if;
      if char_length(label) not between 1 and 40 then raise exception 'Name each option in 40 characters or fewer'; end if;
      if lower(label) = any (names) then raise exception 'Option names must be different'; end if;
      ids := ids || oid;
      names := names || lower(label);
      cleaned := cleaned || jsonb_build_array(jsonb_build_object(
        'id', oid, 'name', label, 'color', left(coalesce(item ->> 'color', 'slate'), 24)));
    end loop;
    new.options := cleaned;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger prepare_custom_field before insert or update on public.custom_fields
  for each row execute function private.prepare_custom_field();

-- Values that point at a removed option are cleared, so no task shows a choice that no longer exists.
create function private.prune_field_options() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ids text[];
begin
  select coalesce(array_agg(o ->> 'id'), '{}') into ids from jsonb_array_elements(new.options) o;
  if new.kind = 'single_select' then
    delete from public.task_field_values v where v.field_id = new.id and not (v.value #>> '{}') = any (ids);
  elsif new.kind = 'multi_select' then
    delete from public.task_field_values v where v.field_id = new.id
      and not exists (select 1 from jsonb_array_elements_text(v.value) x where x = any (ids));
    update public.task_field_values v
      set value = (select jsonb_agg(x) from jsonb_array_elements_text(v.value) x where x = any (ids))
      where v.field_id = new.id and exists (select 1 from jsonb_array_elements_text(v.value) x where not x = any (ids));
  end if;
  return null;
end $$;
create trigger prune_field_options after update of options on public.custom_fields
  for each row when (old.options is distinct from new.options) execute function private.prune_field_options();

-- Values. -------------------------------------------------------------------------------------------------------
-- The stored form of a value, or null when it amounts to "empty". Anything the field cannot hold is refused.
create function private.clean_field_value(f public.custom_fields, v jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare kind text := jsonb_typeof(v); s text; picked jsonb; ids text[]; d date;
begin
  if v is null or kind = 'null' then return null; end if;
  select coalesce(array_agg(o ->> 'id'), '{}') into ids from jsonb_array_elements(f.options) o;
  if f.kind = 'checkbox' then
    if kind <> 'boolean' then raise exception '{field} takes yes or no' using detail = f.name; end if;
    return v;
  elsif f.kind = 'number' then
    if kind <> 'number' then raise exception '{field} takes a number' using detail = f.name; end if;
    if abs((v #>> '{}')::numeric) > 1000000000000000 then
      raise exception '{field} takes a number' using detail = f.name;
    end if;
    return v;
  elsif f.kind = 'multi_select' then
    if kind <> 'array' then raise exception '{field} takes a list of options' using detail = f.name; end if;
    if exists (select 1 from jsonb_array_elements(v) x where jsonb_typeof(x) <> 'string') then
      raise exception 'That option is not part of {field}' using detail = f.name;
    end if;
    select jsonb_agg(x.value order by x.first) into picked from (
      select value, min(ordinality) as first from jsonb_array_elements_text(v) with ordinality group by value) x;
    if picked is null then return null; end if;
    if exists (select 1 from jsonb_array_elements_text(picked) x where not x = any (ids)) then
      raise exception 'That option is not part of {field}' using detail = f.name;
    end if;
    return picked;
  end if;
  if kind <> 'string' then raise exception '{field} takes text' using detail = f.name; end if;
  s := btrim(v #>> '{}');
  if s = '' then return null; end if;
  if f.kind = 'text' then
    if char_length(s) > 1000 then raise exception 'Keep {field} under 1,000 characters' using detail = f.name; end if;
  elsif f.kind = 'single_select' then
    if not s = any (ids) then raise exception 'That option is not part of {field}' using detail = f.name; end if;
  elsif f.kind = 'date' then
    if s !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception '{field} takes a date' using detail = f.name; end if;
    begin
      d := s::date;
    exception when others then
      raise exception '{field} takes a date' using detail = f.name;
    end;
    s := to_char(d, 'YYYY-MM-DD');
  elsif f.kind = 'url' then
    -- Only web addresses: anything else could run script when followed.
    if char_length(s) > 500 or s !~* '^https?://[^[:space:]<>"]+$' then
      raise exception '{field} takes a web address starting with http:// or https://' using detail = f.name;
    end if;
  end if;
  return to_jsonb(s);
end $$;

create function private.check_field_value() returns trigger
language plpgsql security definer set search_path = '' as $$
declare f public.custom_fields;
begin
  select * into f from public.custom_fields where id = new.field_id for share;
  new.value := private.clean_field_value(f, new.value);
  if new.value is null then raise exception 'An empty value is removed, not stored'; end if;
  new.updated_at := now();
  return new;
end $$;
-- Only on writing a value: moving a task changes project_id, and the move itself rewrites the values.
create trigger check_field_value before insert or update of value, field_id on public.task_field_values
  for each row execute function private.check_field_value();

alter table public.custom_fields enable row level security;
alter table public.task_field_values enable row level security;
revoke all on public.custom_fields, public.task_field_values from anon, authenticated;
grant select, delete on public.custom_fields to authenticated;
grant insert (project_id, name, kind, options, show_on_card, position) on public.custom_fields to authenticated;
grant update (name, options, show_on_card, position) on public.custom_fields to authenticated;
-- Values are written only through set_task_fields, which records the change.
grant select on public.task_field_values to authenticated;
grant all on public.custom_fields, public.task_field_values to service_role;
create policy custom_fields_select on public.custom_fields for select to authenticated
  using (project_id in (select private.viewable_project_ids()));
create policy custom_fields_insert on public.custom_fields for insert to authenticated
  with check (private.can_manage_project(project_id) and private.can_edit_project(project_id));
create policy custom_fields_update on public.custom_fields for update to authenticated
  using (private.can_manage_project(project_id) and private.can_edit_project(project_id))
  with check (private.can_manage_project(project_id) and private.can_edit_project(project_id));
create policy custom_fields_delete on public.custom_fields for delete to authenticated
  using (private.can_manage_project(project_id) and private.can_edit_project(project_id));
create policy task_field_values_select on public.task_field_values for select to authenticated
  using (project_id in (select private.viewable_project_ids()));

-- Writes several values of one task at once: all or none. A null value clears the field.
create function private.write_task_fields(t public.tasks, p_values jsonb) returns text[]
language plpgsql security definer set search_path = '' as $$
declare entry record; f public.custom_fields; cleaned jsonb; previous jsonb; changed text[] := '{}';
begin
  if p_values is null or jsonb_typeof(p_values) <> 'object' then
    raise exception 'Field values are not in the expected form';
  end if;
  if (select count(*) from jsonb_object_keys(p_values)) > 30 then
    raise exception 'Field values are not in the expected form';
  end if;
  for entry in select key, value from jsonb_each(p_values) loop
    select * into f from public.custom_fields where id = private.to_uuid(entry.key) and project_id = t.project_id for share;
    if not found then raise exception 'That field is not part of this project'; end if;
    cleaned := private.clean_field_value(f, entry.value);
    select value into previous from public.task_field_values where task_id = t.id and field_id = f.id;
    if cleaned is not distinct from previous then continue; end if;
    if cleaned is null then
      delete from public.task_field_values where task_id = t.id and field_id = f.id;
    else
      insert into public.task_field_values (task_id, project_id, field_id, value)
        values (t.id, t.project_id, f.id, cleaned)
        on conflict (task_id, field_id) do update set value = excluded.value;
    end if;
    changed := changed || f.name;
  end loop;
  if cardinality(changed) > 0 then
    perform private.log_activity(t.project_id, t.id, 'task.updated',
      private.task_details(t) || jsonb_build_object('fields', changed));
  end if;
  return changed;
end $$;

create function public.set_task_fields(p_task uuid, p_values jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.tasks;
begin
  perform private.require_user();
  select * into t from public.tasks where id = p_task for update;
  perform private.require(t.id is not null and private.can_edit_project(t.project_id));
  perform private.write_task_fields(t, p_values);
end $$;

create function public.reorder_custom_fields(p_project uuid, p_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require(private.can_manage_project(p_project) and private.can_edit_project(p_project));
  update public.custom_fields f set position = x.place * 1024
    from unnest(p_ids) with ordinality x(id, place)
    where f.id = x.id and f.project_id = p_project;
end $$;

create function public.get_project_fields(p_project uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'fields', coalesce((select jsonb_agg(to_jsonb(f) order by f.position, f.created_at, f.id)
      from public.custom_fields f where f.project_id = p_project), '[]'),
    'values', coalesce((select jsonb_object_agg(x.task_id, x.entries) from (
      select v.task_id, jsonb_object_agg(v.field_id, v.value) as entries
      from public.task_field_values v join public.tasks t on t.id = v.task_id
      where v.project_id = p_project and t.archived_at is null
      group by v.task_id) x), '{}')
  );
$$;

-- Copies carry their field values with them. -------------------------------------------------------------------
create function private.copy_field_values_to_next() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.task_field_values (task_id, project_id, field_id, value)
    select new.next_task_id, v.project_id, v.field_id, v.value
    from public.task_field_values v where v.task_id = new.task_id
    on conflict do nothing;
  return null;
end $$;
create trigger copy_field_values_to_next after update of next_task_id on public.task_recurrences
  for each row when (new.next_task_id is not null) execute function private.copy_field_values_to_next();

-- The existing duplication functions keep doing everything they did; these wrappers add the fields.
alter function public.duplicate_task(uuid) set schema private;
create function public.duplicate_task(p_task uuid)
returns public.tasks language plpgsql security definer set search_path = '' as $$
declare t public.tasks;
begin
  -- Checks the caller's permission before anything is read or written.
  t := private.duplicate_task(p_task);
  insert into public.task_field_values (task_id, project_id, field_id, value)
    select t.id, v.project_id, v.field_id, v.value from public.task_field_values v
    where v.task_id = p_task and v.project_id = t.project_id
    on conflict do nothing;
  return t;
end $$;

alter function public.duplicate_project(uuid, text, text) set schema private;
create function public.duplicate_project(p_project uuid, p_name text, p_key text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare pid uuid; old record; copy uuid; remap jsonb := '{}';
begin
  pid := private.duplicate_project(p_project, p_name, p_key);
  for old in select * from public.custom_fields where project_id = p_project order by position, id loop
    insert into public.custom_fields (project_id, name, kind, options, show_on_card, position)
      values (pid, old.name, old.kind, old.options, old.show_on_card, old.position)
      returning id into copy;
    remap := remap || jsonb_build_object(old.id::text, copy);
  end loop;
  -- The copy numbers its tasks in the order of the originals it takes: open and not archived.
  insert into public.task_field_values (task_id, project_id, field_id, value)
    select n.id, pid, (remap ->> v.field_id::text)::uuid, v.value
    from (select id, row_number() over (order by number) as place from public.tasks
          where project_id = p_project and archived_at is null and completed_at is null) o
    join public.tasks n on n.project_id = pid and n.number = o.place
    join public.task_field_values v on v.task_id = o.id;
  return pid;
end $$;

revoke execute on function private.duplicate_task(uuid), private.duplicate_project(uuid, text, text),
  private.prepare_custom_field(), private.prune_field_options(), private.clean_field_value(public.custom_fields, jsonb),
  private.check_field_value(), private.write_task_fields(public.tasks, jsonb), private.copy_field_values_to_next()
  from public, anon, authenticated;
revoke execute on function public.set_task_fields(uuid, jsonb), public.reorder_custom_fields(uuid, uuid[]),
  public.get_project_fields(uuid), public.duplicate_task(uuid), public.duplicate_project(uuid, text, text)
  from public, anon;
grant execute on function public.set_task_fields(uuid, jsonb), public.reorder_custom_fields(uuid, uuid[]),
  public.get_project_fields(uuid), public.duplicate_task(uuid), public.duplicate_project(uuid, text, text)
  to authenticated, service_role;
