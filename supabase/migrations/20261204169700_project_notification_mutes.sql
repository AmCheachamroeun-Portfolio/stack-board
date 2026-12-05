create table public.project_notification_mutes (
  user_id uuid not null references public.profiles(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  expires_at timestamptz,
  primary key (user_id, project_id)
);
create index project_notification_mutes_project_idx on public.project_notification_mutes (project_id);
alter table public.project_notification_mutes enable row level security;
revoke all on public.project_notification_mutes from public, anon, authenticated;
grant select on public.project_notification_mutes to authenticated;
grant all on public.project_notification_mutes to service_role;
create policy project_notification_mutes_read on public.project_notification_mutes for select to authenticated
  using (user_id = (select auth.uid()) and private.can_view_project(project_id));

create function public.set_project_notification_mute(p_project uuid, p_hours integer)
returns void language plpgsql security definer set search_path = '' as $$
declare caller uuid := private.require_user();
begin
  perform private.require(private.can_view_project(p_project));
  if p_hours = 0 then
    delete from public.project_notification_mutes where user_id = caller and project_id = p_project;
    return;
  end if;
  if p_hours is not null and p_hours not in (24, 168) then raise exception 'Choose a mute duration.'; end if;
  insert into public.project_notification_mutes (user_id, project_id, expires_at)
  values (caller, p_project, case when p_hours is not null then now() + make_interval(hours => p_hours) end)
  on conflict (user_id, project_id) do update set expires_at = excluded.expires_at;
end $$;

create function private.apply_project_notification_mute() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Use an explicit list so future account and security notices are always delivered.
  if new.project_id is not null and new.type in (
    'task_assigned', 'task_mentioned', 'comment_added', 'status_changed',
    'deadline_upcoming', 'task_overdue', 'sprint_update', 'task_updated', 'task_reminder',
    'approval_requested', 'approval_decided', 'automation'
  ) and exists (
    select 1 from public.project_notification_mutes m
    where m.user_id = new.user_id and m.project_id = new.project_id
      and (m.expires_at is null or m.expires_at > now())
  ) then return null; end if;
  return new;
end $$;

-- Before INSERT also covers producers using INSERT ... ON CONFLICT DO UPDATE.
create trigger apply_project_notification_mute before insert on public.notifications
  for each row execute function private.apply_project_notification_mute();
revoke execute on function private.apply_project_notification_mute() from public, anon, authenticated;
revoke execute on function public.set_project_notification_mute(uuid, integer) from public, anon;
grant execute on function public.set_project_notification_mute(uuid, integer) to authenticated;
