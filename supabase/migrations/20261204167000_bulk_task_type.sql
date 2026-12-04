-- Extend the existing atomic edit and keep the original grants and other changes.
create or replace function public.bulk_edit_tasks(p_ids uuid[], p_changes jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(); t public.tasks; pid uuid; total integer; wanted integer;
  unknown text; col uuid; due date; people_add uuid[]; people_remove uuid[]; labels_add uuid[]; labels_remove uuid[];
begin
  if coalesce(cardinality(p_ids), 0) not between 1 and 200 then raise exception 'Select between 1 and 200 tasks'; end if;
  if p_changes is null or jsonb_typeof(p_changes) <> 'object' then
    raise exception 'Nothing to change';
  end if;
  if p_changes - 'source_project' = '{}' then
    raise exception 'Nothing to change';
  end if;
  select k into unknown from jsonb_object_keys(p_changes) k where k not in ('column', 'priority', 'type', 'assignees_add',
    'assignees_remove', 'assignees_clear', 'due_date', 'labels_add', 'labels_remove', 'milestone', 'sprint', 'fields',
    'archive', 'delete', 'source_project') limit 1;
  if unknown is not null then raise exception 'An unsupported bulk change was requested'; end if;

  select count(*), count(distinct project_id) into total, wanted from public.tasks where id = any (p_ids);
  if total <> (select count(distinct x) from unnest(p_ids) x) then raise exception 'Some tasks could not be found'; end if;
  if wanted <> 1 then raise exception 'Select tasks from one project'; end if;
  select project_id into pid from public.tasks where id = p_ids[1];
  perform private.require(private.can_edit_project(pid));
  if p_changes ? 'source_project' and pid is distinct from (p_changes ->> 'source_project')::uuid then
    raise exception 'Some tasks changed while waiting. Review the selection and try again.';
  end if;
  perform 1 from public.tasks where id = any (p_ids) and project_id = pid order by id for update;
  get diagnostics wanted = row_count;
  if wanted <> total then raise exception 'Some tasks changed while waiting. Review the selection and try again.'; end if;
  perform private.require(private.can_edit_project(pid));

  if coalesce((p_changes ->> 'delete')::boolean, false) then
    if p_changes - array['delete', 'source_project'] <> '{}' then
      raise exception 'Deleting cannot be combined with other changes';
    end if;
    -- The same rule as deleting one task.
    if exists (select 1 from public.tasks where id = any (p_ids) and created_by is distinct from uid)
       and not private.can_manage_project(pid) then
      raise exception 'You can only delete tasks you created. Ask a project manager to delete the others.'
        using errcode = '42501';
    end if;
    delete from public.tasks where id = any (p_ids);
    return total;
  end if;

  col := (p_changes ->> 'column')::uuid;
  people_add := array(select (x #>> '{}')::uuid from jsonb_array_elements(coalesce(p_changes -> 'assignees_add', '[]')) x);
  people_remove := array(select (x #>> '{}')::uuid from jsonb_array_elements(coalesce(p_changes -> 'assignees_remove', '[]')) x);
  labels_add := array(select (x #>> '{}')::uuid from jsonb_array_elements(coalesce(p_changes -> 'labels_add', '[]')) x);
  labels_remove := array(select (x #>> '{}')::uuid from jsonb_array_elements(coalesce(p_changes -> 'labels_remove', '[]')) x);
  if exists (select 1 from unnest(labels_add) l where not exists (
      select 1 from public.labels where id = l and project_id = pid)) then
    raise exception 'That label is not part of this project';
  end if;
  if p_changes ? 'milestone' then
    perform private.require_project_milestone((p_changes ->> 'milestone')::uuid, pid);
  end if;
  if p_changes ? 'due_date' then
    due := (p_changes ->> 'due_date')::date;
    if due is not null and exists (select 1 from public.tasks where id = any (p_ids) and start_date > due) then
      raise exception 'Some of these tasks start after that date';
    end if;
  end if;

  for t in select * from public.tasks where id = any (p_ids) order by position, id loop
    if col is not null and col <> t.column_id then perform public.move_task(t.id, col); end if;
    if p_changes ?| array['priority', 'type', 'due_date', 'milestone', 'sprint', 'archive'] then
      update public.tasks set
        priority = coalesce((p_changes ->> 'priority')::public.task_priority, priority),
        type = coalesce((p_changes ->> 'type')::public.task_type, type),
        due_date = case when p_changes ? 'due_date' then due else due_date end,
        milestone_id = case when p_changes ? 'milestone' then (p_changes ->> 'milestone')::uuid else milestone_id end,
        sprint_id = case when p_changes ? 'sprint' then (p_changes ->> 'sprint')::uuid else sprint_id end,
        archived_at = case when not p_changes ? 'archive' then archived_at
          when (p_changes ->> 'archive')::boolean then coalesce(archived_at, now()) end
      where id = t.id;
    end if;
    if coalesce((p_changes ->> 'assignees_clear')::boolean, false) then
      delete from public.task_assignees where task_id = t.id and not user_id = any (people_add);
    elsif cardinality(people_remove) > 0 then
      delete from public.task_assignees where task_id = t.id and user_id = any (people_remove);
    end if;
    insert into public.task_assignees (task_id, project_id, user_id)
      select t.id, pid, x from unnest(people_add) x on conflict do nothing;
    delete from public.task_labels where task_id = t.id and label_id = any (labels_remove);
    insert into public.task_labels (task_id, project_id, label_id)
      select t.id, pid, x from unnest(labels_add) x on conflict do nothing;
    if p_changes ? 'fields' then
      perform private.write_task_fields(t, p_changes -> 'fields');
    end if;
  end loop;
  return total;
end $$;
