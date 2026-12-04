-- Manual rollback of 20261204132000. NOT a migration: nothing runs this automatically.
-- DELETES every capacity setting, project allocation and availability exception. Tasks and time are untouched.
-- Afterwards record it:  pnpm exec supabase migration repair --status reverted 20261204132000 --remote
begin;

drop function if exists public.get_workload(uuid, date, date, uuid);
drop function if exists public.set_project_allocation(uuid, uuid, integer);
drop function if exists public.set_member_capacity(uuid, uuid, numeric, smallint[]);
drop function if exists public.set_workspace_capacity(uuid, numeric, smallint[]);
drop table if exists public.availability_exceptions, public.project_allocations, public.member_capacity,
  public.workspace_capacity;

commit;
