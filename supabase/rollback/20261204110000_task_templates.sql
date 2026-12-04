-- Manual rollback of 20261204110000. NOT a migration: nothing runs this automatically.
-- Run it only on purpose, in the SQL editor, after taking a backup. DELETES task templates. Tasks created from them remain. Roll back 121000 first.
-- Afterwards record it:  pnpm exec supabase migration repair --status reverted 20261204110000 --remote
begin;

drop function public.create_task_from_template(uuid, uuid, text, uuid, public.task_priority, public.task_type, date, uuid[]);
drop function public.save_task_as_template(uuid, text, boolean);
drop table public.task_templates;
drop function private.prepare_task_template();
drop function private.can_write_template(uuid, uuid);
drop function private.text_list_ok(text[], integer, integer);

commit;
