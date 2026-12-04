-- Manual rollback of 20261204150000. NOT a migration: nothing runs this automatically.
-- Removes the notifications of the four added kinds. PostgreSQL cannot remove a value from an enum, so the
-- values stay behind; they are harmless once nothing writes them. Roll back 153000 to 156000 first.
-- Afterwards record it:  pnpm exec supabase migration repair --status reverted 20261204150000 --remote
begin;

delete from public.notifications where type in ('task_reminder', 'approval_requested', 'approval_decided', 'automation');

commit;
