create table public.sprint_retrospectives (
  sprint_id uuid primary key,
  project_id uuid not null,
  went_well text not null check (char_length(went_well) <= 5000),
  improve text not null check (char_length(improve) <= 5000),
  action_notes text not null check (char_length(action_notes) <= 5000),
  version integer not null default 1,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  foreign key (sprint_id, project_id) references public.sprints(id, project_id) on delete cascade
);
create table public.sprint_retrospective_actions (
  id uuid primary key,
  sprint_id uuid not null,
  project_id uuid not null,
  task_id uuid references public.tasks(id) on delete set null,
  title text not null,
  created_at timestamptz not null default now(),
  foreign key (sprint_id, project_id) references public.sprints(id, project_id) on delete cascade
);

create index sprint_retrospective_actions_sprint_idx
  on public.sprint_retrospective_actions (sprint_id, created_at desc, id desc);
create index sprint_retrospective_actions_task_idx on public.sprint_retrospective_actions (task_id);

alter table public.sprint_retrospectives enable row level security;
alter table public.sprint_retrospective_actions enable row level security;
revoke all on public.sprint_retrospectives, public.sprint_retrospective_actions from public, anon, authenticated;
grant select on public.sprint_retrospectives to authenticated;
grant select on public.sprint_retrospective_actions to authenticated;
grant all on public.sprint_retrospectives, public.sprint_retrospective_actions to service_role;

create policy sprint_retrospectives_read on public.sprint_retrospectives for select to authenticated
  using (private.can_view_project(project_id));
create policy sprint_retrospective_actions_read on public.sprint_retrospective_actions for select to authenticated
  using (private.can_view_project(project_id) and (task_id is null or exists (
    select 1 from public.tasks where id = task_id and private.can_view_project(project_id)
  )));

create function public.save_sprint_retrospective(
  p_sprint uuid, p_went_well text, p_improve text, p_action_notes text, p_version integer
) returns integer language plpgsql security definer set search_path = '' as $$
declare
  project uuid;
  next_version integer;
begin
  select s.project_id into project from public.sprints s
  where s.id = p_sprint and s.status = 'completed' and private.can_edit_project(s.project_id);
  perform private.require(project is not null);
  if greatest(length(p_went_well), length(p_improve), length(p_action_notes)) > 5000
    or p_went_well is null or p_improve is null or p_action_notes is null then
    raise exception 'Keep each retrospective section within 5,000 characters.';
  end if;
  if p_version = 0 then
    insert into public.sprint_retrospectives (sprint_id, project_id, went_well, improve, action_notes, updated_by)
    values (p_sprint, project, p_went_well, p_improve, p_action_notes, auth.uid())
    on conflict (sprint_id) do nothing returning version into next_version;
  else
    update public.sprint_retrospectives r set
      went_well = p_went_well, improve = p_improve, action_notes = p_action_notes,
      version = r.version + 1, updated_at = now(), updated_by = auth.uid()
    where r.sprint_id = p_sprint and r.version = p_version returning r.version into next_version;
  end if;
  if next_version is null then
    raise exception 'The retrospective changed. Review the latest version before saving.';
  end if;
  return next_version;
end $$;

create function public.create_retrospective_task(p_sprint uuid, p_action uuid, p_title text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  project uuid;
  task uuid;
begin
  select s.project_id into project from public.sprints s
  where s.id = p_sprint and s.status = 'completed' and private.can_edit_project(s.project_id)
  for no key update;
  perform private.require(project is not null);
  if p_action is null or p_title is null or char_length(btrim(p_title)) not between 1 and 200 then
    raise exception 'Enter a title.';
  end if;
  if exists (select 1 from public.sprint_retrospective_actions where id = p_action and sprint_id = p_sprint) then
    return (
      select t.id from public.sprint_retrospective_actions a
      join public.tasks t on t.id = a.task_id
      where a.id = p_action and a.sprint_id = p_sprint and private.can_view_project(t.project_id)
    );
  end if;
  select created.id into task from public.create_task(p_project => project, p_title => p_title) created;
  insert into public.sprint_retrospective_actions (id, sprint_id, project_id, task_id, title)
  values (p_action, p_sprint, project, task, btrim(p_title));
  return task;
end $$;

revoke execute on function public.save_sprint_retrospective(uuid, text, text, text, integer),
  public.create_retrospective_task(uuid, uuid, text) from public, anon;
grant execute on function public.save_sprint_retrospective(uuid, text, text, text, integer),
  public.create_retrospective_task(uuid, uuid, text) to authenticated;
