create table public.project_goals (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  description text not null default '' check (char_length(description) <= 3000),
  owner_id uuid references public.profiles(id) on delete set null,
  start_date date,
  target_date date,
  status text not null default 'planned' check (status in ('planned', 'active', 'completed')),
  progress_mode text not null default 'manual' check (progress_mode in ('manual', 'tasks')),
  manual_progress integer not null default 0 check (manual_progress between 0 and 100),
  archived_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, project_id),
  check (start_date is null or target_date is null or start_date <= target_date)
);
create index project_goals_list_idx on public.project_goals (project_id, target_date, id) where archived_at is null;
create index project_goals_owner_idx on public.project_goals (owner_id);

create table public.project_goal_tasks (
  goal_id uuid not null references public.project_goals(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  primary key (goal_id, task_id)
);
create index project_goal_tasks_task_idx on public.project_goal_tasks (task_id);
create table public.project_goal_milestones (
  goal_id uuid not null references public.project_goals(id) on delete cascade,
  milestone_id uuid not null references public.milestones(id) on delete cascade,
  primary key (goal_id, milestone_id)
);
create index project_goal_milestones_milestone_idx on public.project_goal_milestones (milestone_id);

alter table public.project_goals enable row level security;
alter table public.project_goal_tasks enable row level security;
alter table public.project_goal_milestones enable row level security;
revoke all on public.project_goals, public.project_goal_tasks, public.project_goal_milestones from public, anon, authenticated;
grant select on public.project_goals, public.project_goal_tasks, public.project_goal_milestones to authenticated;
grant all on public.project_goals, public.project_goal_tasks, public.project_goal_milestones to service_role;
create policy project_goals_read on public.project_goals for select to authenticated
  using (private.can_view_project(project_id));
create policy project_goal_tasks_read on public.project_goal_tasks for select to authenticated using (exists (
  select 1 from public.project_goals g join public.tasks t on t.id = task_id and t.project_id = g.project_id
  where g.id = goal_id and t.archived_at is null
));
create policy project_goal_milestones_read on public.project_goal_milestones for select to authenticated using (exists (
  select 1 from public.project_goals g join public.milestones m on m.id = milestone_id and m.project_id = g.project_id
  where g.id = goal_id and m.archived_at is null
));

create function public.get_project_goals(p_project uuid, p_status text default '', p_archived boolean default false,
  p_offset integer default 0, p_limit integer default 25, p_goal uuid default null)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with page as (
    select g.* from public.project_goals g
    where g.project_id = p_project and (g.archived_at is not null) = p_archived
      and (p_status = '' or g.status = p_status) and (p_goal is null or p_goal = g.id)
    order by g.target_date nulls last, g.id
    offset greatest(coalesce(p_offset, 0), 0) limit least(greatest(coalesce(p_limit, 25), 1), 26)
  )
  select coalesce(jsonb_agg(
    to_jsonb(g) || jsonb_build_object(
      'progress', case when g.progress_mode = 'tasks'
        then case when tasks.total > 0 then round(100.0 * tasks.finished / tasks.total)::integer end
        else g.manual_progress end,
      'tasks', tasks.items, 'milestones', milestones.items
    ) order by g.target_date nulls last, g.id
  ), '[]'::jsonb)
  from page g
  cross join lateral (
    select count(*) as total, count(t.completed_at) as finished,
      coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'number', t.number, 'title', t.title)
        order by t.number), '[]'::jsonb) as items
    from public.project_goal_tasks l join public.tasks t on t.id = l.task_id
    where l.goal_id = g.id and t.project_id = g.project_id and t.archived_at is null
  ) tasks
  cross join lateral (
    select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name) order by m.target_date, m.id),
      '[]'::jsonb) as items
    from public.project_goal_milestones l join public.milestones m on m.id = l.milestone_id
    where l.goal_id = g.id and m.project_id = g.project_id and m.archived_at is null
  ) milestones;
$$;

create function public.save_project_goal(
  p_project uuid, p_id uuid, p_version integer, p_title text, p_description text, p_owner uuid,
  p_start date, p_target date, p_status text, p_mode text, p_progress integer, p_tasks uuid[], p_milestones uuid[]
) returns uuid language plpgsql security definer set search_path = '' as $$
declare goal uuid;
begin
  perform private.require(private.can_edit_project(p_project));
  if p_title is null or char_length(btrim(p_title)) not between 1 and 160
    or char_length(coalesce(p_description, '')) > 3000
    or coalesce(p_status, '') not in ('planned', 'active', 'completed')
    or coalesce(p_mode, '') not in ('manual', 'tasks') or coalesce(p_progress, -1) not between 0 and 100
    or p_start > p_target then raise exception 'Enter valid goal details.'; end if;
  if p_owner is not null and not private.user_can_view_project(p_project, p_owner) then
    raise exception 'Choose an eligible project member.';
  end if;
  if coalesce(cardinality(p_tasks), 0) > 100 or coalesce(cardinality(p_milestones), 0) > 30 then
    raise exception 'A goal can link up to 100 tasks and 30 milestones.';
  end if;
  if exists (select 1 from unnest(p_tasks) x(id) where not exists (
    select 1 from public.tasks t where t.id = x.id and t.project_id = p_project and t.archived_at is null
  )) or exists (select 1 from unnest(p_milestones) x(id) where not exists (
    select 1 from public.milestones m where m.id = x.id and m.project_id = p_project and m.archived_at is null
  )) then raise exception 'Some goal links are no longer available in this project.'; end if;
  if p_id is null then
    insert into public.project_goals (project_id, title, description, owner_id, start_date, target_date, status,
      progress_mode, manual_progress)
    values (p_project, btrim(p_title), coalesce(p_description, ''), p_owner, p_start, p_target, p_status, p_mode, p_progress)
    returning id into goal;
  else
    update public.project_goals g set
      title = btrim(p_title), description = coalesce(p_description, ''), owner_id = p_owner, start_date = p_start,
      target_date = p_target, status = p_status, progress_mode = p_mode, manual_progress = p_progress,
      version = g.version + 1, updated_at = now()
    where g.project_id = p_project and g.id = p_id and g.version = p_version and g.archived_at is null returning g.id into goal;
    if goal is null then raise exception 'The goal changed or is no longer editable.'; end if;
  end if;
  delete from public.project_goal_tasks where goal_id = goal and not (task_id = any(coalesce(p_tasks, '{}')));
  insert into public.project_goal_tasks (goal_id, task_id)
  select goal, x from unnest(p_tasks) x on conflict do nothing;
  delete from public.project_goal_milestones where goal_id = goal and not (milestone_id = any(coalesce(p_milestones, '{}')));
  insert into public.project_goal_milestones (goal_id, milestone_id)
  select goal, x from unnest(p_milestones) x on conflict do nothing;
  return goal;
end $$;

create function public.set_project_goal_archived(p_goal uuid, p_version integer, p_archived boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_archived is null then raise exception 'The goal changed or is no longer editable.'; end if;
  update public.project_goals g set archived_at = case when p_archived then now() end,
    version = g.version + 1, updated_at = now()
  where g.id = p_goal and g.version = p_version and private.can_edit_project(g.project_id);
  if not found then raise exception 'The goal changed or is no longer editable.'; end if;
end $$;

revoke execute on function public.get_project_goals(uuid, text, boolean, integer, integer, uuid),
  public.save_project_goal(uuid, uuid, integer, text, text, uuid, date, date, text, text, integer, uuid[], uuid[]),
  public.set_project_goal_archived(uuid, integer, boolean) from public, anon;
grant execute on function public.get_project_goals(uuid, text, boolean, integer, integer, uuid),
  public.save_project_goal(uuid, uuid, integer, text, text, uuid, date, date, text, text, integer, uuid[], uuid[]),
  public.set_project_goal_archived(uuid, integer, boolean) to authenticated;
