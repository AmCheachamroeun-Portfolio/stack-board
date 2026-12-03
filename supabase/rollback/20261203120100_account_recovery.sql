-- Manual rollback of 20261203120100. NOT a migration: nothing runs this automatically.
-- Run it only on purpose, in the SQL editor, after taking a backup. Removes the repair functions. Rows it created are real account data and are left in place.
-- Afterwards record it:  pnpm exec supabase migration repair --status reverted 20261203120100 --remote
begin;

drop function public.ensure_account();
drop function private.ensure_account(uuid);

commit;
