-- Manual rollback of 20261204154000. NOT a migration: nothing runs this automatically.
-- Every approval request and decision is lost. Their activity entries and notifications stay.
-- Roll back 157000 first.
-- Afterwards record it:  pnpm exec supabase migration repair --status reverted 20261204154000 --remote
begin;

drop trigger if exists drop_departed_approver on public.workspace_members;
drop trigger if exists drop_demoted_approver on public.workspace_members;
drop trigger if exists drop_removed_project_approver on public.project_members;
drop trigger if exists drop_restricted_project_approver on public.projects;
drop function if exists private.drop_departed_approver();
drop function if exists public.get_my_approvals(uuid);
drop function if exists public.get_task_approvals(uuid);
drop function if exists private.approval_json(public.task_approvals);
drop function if exists public.cancel_approval(uuid);
drop function if exists public.decide_approval(uuid, boolean, text);
drop function if exists public.request_approval(uuid, uuid[], text);
drop function if exists private.settle_approval(uuid);
drop table if exists public.task_approvers;
drop table if exists public.task_approvals;
drop function if exists private.can_approve(uuid, uuid);

commit;
