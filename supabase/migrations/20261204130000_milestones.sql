-- Milestones: dated goals inside a project that tasks can be gathered under.
-- Additive: existing projects have none and existing tasks belong to none. No stored row is changed.
-- Progress is never stored. It is counted from the tasks themselves wherever it is shown.

create table public.milestones (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  description text not null default '' check (char_length(description) <= 2000),
  target_date date,
  owner_id uuid references public.profiles (id) on delete set null,
  completed_at timestamptz,
  archived_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Lets a task point at a milestone of its own project and no other.
  unique (id, project_id)
);
create index milestones_project_idx on public.milestones (project_id);

alter table public.tasks add column milestone_id uuid;
alter table public.tasks add constraint tasks_milestone_fkey
  foreign key (milestone_id, project_id) references public.milestones (id, project_id) on delete set null (milestone_id);
create index tasks_milestone_idx on public.tasks (milestone_id) where milestone_id is not null;

create function private.prepare_milestone() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := (select id from public.profiles where id = auth.uid());
    new.completed_at := null;
    new.archived_at := null;
  else
    -- The client says whether something is finished or archived; the database says when.
    if new.completed_at is distinct from old.completed_at then
      new.completed_at := case when new.completed_at is not null then coalesce(old.completed_at, now()) end;
    end if;
    if new.archived_at is distinct from old.archived_at then
      new.archived_at := case when new.archived_at is not null then coalesce(old.archived_at, now()) end;
    end if;
    new.updated_at := now();
  end if;
  new.name := btrim(new.name);
  if new.owner_id is not null and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id)
     and not private.user_can_view_project(new.project_id, new.owner_id) then
    raise exception 'That person cannot access this project';
  end if;
  return new;
end $$;
create trigger prepare_milestone before insert or update on public.milestones
  for each row execute function private.prepare_milestone();

create function private.log_milestone() returns trigger
language plpgsql security definer set search_path = '' as $$
declare changed text[] := '{}';
begin
  if tg_op = 'INSERT' then
    perform private.log_activity(new.project_id, null, 'milestone.created', jsonb_build_object('milestone', new.name));
    return null;
  elsif tg_op = 'DELETE' then
    perform private.log_activity(old.project_id, null, 'milestone.deleted', jsonb_build_object('milestone', old.name));
    return null;
  end if;
  if new.completed_at is distinct from old.completed_at then
    perform private.log_activity(new.project_id, null,
      case when new.completed_at is null then 'milestone.reopened' else 'milestone.completed' end,
      jsonb_build_object('milestone', new.name));
  end if;
  if new.archived_at is distinct from old.archived_at then
    perform private.log_activity(new.project_id, null,
      case when new.archived_at is null then 'milestone.restored' else 'milestone.archived' end,
      jsonb_build_object('milestone', new.name));
  end if;
  if new.name is distinct from old.name then changed := changed || 'name'::text; end if;
  if new.description is distinct from old.description then changed := changed || 'description'::text; end if;
  if new.target_date is distinct from old.target_date then changed := changed || 'target date'::text; end if;
  if new.owner_id is distinct from old.owner_id then changed := changed || 'owner'::text; end if;
  if cardinality(changed) > 0 then
    perform private.log_activity(new.project_id, null, 'milestone.updated',
      jsonb_build_object('milestone', new.name, 'fields', changed));
  end if;
  return null;
end $$;
create trigger log_milestone after insert or update or delete on public.milestones
  for each row execute function private.log_milestone();

-- An archived milestone keeps the tasks it has but takes no new ones.
create function private.check_task_milestone() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.milestone_id is not null and (tg_op = 'INSERT' or new.milestone_id is distinct from old.milestone_id)
     and exists (select 1 from public.milestones m where m.id = new.milestone_id and m.archived_at is not null) then
    raise exception 'That milestone is archived. Restore it before adding tasks.';
  end if;
  return new;
end $$;
create trigger check_task_milestone before insert or update of milestone_id on public.tasks
  for each row execute function private.check_task_milestone();

revoke execute on function private.prepare_milestone(), private.log_milestone(), private.check_task_milestone()
  from public, anon, authenticated;

alter table public.milestones enable row level security;
revoke all on public.milestones from anon, authenticated;
grant select, delete on public.milestones to authenticated;
grant insert (project_id, name, description, target_date, owner_id) on public.milestones to authenticated;
grant update (name, description, target_date, owner_id, completed_at, archived_at) on public.milestones to authenticated;
grant all on public.milestones to service_role;
grant update (milestone_id) on public.tasks to authenticated;

create policy milestones_select on public.milestones for select to authenticated
  using (project_id in (select private.viewable_project_ids()));
create policy milestones_insert on public.milestones for insert to authenticated
  with check (private.can_edit_project(project_id));
create policy milestones_update on public.milestones for update to authenticated
  using (private.can_edit_project(project_id)) with check (private.can_edit_project(project_id));
create policy milestones_delete on public.milestones for delete to authenticated
  using (private.can_edit_project(project_id));

-- Changing a task's milestone is recorded like its other fields. The rest of this function is unchanged.
create or replace function private.on_task_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  details jsonb;
  ws uuid;
  col text;
  person uuid;
  changed text[] := '{}';
  important text[] := '{}';
  change text;
begin
  if tg_op = 'INSERT' then
    perform private.log_activity(new.project_id, new.id, 'task.created', private.task_details(new));
    return null;
  elsif tg_op = 'DELETE' then
    perform private.log_activity(old.project_id, null, 'task.deleted', private.task_details(old));
    return null;
  end if;
  details := private.task_details(new);
  if new.column_id is distinct from old.column_id then
    select name into col from public.board_columns where id = new.column_id;
    details := details || jsonb_build_object('column', col);
    perform private.log_activity(new.project_id, new.id, 'task.moved', details);
    select workspace_id into ws from public.projects where id = new.project_id;
    for person in select private.task_audience(new.id)
    loop
      perform private.notify(person, 'status_changed', ws, new.project_id, new.id, details,
        'status:' || new.id || ':' || to_char(now(), 'YYYYMMDDHH24'));
    end loop;
  end if;
  if new.archived_at is distinct from old.archived_at then
    perform private.log_activity(new.project_id, new.id,
      case when new.archived_at is null then 'task.restored' else 'task.archived' end, details);
  end if;
  if new.title is distinct from old.title then changed := changed || 'title'::text; end if;
  if new.description is distinct from old.description then changed := changed || 'description'::text; end if;
  if new.priority is distinct from old.priority then changed := changed || 'priority'::text; end if;
  if new.type is distinct from old.type then changed := changed || 'type'::text; end if;
  if new.due_date is distinct from old.due_date then changed := changed || 'due date'::text; end if;
  if new.start_date is distinct from old.start_date then changed := changed || 'start date'::text; end if;
  if new.story_points is distinct from old.story_points then changed := changed || 'story points'::text; end if;
  if new.sprint_id is distinct from old.sprint_id then changed := changed || 'sprint'::text; end if;
  if new.milestone_id is distinct from old.milestone_id then changed := changed || 'milestone'::text; end if;
  if cardinality(changed) > 0 then
    perform private.log_activity(new.project_id, new.id, 'task.updated', details || jsonb_build_object('fields', changed));
  end if;
  -- Followers and the people on a task hear about a new due date, a new priority and archiving.
  if new.due_date is distinct from old.due_date then important := important || 'due date'::text; end if;
  if new.priority is distinct from old.priority then important := important || 'priority'::text; end if;
  if new.archived_at is distinct from old.archived_at then
    change := case when new.archived_at is null then 'restored' else 'archived' end;
  elsif cardinality(important) > 0 then
    change := array_to_string(important, ' and ');
  end if;
  if change is not null then
    select workspace_id into ws from public.projects where id = new.project_id;
    for person in select private.task_audience(new.id)
    loop
      -- Several changes within an hour stay one unread entry, showing the latest.
      perform private.notify(person, 'task_updated', ws, new.project_id, new.id,
        private.task_details(new) || jsonb_build_object('change', change),
        'updated:' || new.id || ':' || to_char(now(), 'YYYYMMDDHH24'));
    end loop;
  end if;
  return null;
end $$;

-- A copy of a task stays under the same milestone, unless that milestone has been archived.
create or replace function public.duplicate_task(p_task uuid)
returns public.tasks language plpgsql security definer set search_path = '' as $$
declare src public.tasks; t public.tasks;
begin
  select * into src from public.tasks where id = p_task;
  perform private.require(src.id is not null and private.can_edit_project(src.project_id));
  t := public.create_task(src.project_id, left(src.title || ' (copy)', 200), src.column_id, src.priority, src.type,
    src.due_date, src.sprint_id, src.parent_task_id);
  update public.tasks set description = src.description, description_text = src.description_text,
    start_date = src.start_date, estimate_hours = src.estimate_hours, story_points = src.story_points,
    milestone_id = (select m.id from public.milestones m where m.id = src.milestone_id and m.archived_at is null)
    where id = t.id returning * into t;
  insert into public.task_labels (task_id, label_id, project_id) select t.id, label_id, project_id from public.task_labels where task_id = p_task;
  insert into public.checklist_items (task_id, project_id, content, position)
    select t.id, project_id, content, position from public.checklist_items where task_id = p_task;
  insert into public.task_assignees (task_id, project_id, user_id) select t.id, project_id, user_id from public.task_assignees where task_id = p_task;
  return t;
end $$;

-- Reading: every card says which milestone it is under, and the board lists the project's milestones. ---------
create or replace function private.task_card(t public.tasks) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', t.id, 'project_id', t.project_id, 'number', t.number, 'title', t.title, 'column_id', t.column_id,
    'position', t.position, 'priority', t.priority, 'type', t.type, 'reporter_id', t.reporter_id,
    'start_date', t.start_date, 'due_date', t.due_date, 'estimate_hours', t.estimate_hours,
    'story_points', t.story_points, 'sprint_id', t.sprint_id, 'parent_task_id', t.parent_task_id,
    'completed_at', t.completed_at, 'archived_at', t.archived_at, 'version', t.version,
    'created_at', t.created_at, 'updated_at', t.updated_at, 'milestone_id', t.milestone_id,
    'assignee_ids', coalesce((select jsonb_agg(a.user_id order by a.created_at) from public.task_assignees a where a.task_id = t.id), '[]'),
    'label_ids', coalesce((select jsonb_agg(l.label_id) from public.task_labels l where l.task_id = t.id), '[]'),
    'checklist_total', (select count(*) from public.checklist_items c where c.task_id = t.id),
    'checklist_done', (select count(*) from public.checklist_items c where c.task_id = t.id and c.is_done),
    'comment_count', (select count(*) from public.comments c where c.task_id = t.id),
    'attachment_count', (select count(*) from public.attachments f where f.task_id = t.id),
    'blocked_by', (select count(*) from public.task_dependencies d join public.tasks b on b.id = d.blocking_task_id
                   where d.blocked_task_id = t.id and b.completed_at is null and b.archived_at is null)
  );
$$;

create or replace function public.get_board(p_project uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with assignees as (
    select task_id, jsonb_agg(user_id order by created_at) as ids
    from public.task_assignees where project_id = p_project group by task_id
  ), task_label_ids as (
    select task_id, jsonb_agg(label_id) as ids
    from public.task_labels where project_id = p_project group by task_id
  ), checklist as (
    select task_id, count(*) as total, count(*) filter (where is_done) as done
    from public.checklist_items where project_id = p_project group by task_id
  ), comment_totals as (
    select task_id, count(*) as total from public.comments where project_id = p_project group by task_id
  ), attachment_totals as (
    select task_id, count(*) as total from public.attachments where project_id = p_project group by task_id
  ), blockers as (
    select d.blocked_task_id as task_id, count(*) as total
    from public.task_dependencies d
    join public.tasks b on b.id = d.blocking_task_id
    where d.project_id = p_project and b.completed_at is null and b.archived_at is null
    group by d.blocked_task_id
  ), cards as (
    select jsonb_agg(jsonb_build_object(
      'id', t.id, 'project_id', t.project_id, 'number', t.number, 'title', t.title, 'column_id', t.column_id,
      'position', t.position, 'priority', t.priority, 'type', t.type, 'reporter_id', t.reporter_id,
      'start_date', t.start_date, 'due_date', t.due_date, 'estimate_hours', t.estimate_hours,
      'story_points', t.story_points, 'sprint_id', t.sprint_id, 'parent_task_id', t.parent_task_id,
      'completed_at', t.completed_at, 'archived_at', t.archived_at, 'version', t.version,
      'created_at', t.created_at, 'updated_at', t.updated_at, 'milestone_id', t.milestone_id,
      'assignee_ids', coalesce(a.ids, '[]'),
      'label_ids', coalesce(l.ids, '[]'),
      'checklist_total', coalesce(c.total, 0),
      'checklist_done', coalesce(c.done, 0),
      'comment_count', coalesce(m.total, 0),
      'attachment_count', coalesce(f.total, 0),
      'blocked_by', coalesce(b.total, 0)
    ) order by t.position, t.id) as list
    from public.tasks t
    left join assignees a on a.task_id = t.id
    left join task_label_ids l on l.task_id = t.id
    left join checklist c on c.task_id = t.id
    left join comment_totals m on m.task_id = t.id
    left join attachment_totals f on f.task_id = t.id
    left join blockers b on b.task_id = t.id
    where t.project_id = p_project and t.archived_at is null
  )
  select jsonb_build_object(
    'project', to_jsonb(p) - 'task_counter',
    'can_edit', private.can_edit_project(p.id),
    'can_manage', private.can_manage_project(p.id),
    'columns', coalesce((select jsonb_agg(to_jsonb(c) order by c.position, c.id) from public.board_columns c where c.project_id = p.id), '[]'),
    'tasks', coalesce((select list from cards), '[]'),
    'labels', coalesce((select jsonb_agg(to_jsonb(l) order by lower(l.name)) from public.labels l where l.project_id = p.id), '[]'),
    'sprints', coalesce((select jsonb_agg(to_jsonb(s) order by s.created_at) from public.sprints s where s.project_id = p.id), '[]'),
    'milestones', coalesce((select jsonb_agg(to_jsonb(x) order by x.target_date nulls last, x.created_at, x.id)
      from public.milestones x where x.project_id = p.id), '[]'),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', m.user_id, 'role', m.role, 'full_name', pr.full_name,
        'avatar_path', pr.avatar_path, 'email', pr.email,
        'explicit', exists (select 1 from public.project_members pm where pm.project_id = p.id and pm.user_id = m.user_id)) order by pr.full_name)
      from public.workspace_members m join public.profiles pr on pr.id = m.user_id
      where m.workspace_id = p.workspace_id and (p.visibility = 'workspace' or m.role in ('owner', 'admin')
        or exists (select 1 from public.project_members pm where pm.project_id = p.id and pm.user_id = m.user_id))
    ), '[]'),
    'repositories', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'url', r.url, 'repo_owner', r.repo_owner,
        'repo_name', r.repo_name) order by lower(r.repo_owner), lower(r.repo_name))
      from public.project_repositories r where r.project_id = p.id), '[]')
  )
  from public.projects p where p.id = p_project;
$$;
