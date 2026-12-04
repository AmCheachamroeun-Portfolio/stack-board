-- Reverses 20261204131000_project_health.sql. Every health status and explanation is lost.
-- Earlier activity entries about health stay in the log.
begin;

drop trigger if exists stamp_project_health on public.projects;
drop function if exists private.stamp_project_health();

alter table public.projects
  drop constraint if exists projects_health_note_needs_health,
  drop column if exists health_updated_by,
  drop column if exists health_updated_at,
  drop column if exists health_note,
  drop column if exists health;

commit;
