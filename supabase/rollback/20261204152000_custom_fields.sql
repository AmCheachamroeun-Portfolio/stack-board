-- Manual rollback of 20261204152000. NOT a migration: nothing runs this automatically.
-- Every custom field and every value is lost. Export them first if they matter. Roll back 157000 and 158000
-- first (they use these tables), and roll the app back as well.
-- Afterwards record it:  pnpm exec supabase migration repair --status reverted 20261204152000 --remote
begin;

drop function if exists public.duplicate_task(uuid);
drop function if exists public.duplicate_project(uuid, text, text);
alter function private.duplicate_task(uuid) set schema public;
alter function private.duplicate_project(uuid, text, text) set schema public;
revoke execute on function public.duplicate_task(uuid), public.duplicate_project(uuid, text, text) from public, anon;
grant execute on function public.duplicate_task(uuid), public.duplicate_project(uuid, text, text)
  to authenticated, service_role;

drop trigger if exists copy_field_values_to_next on public.task_recurrences;
drop function if exists private.copy_field_values_to_next();
drop function if exists public.get_project_fields(uuid);
drop function if exists public.reorder_custom_fields(uuid, uuid[]);
drop function if exists public.set_task_fields(uuid, jsonb);
drop function if exists private.write_task_fields(public.tasks, jsonb);
drop table if exists public.task_field_values;
drop function if exists private.check_field_value();
drop function if exists private.clean_field_value(public.custom_fields, jsonb);
drop table if exists public.custom_fields;
drop function if exists private.prune_field_options();
drop function if exists private.prepare_custom_field();

commit;
