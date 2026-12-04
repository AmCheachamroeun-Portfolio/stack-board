-- Project health: a status a project manager sets by hand, with an optional explanation.
-- Nothing here is calculated from tasks. Progress figures stay separate and are counted from the board.

alter table public.projects
  add column health text
    constraint projects_health_check check (health in ('on_track', 'at_risk', 'off_track', 'on_hold', 'completed')),
  add column health_note text not null default ''
    constraint projects_health_note_length check (char_length(health_note) <= 1000),
  add column health_updated_at timestamptz,
  add column health_updated_by uuid references public.profiles (id) on delete set null,
  add constraint projects_health_note_needs_health check (health is not null or health_note = '');

-- Who changed it and when is written here, so a client cannot claim either.
create function private.stamp_project_health() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.health_note := btrim(new.health_note, E' \t\r\n');
  if new.health is null then
    new.health_note := '';
  end if;
  if new.health is distinct from old.health or new.health_note is distinct from old.health_note then
    new.health_updated_at := now();
    new.health_updated_by := auth.uid();
    -- The explanation is not copied into the activity log.
    perform private.log_activity(new.id, null, 'project.health',
      jsonb_build_object('health', new.health, 'from', old.health));
  end if;
  return new;
end $$;

revoke execute on function private.stamp_project_health() from public, anon, authenticated;

create trigger stamp_project_health before update of health, health_note on public.projects
  for each row execute function private.stamp_project_health();

-- The existing projects_update policy decides who may write: project managers only.
grant update (health, health_note) on public.projects to authenticated;
