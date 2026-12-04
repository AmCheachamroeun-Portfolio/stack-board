-- Manual rollback of 20261204155000. NOT a migration: nothing runs this automatically.
-- The list of recently opened tasks is lost. Nothing else is stored by this migration.
-- Afterwards record it:  pnpm exec supabase migration repair --status reverted 20261204155000 --remote
begin;

drop function if exists public.get_pending_notification_digest(uuid);

drop function if exists public.get_weekly_summary(uuid, date, date, text);
drop function if exists public.get_workspace_timeline(uuid, date, date, uuid[], uuid, public.task_priority,
  public.column_category, uuid, boolean);
drop function if exists public.get_recent_tasks(uuid, integer);
drop function if exists public.record_task_view(uuid);
drop table if exists public.recent_tasks;
drop index if exists public.tasks_schedule_idx;
drop index if exists public.tasks_start_idx;
drop index if exists public.activity_workspace_project_idx;

commit;
