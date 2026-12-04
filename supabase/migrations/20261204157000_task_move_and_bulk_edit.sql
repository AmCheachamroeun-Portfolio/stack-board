-- Moving tasks to another project of the same workspace, and editing many tasks at once.
-- Additive. Seven foreign keys are re-created so that a task's own records follow it to its new project;
-- they reference the same columns and still delete the same way. No stored row is changed.

alter table public.task_assignees
  drop constraint task_assignees_task_id_project_id_fkey,
  add constraint task_assignees_task_id_project_id_fkey foreign key (task_id, project_id)
    references public.tasks (id, project_id) on update cascade on delete cascade;
alter table public.task_labels
  drop constraint task_labels_task_id_project_id_fkey,
  add constraint task_labels_task_id_project_id_fkey foreign key (task_id, project_id)
    references public.tasks (id, project_id) on update cascade on delete cascade;
alter table public.checklist_items
  drop constraint checklist_items_task_id_project_id_fkey,
  add constraint checklist_items_task_id_project_id_fkey foreign key (task_id, project_id)
    references public.tasks (id, project_id) on update cascade on delete cascade;
alter table public.task_dependencies
  drop constraint task_dependencies_blocking_task_id_project_id_fkey,
  add constraint task_dependencies_blocking_task_id_project_id_fkey foreign key (blocking_task_id, project_id)
    references public.tasks (id, project_id) on update cascade on delete cascade,
  drop constraint task_dependencies_blocked_task_id_project_id_fkey,
  add constraint task_dependencies_blocked_task_id_project_id_fkey foreign key (blocked_task_id, project_id)
    references public.tasks (id, project_id) on update cascade on delete cascade;
alter table public.comments
  drop constraint comments_task_id_project_id_fkey,
  add constraint comments_task_id_project_id_fkey foreign key (task_id, project_id)
    references public.tasks (id, project_id) on update cascade on delete cascade;
alter table public.attachments
  drop constraint attachments_task_id_project_id_fkey,
  add constraint attachments_task_id_project_id_fkey foreign key (task_id, project_id)
    references public.tasks (id, project_id) on update cascade on delete cascade;
alter table public.task_recurrences
  drop constraint task_recurrences_task_id_project_id_fkey,
  add constraint task_recurrences_task_id_project_id_fkey foreign key (task_id, project_id)
    references public.tasks (id, project_id) on update cascade on delete cascade;

-- The move itself. Everything happens in the caller's transaction, so it is complete or did not happen.
create function private.move_tasks(p_tasks uuid[], p_project uuid, p_column uuid, p_options jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  src public.projects; dst public.projects;
  ids uuid[]; n integer; locked integer; last_number integer;
  item record; field public.custom_fields; target uuid; mapped jsonb; option_map jsonb;
  create_labels boolean := coalesce((p_options ->> 'create_labels')::boolean, true);
  create_fields boolean := coalesce((p_options ->> 'create_fields')::boolean, false);
  label_links jsonb; field_links jsonb; plan jsonb := '[]';
  dropped_people text[]; dropped_fields text[] := '{}';
  labels_created integer := 0; labels_dropped integer := 0; fields_created integer := 0;
  dependencies_dropped integer; parents_dropped integer; milestones_dropped integer := 0; sprints_dropped integer;
  open_approvals uuid[]; approval uuid;
  previous_skip text := coalesce(current_setting('app.skip_automation', true), '');
begin
  if coalesce(cardinality(p_tasks), 0) not between 1 and 200 then raise exception 'Select between 1 and 200 tasks'; end if;
  select * into dst from public.projects where id = p_project;
  perform private.require(dst.id is not null and private.can_edit_project(dst.id));
  select p.* into src from public.projects p join public.tasks t on t.project_id = p.id where t.id = p_tasks[1];
  perform private.require(src.id is not null and private.can_edit_project(src.id));
  if p_options ? 'source_project' and src.id is distinct from (p_options ->> 'source_project')::uuid then
    raise exception 'Some tasks changed while waiting. Review the selection and try again.';
  end if;
  -- The one rule that may never be bent: nothing leaves its workspace.
  perform private.require(src.workspace_id = dst.workspace_id);
  if src.id = dst.id then raise exception 'The tasks are already in that project'; end if;
  -- Serialize moves involving either project before reading the task family.
  perform pg_advisory_xact_lock(hashtextextended(least(src.id, dst.id)::text, 4));
  perform pg_advisory_xact_lock(hashtextextended(greatest(src.id, dst.id)::text, 4));
  perform private.require(private.can_edit_project(src.id) and private.can_edit_project(dst.id));
  if exists (select 1 from unnest(p_tasks) x where not exists (
      select 1 from public.tasks t where t.id = x and t.project_id = src.id)) then
    raise exception 'Select tasks from one project';
  end if;
  if p_column is not null and not exists (select 1 from public.board_columns where id = p_column and project_id = dst.id) then
    raise exception 'Column not found';
  end if;
  -- Subtasks travel with their parent.
  with recursive family(id) as (
    select distinct x from unnest(p_tasks) x
    union
    select t.id from public.tasks t join family f on t.parent_task_id = f.id where t.project_id = src.id
  )
  select array_agg(id) into ids from family;
  n := cardinality(ids);
  if n > 200 then raise exception 'With their subtasks that is more than 200 tasks. Move fewer at a time.'; end if;
  perform 1 from public.tasks where id = any (ids) and project_id = src.id order by id for update;
  get diagnostics locked = row_count;
  if locked <> n then raise exception 'Some tasks changed while waiting. Review the selection and try again.'; end if;
  -- Moving is not a change anyone wrote a rule for: nothing it touches starts automation.
  perform set_config('app.skip_automation', 'on', true);

  -- People who cannot open the destination are taken off the tasks first.
  select coalesce(array_agg(distinct pr.full_name), '{}') into dropped_people
    from public.task_assignees a join public.profiles pr on pr.id = a.user_id
    where a.task_id = any (ids) and not private.user_can_view_project(dst.id, a.user_id);
  delete from public.task_assignees a where a.task_id = any (ids) and not private.user_can_view_project(dst.id, a.user_id);
  delete from public.task_watchers w where w.task_id = any (ids) and not private.user_can_view_project(dst.id, w.user_id);
  delete from public.task_reminders r where r.task_id = any (ids) and not private.user_can_view_project(dst.id, r.user_id);

  select coalesce(array_agg(distinct a.id), '{}') into open_approvals
    from public.task_approvals a where a.task_id = any (ids) and a.status = 'pending';
  perform 1 from public.task_approvals where id = any (open_approvals) order by id for update;
  delete from public.task_approvers v where v.approval_id = any (open_approvals) and v.decision = 'pending'
    and not private.can_approve(dst.id, v.user_id);

  -- Stop timers whose owners would otherwise lose access to the running entry.
  update public.time_entries e set ended_at = greatest(now(), e.started_at),
    duration_seconds = least(2678400, greatest(0, floor(extract(epoch from now() - e.started_at))))::integer
    where e.task_id = any (ids) and e.source = 'timer' and e.ended_at is null
      and not private.user_can_view_project(dst.id, e.user_id);

  -- A dependency cannot span projects.
  delete from public.task_dependencies d
    where d.project_id = src.id and ((d.blocking_task_id = any (ids)) <> (d.blocked_task_id = any (ids)));
  get diagnostics dependencies_dropped = row_count;

  -- Keep recurrence history and its generated-at guard, but drop links that no longer belong to one project.
  update public.task_recurrences r set next_task_id = null
    where r.project_id = src.id and r.next_task_id is not null
      and ((r.task_id = any (ids)) <> (r.next_task_id = any (ids)));

  -- Labels are matched by name. Their links are lifted off and put back after the move.
  select coalesce(jsonb_agg(jsonb_build_object('task', l.task_id, 'label', l.label_id)), '[]') into label_links
    from public.task_labels l where l.task_id = any (ids);
  delete from public.task_labels where task_id = any (ids);
  mapped := '{}';
  for item in
    select distinct l.id, l.name, l.color from public.labels l
    where l.id in (select (x ->> 'label')::uuid from jsonb_array_elements(label_links) x)
  loop
    target := null;
    select id into target from public.labels where project_id = dst.id and lower(name) = lower(item.name);
    if target is null and create_labels then
      insert into public.labels (project_id, name, color) values (dst.id, item.name, item.color) returning id into target;
      labels_created := labels_created + 1;
    end if;
    if target is null then labels_dropped := labels_dropped + 1;
    else mapped := mapped || jsonb_build_object(item.id::text, target);
    end if;
  end loop;

  -- Custom field values follow where the destination has a field of the same name and type.
  perform 1 from public.custom_fields where project_id in (src.id, dst.id) order by id for share;
  select coalesce(jsonb_agg(jsonb_build_object('task', v.task_id, 'field', v.field_id, 'value', v.value)), '[]')
    into field_links from public.task_field_values v where v.task_id = any (ids);
  delete from public.task_field_values where task_id = any (ids);
  option_map := '{}';
  for item in
    select * from public.custom_fields f
    where f.id in (select (x ->> 'field')::uuid from jsonb_array_elements(field_links) x) order by f.position
  loop
    field := null;
    select * into field from public.custom_fields
      where project_id = dst.id and lower(btrim(name)) = lower(item.name) and kind = item.kind;
    if field.id is null and create_fields and private.can_manage_project(dst.id)
       and not exists (select 1 from public.custom_fields where project_id = dst.id and lower(btrim(name)) = lower(item.name)) then
      insert into public.custom_fields (project_id, name, kind, options, show_on_card, position)
        values (dst.id, item.name, item.kind, item.options, item.show_on_card, item.position) returning * into field;
      fields_created := fields_created + 1;
    end if;
    if field.id is null then
      dropped_fields := dropped_fields || item.name;
      continue;
    end if;
    option_map := option_map || jsonb_build_object(item.id::text, jsonb_build_object('field', field.id, 'kind', field.kind,
      'options', coalesce((select jsonb_object_agg(a ->> 'id', b ->> 'id')
        from jsonb_array_elements(item.options) a
        join jsonb_array_elements(field.options) b on lower(a ->> 'name') = lower(b ->> 'name')), '{}')));
  end loop;

  select count(*) into parents_dropped from public.tasks
    where id = any (ids) and parent_task_id is not null and not parent_task_id = any (ids);
  select count(*) into sprints_dropped from public.tasks where id = any (ids) and sprint_id is not null;

  -- New numbers come from the destination's counter, in the order the tasks had.
  update public.projects set task_counter = task_counter + n where id = dst.id returning task_counter into last_number;

  with moving as (
    select t.id, t.number, t.milestone_id, t.parent_task_id, row_number() over (order by t.number) as place,
      coalesce(p_column,
        (select c.id from public.board_columns c where c.project_id = dst.id and c.category = o.category
          order by (lower(c.name) <> lower(o.name)), c.position limit 1),
        (select c.id from public.board_columns c where c.project_id = dst.id order by c.position limit 1)) as column_id,
      (select m2.id from public.milestones m1 join public.milestones m2
          on m2.project_id = dst.id and lower(m2.name) = lower(m1.name)
        where m1.id = t.milestone_id and m2.archived_at is null
        order by (m2.completed_at is not null), m2.created_at limit 1) as milestone_target
    from public.tasks t join public.board_columns o on o.id = t.column_id
    where t.id = any (ids)
  )
  select jsonb_agg(jsonb_build_object('id', id, 'number', last_number - n + place, 'column', column_id,
      'position', coalesce((select max(position) from public.tasks x where x.column_id = moving.column_id), 0) + place * 1024,
      'milestone', milestone_target, 'lost_milestone', milestone_id is not null and milestone_target is null,
      'parent', case when parent_task_id = any (ids) then parent_task_id end))
    into plan from moving;
  select count(*) into milestones_dropped from jsonb_array_elements(plan) x where (x ->> 'lost_milestone')::boolean;

  -- One statement, so that parents and children change project together.
  update public.tasks t set
      project_id = dst.id, number = x.number, column_id = x."column", position = x.position,
      sprint_id = null, milestone_id = x.milestone, parent_task_id = x.parent
    from jsonb_to_recordset(plan) as x(id uuid, number integer, "column" uuid, position double precision,
      milestone uuid, parent uuid)
    where t.id = x.id;

  insert into public.task_labels (task_id, project_id, label_id)
    select (x ->> 'task')::uuid, dst.id, (mapped ->> (x ->> 'label'))::uuid
    from jsonb_array_elements(label_links) x where mapped ? (x ->> 'label')
    on conflict do nothing;

  for item in
    select (x ->> 'task')::uuid as task, x ->> 'field' as field, x -> 'value' as value, f.name
    from jsonb_array_elements(field_links) x
    join public.custom_fields f on f.id = (x ->> 'field')::uuid
    where option_map ? (x ->> 'field')
  loop
    mapped := option_map -> item.field;
    if mapped ->> 'kind' = 'single_select' then
      if not (mapped -> 'options') ? (item.value #>> '{}') then
        if not item.name = any (dropped_fields) then dropped_fields := dropped_fields || item.name; end if;
        continue;
      end if;
      item.value := (mapped -> 'options') -> (item.value #>> '{}');
    elsif mapped ->> 'kind' = 'multi_select' then
      if exists (select 1 from jsonb_array_elements_text(item.value) o where not (mapped -> 'options') ? o)
         and not item.name = any (dropped_fields) then
        dropped_fields := dropped_fields || item.name;
      end if;
      item.value := (select jsonb_agg((mapped -> 'options') -> o.value order by o.place)
        from jsonb_array_elements_text(item.value) with ordinality o(value, place)
        where (mapped -> 'options') ? o.value);
      if item.value is null then continue; end if;
    end if;
    insert into public.task_field_values (task_id, project_id, field_id, value)
      values (item.task, dst.id, (mapped ->> 'field')::uuid, item.value) on conflict do nothing;
  end loop;

  -- Completing a repeating task during the move can spawn an occurrence before its fields and labels are restored.
  insert into public.task_labels (task_id, project_id, label_id)
    select r.next_task_id, dst.id, l.label_id
    from public.task_recurrences r join public.task_labels l on l.task_id = r.task_id
    where r.task_id = any (ids) and r.next_task_id is not null and r.generated_at = now()
    on conflict do nothing;
  insert into public.task_field_values (task_id, project_id, field_id, value)
    select r.next_task_id, dst.id, v.field_id, v.value
    from public.task_recurrences r join public.task_field_values v on v.task_id = r.task_id
    where r.task_id = any (ids) and r.next_task_id is not null and r.generated_at = now()
    on conflict do nothing;

  -- History and notices belong to the task, so they travel with it.
  update public.activity_logs set project_id = dst.id where task_id = any (ids);
  delete from public.notifications where task_id = any (ids) and not private.user_can_view_project(dst.id, user_id);
  update public.notifications n set project_id = dst.id,
    data = n.data || jsonb_build_object('key', dst.key, 'number', t.number, 'project', dst.name)
    from public.tasks t where n.task_id = t.id and t.id = any (ids);

  foreach approval in array open_approvals loop
    perform private.settle_approval(approval);
  end loop;

  for item in select t.* from public.tasks t where t.id = any (ids) order by t.number loop
    perform private.log_activity(dst.id, item.id, 'task.project_changed',
      jsonb_build_object('key', dst.key, 'number', item.number, 'title', item.title,
        'from', case when src.visibility = 'workspace' then src.name end, 'to', dst.name));
  end loop;
  perform private.log_activity(src.id, null, 'task.moved_out',
    jsonb_build_object('count', n, 'to', case when dst.visibility = 'workspace' then dst.name end));
  perform set_config('app.skip_automation', previous_skip, true);

  return jsonb_build_object('moved', n, 'subtasks', n - (select count(distinct x) from unnest(p_tasks) x),
    'assignees', to_jsonb(dropped_people), 'fields', to_jsonb(dropped_fields),
    'labels_created', labels_created, 'labels_dropped', labels_dropped, 'fields_created', fields_created,
    'milestones', milestones_dropped, 'sprints', sprints_dropped, 'dependencies', dependencies_dropped,
    'parents', parents_dropped);
end $$;

create function public.move_tasks_to_project(p_tasks uuid[], p_project uuid, p_column uuid default null,
  p_options jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  return private.move_tasks(p_tasks, p_project, p_column, coalesce(p_options, '{}'));
end $$;

-- What a move would leave behind. It performs the real move and then undoes it, so the two cannot disagree.
create function public.preview_task_move(p_tasks uuid[], p_project uuid, p_column uuid default null,
  p_options jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare report jsonb;
begin
  begin
    report := private.move_tasks(p_tasks, p_project, p_column, coalesce(p_options, '{}'));
    raise exception using errcode = 'SB001', message = 'preview';
  exception when sqlstate 'SB001' then
    null;
  end;
  return report;
end $$;

-- Many tasks of one project changed in one call: all of them or none.
create function public.bulk_edit_tasks(p_ids uuid[], p_changes jsonb)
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
  select k into unknown from jsonb_object_keys(p_changes) k where k not in ('column', 'priority', 'assignees_add',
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
    if p_changes ?| array['priority', 'due_date', 'milestone', 'sprint', 'archive'] then
      update public.tasks set
        priority = coalesce((p_changes ->> 'priority')::public.task_priority, priority),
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

create or replace function public.bulk_update_tasks(p_ids uuid[], p_column uuid default null, p_priority public.task_priority default null,
  p_archive boolean default null, p_assignee uuid default null, p_set_sprint boolean default false, p_sprint uuid default null,
  p_set_milestone boolean default false, p_milestone uuid default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare t public.tasks; total integer := 0;
begin
  if coalesce(cardinality(p_ids), 0) not between 1 and 200 then raise exception 'Select between 1 and 200 tasks'; end if;
  -- Keep the existing RPC contract while preventing tasks from changing projects mid-edit.
  perform 1 from public.tasks where id = any (p_ids) order by id for update;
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

revoke execute on function private.move_tasks(uuid[], uuid, uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.move_tasks_to_project(uuid[], uuid, uuid, jsonb),
  public.preview_task_move(uuid[], uuid, uuid, jsonb), public.bulk_edit_tasks(uuid[], jsonb) from public, anon;
grant execute on function public.move_tasks_to_project(uuid[], uuid, uuid, jsonb),
  public.preview_task_move(uuid[], uuid, uuid, jsonb), public.bulk_edit_tasks(uuid[], jsonb) to authenticated, service_role;
