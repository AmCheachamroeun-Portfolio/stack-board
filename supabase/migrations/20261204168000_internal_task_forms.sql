create table public.project_task_forms (
  project_id uuid primary key references public.projects(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  description text not null default '' check (char_length(description) <= 1000),
  enabled boolean not null default false,
  default_type public.task_type not null default 'task',
  default_priority public.task_priority not null default 'none',
  column_id uuid,
  assignee_id uuid references public.profiles(id) on delete set null,
  description_mode text not null default 'optional' check (description_mode in ('off', 'optional', 'required')),
  due_mode text not null default 'off' check (due_mode in ('off', 'optional', 'required')),
  field_ids uuid[] not null default '{}' check (cardinality(field_ids) <= 30 and array_position(field_ids, null) is null),
  required_field_ids uuid[] not null default '{}' check (
    required_field_ids <@ field_ids and array_position(required_field_ids, null) is null
  ),
  updated_at timestamptz not null default now(),
  foreign key (column_id, project_id) references public.board_columns(id, project_id) on delete set null (column_id)
);
create index project_task_forms_assignee_idx on public.project_task_forms(assignee_id);
create trigger project_task_forms_updated before update on public.project_task_forms
  for each row execute function private.touch_updated_at();

alter table public.project_task_forms enable row level security;
revoke all on public.project_task_forms from public, anon, authenticated;
grant select on public.project_task_forms to authenticated;
grant insert (project_id, title, description, enabled, default_type, default_priority, column_id, assignee_id,
  description_mode, due_mode, field_ids, required_field_ids) on public.project_task_forms to authenticated;
grant update (title, description, enabled, default_type, default_priority, column_id, assignee_id,
  description_mode, due_mode, field_ids, required_field_ids) on public.project_task_forms to authenticated;
create policy project_task_forms_read on public.project_task_forms for select to authenticated
  using (private.can_edit_project(project_id) and (enabled or private.can_manage_project(project_id)));
create policy project_task_forms_add on public.project_task_forms for insert to authenticated
  with check (private.can_edit_project(project_id) and private.can_manage_project(project_id));
create policy project_task_forms_edit on public.project_task_forms for update to authenticated
  using (private.can_edit_project(project_id) and private.can_manage_project(project_id))
  with check (private.can_edit_project(project_id) and private.can_manage_project(project_id));

create function private.validate_project_task_form() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from unnest(new.field_ids) as picked(id)
    where not exists (select 1 from public.custom_fields f where f.id = picked.id and f.project_id = new.project_id)
  ) then raise exception 'A selected custom field is unavailable.'; end if;
  if new.assignee_id is not null and not private.user_can_view_project(new.project_id, new.assignee_id) then
    raise exception 'The default assignee cannot access this project.';
  end if;
  return new;
end $$;

revoke execute on function private.validate_project_task_form() from public, anon, authenticated;
create trigger project_task_forms_validate before insert or update of field_ids, assignee_id on public.project_task_forms
  for each row execute function private.validate_project_task_form();

-- A retry with the same submission ID returns the original task. Receipts follow task/account deletion.
create table private.project_request_receipts (
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  submission_id uuid not null,
  task_id uuid not null references public.tasks(id) on delete cascade,
  primary key (project_id, user_id, submission_id)
);
create index project_request_receipts_user_idx on private.project_request_receipts(user_id);
create index project_request_receipts_task_idx on private.project_request_receipts(task_id);
revoke all on private.project_request_receipts from public, anon, authenticated;

create function public.submit_project_task_form(
  p_project uuid, p_submission uuid, p_form_version timestamptz, p_title text,
  p_description text, p_due date, p_fields jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  form public.project_task_forms;
  task public.tasks;
  receipt uuid;
  receipt_project uuid;
  response_description text := btrim(coalesce(p_description, ''));
  body jsonb;
  field_id uuid;
  definition public.custom_fields;
  values_to_write jsonb := '{}';
  cleaned jsonb;
begin
  perform private.require(private.can_edit_project(p_project));
  -- Match the lock order of task creation and project removal.
  perform 1 from public.projects where id = p_project for update;
  perform private.require(found and private.can_edit_project(p_project));
  select r.task_id, t.project_id into receipt, receipt_project
    from private.project_request_receipts r join public.tasks t on t.id = r.task_id
    where r.project_id = p_project and r.user_id = uid and r.submission_id = p_submission;
  if found then
    perform private.require(private.can_view_project(receipt_project));
    return receipt;
  end if;

  select * into form from public.project_task_forms
    where project_id = p_project and enabled;
  if not found then raise exception 'This request form is closed.'; end if;
  if form.updated_at is distinct from p_form_version then
    raise exception 'This request form changed. Reopen it before submitting.';
  end if;
  if p_submission is null or char_length(btrim(coalesce(p_title, ''))) not between 1 and 200 then
    raise exception 'Enter a title.';
  end if;
  if char_length(response_description) > 4000 or (form.description_mode = 'required' and response_description = '') then
    raise exception 'Enter a description of up to 4,000 characters.';
  end if;
  if form.due_mode = 'required' and p_due is null then raise exception 'Enter a date.'; end if;
  if jsonb_typeof(p_fields) is distinct from 'object' then
    raise exception 'A selected custom field is unavailable.';
  end if;
  if exists (
    select 1 from jsonb_object_keys(p_fields) as field(key)
    where not coalesce(private.to_uuid(field.key) = any(form.field_ids), false)
  ) then raise exception 'A selected custom field is unavailable.'; end if;

  for field_id in select distinct id from unnest(form.field_ids) as picked(id) order by id loop
    select * into definition from public.custom_fields
      where id = field_id and project_id = p_project for share;
    if not found then
      if field_id = any(form.required_field_ids) or p_fields ? field_id::text then
        raise exception 'A selected custom field is unavailable.';
      end if;
      continue;
    end if;
    cleaned := private.clean_field_value(definition, p_fields -> field_id::text);
    if cleaned is null and field_id = any(form.required_field_ids) then
      raise exception 'Complete all required custom fields.';
    end if;
    if cleaned is not null then
      values_to_write := values_to_write || jsonb_build_object(field_id::text, cleaned);
    end if;
  end loop;

  if form.assignee_id is not null and not private.user_can_view_project(p_project, form.assignee_id) then
    raise exception 'The default assignee cannot access this project.';
  end if;
  task := public.create_task(p_project, btrim(p_title), form.column_id, form.default_priority, form.default_type,
    case when form.due_mode <> 'off' then p_due end, null, null, array_remove(array[form.assignee_id], null), null);

  if form.description_mode <> 'off' and response_description <> '' then
    -- Construct rich text from plain input, using JSON values rather than HTML.
    select jsonb_build_object('type', 'doc', 'content', jsonb_agg(
      case when line = '' then jsonb_build_object('type', 'paragraph')
        else jsonb_build_object('type', 'paragraph', 'content', jsonb_build_array(jsonb_build_object('type', 'text', 'text', line))) end
      order by position
    )) into body from regexp_split_to_table(response_description, E'\r?\n') with ordinality as lines(line, position);
    update public.tasks set description = body, description_text = response_description where id = task.id;
  end if;
  perform private.write_task_fields(task, values_to_write);
  insert into private.project_request_receipts(project_id, user_id, submission_id, task_id)
    values (p_project, uid, p_submission, task.id);
  return task.id;
end $$;

revoke execute on function public.submit_project_task_form(uuid, uuid, timestamptz, text, text, date, jsonb)
  from public, anon;
grant execute on function public.submit_project_task_form(uuid, uuid, timestamptz, text, text, date, jsonb)
  to authenticated;
