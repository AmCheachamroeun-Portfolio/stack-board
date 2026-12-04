create function public.import_tasks(p_project uuid, p_rows jsonb, p_with_milestones boolean, p_with_fields boolean)
returns integer language plpgsql security definer set search_path = '' as $$
declare item jsonb; t public.tasks; total integer := 0;
begin
  perform private.require(private.can_edit_project(p_project));
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 200 then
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
    if p_with_fields and item ? 'field_values' then
      perform private.write_task_fields(t, item -> 'field_values');
    end if;
    total := total + 1;
  end loop;
  return total;
end $$;

create or replace function public.import_tasks(p_project uuid, p_rows jsonb, p_with_milestones boolean default false)
returns integer language sql security invoker set search_path = '' as $$
  select public.import_tasks(p_project, p_rows, p_with_milestones, false);
$$;

revoke execute on function public.import_tasks(uuid, jsonb, boolean, boolean) from public, anon;
grant execute on function public.import_tasks(uuid, jsonb, boolean, boolean) to authenticated, service_role;
