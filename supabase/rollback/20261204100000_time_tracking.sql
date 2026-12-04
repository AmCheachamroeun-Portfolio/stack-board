-- Manual rollback of 20261204100000. NOT a migration: nothing runs this automatically.
-- Run it only on purpose, in the SQL editor, after taking a backup. DELETES all tracked time.
-- Afterwards record it:  pnpm exec supabase migration repair --status reverted 20261204100000 --remote
begin;

drop trigger stop_timers_of_deleted_account on public.profiles;
drop trigger stop_timers_of_removed_member on public.workspace_members;
drop trigger stop_timers_of_removed_project_member on public.project_members;
drop function public.start_timer(uuid, text);
drop function public.stop_timer(uuid);
drop function public.get_active_timer();
drop function public.get_task_time(uuid);
drop function public.get_my_time(uuid, date, date);
drop function public.get_project_time(uuid, date, date);
drop table public.time_entries;
drop function private.check_time_entry();
drop function private.stop_running(uuid);
drop function private.stop_timers_on_departure();

commit;
