-- Manual rollback of 20261204156000. NOT a migration: nothing runs this automatically.
-- Every rule and its history are lost. Changes that rules already made to tasks stay.
-- Afterwards record it:  pnpm exec supabase migration repair --status reverted 20261204156000 --remote
begin;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'stackboard-due-automations';
  end if;
end $$;
drop trigger if exists automate_new_task on public.tasks;
drop trigger if exists automate_task_change on public.tasks;
drop trigger if exists automate_assignment on public.task_assignees;
drop function if exists public.run_due_automations();
drop function if exists private.automate_assignment();
drop function if exists private.automate_task();
drop function if exists private.run_automations(uuid, text, jsonb);
drop function if exists private.apply_automation(public.automation_rules, uuid);
drop table if exists private.automation_due_log;
drop table if exists public.automation_runs;
drop table if exists public.automation_rules;
drop function if exists private.prepare_automation_rule();
drop function if exists private.user_can_manage_project(uuid, uuid);

commit;
