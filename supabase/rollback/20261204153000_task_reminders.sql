-- Manual rollback of 20261204153000. NOT a migration: nothing runs this automatically.
-- Every reminder and the three reminder preferences are lost. Delivered notifications stay.
-- Afterwards record it:  pnpm exec supabase migration repair --status reverted 20261204153000 --remote
begin;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'stackboard-reminders';
  end if;
end $$;
drop trigger if exists follow_due_date on public.tasks;
drop function if exists private.follow_due_date();
drop function if exists public.get_my_reminders(uuid);
drop function if exists public.deliver_my_reminders();
drop function if exists public.run_task_reminders();
drop function if exists private.deliver_reminders(uuid, integer);
drop function if exists public.set_task_reminder(uuid, text, timestamptz, integer, time, text, text, uuid);
drop function if exists private.reminder_moment(date, integer, time, text);
drop table if exists public.task_reminders;
alter table public.notification_preferences
  drop column if exists task_reminders, drop column if exists reminder_lead_days, drop column if exists reminder_time;

commit;
