-- Manual rollback of 20261204151000. NOT a migration: nothing runs this automatically.
-- Everyone's saved language and dashboard layout are lost. Roll the app back as well.
-- Afterwards record it:  pnpm exec supabase migration repair --status reverted 20261204151000 --remote
begin;

alter table public.user_preferences drop column if exists locale, drop column if exists dashboard;

commit;
