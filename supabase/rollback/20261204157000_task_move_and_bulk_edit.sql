-- Manual rollback of 20261204157000. NOT a migration: nothing runs this automatically.
-- Removes moving and bulk editing and restores the seven foreign keys. No data is lost, and tasks that were
-- already moved stay where they are. Roll the app back as well.
-- Afterwards record it:  pnpm exec supabase migration repair --status reverted 20261204157000 --remote
begin;

drop function if exists public.bulk_edit_tasks(uuid[], jsonb);
drop function if exists public.preview_task_move(uuid[], uuid, uuid, jsonb);
drop function if exists public.move_tasks_to_project(uuid[], uuid, uuid, jsonb);
drop function if exists private.move_tasks(uuid[], uuid, uuid, jsonb);
alter table public.task_assignees
  drop constraint task_assignees_task_id_project_id_fkey,
  add constraint task_assignees_task_id_project_id_fkey foreign key (task_id, project_id)
    references public.tasks (id, project_id) on delete cascade;
alter table public.task_labels
  drop constraint task_labels_task_id_project_id_fkey,
  add constraint task_labels_task_id_project_id_fkey foreign key (task_id, project_id)
    references public.tasks (id, project_id) on delete cascade;
alter table public.checklist_items
  drop constraint checklist_items_task_id_project_id_fkey,
  add constraint checklist_items_task_id_project_id_fkey foreign key (task_id, project_id)
    references public.tasks (id, project_id) on delete cascade;
alter table public.task_dependencies
  drop constraint task_dependencies_blocking_task_id_project_id_fkey,
  add constraint task_dependencies_blocking_task_id_project_id_fkey foreign key (blocking_task_id, project_id)
    references public.tasks (id, project_id) on delete cascade,
  drop constraint task_dependencies_blocked_task_id_project_id_fkey,
  add constraint task_dependencies_blocked_task_id_project_id_fkey foreign key (blocked_task_id, project_id)
    references public.tasks (id, project_id) on delete cascade;
alter table public.comments
  drop constraint comments_task_id_project_id_fkey,
  add constraint comments_task_id_project_id_fkey foreign key (task_id, project_id)
    references public.tasks (id, project_id) on delete cascade;
alter table public.attachments
  drop constraint attachments_task_id_project_id_fkey,
  add constraint attachments_task_id_project_id_fkey foreign key (task_id, project_id)
    references public.tasks (id, project_id) on delete cascade;
alter table public.task_recurrences
  drop constraint task_recurrences_task_id_project_id_fkey,
  add constraint task_recurrences_task_id_project_id_fkey foreign key (task_id, project_id)
    references public.tasks (id, project_id) on delete cascade;

create or replace function public.bulk_update_tasks(p_ids uuid[], p_column uuid default null, p_priority public.task_priority default null,
  p_archive boolean default null, p_assignee uuid default null, p_set_sprint boolean default false, p_sprint uuid default null,
  p_set_milestone boolean default false, p_milestone uuid default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare t public.tasks; total integer := 0;
begin
  if coalesce(cardinality(p_ids), 0) not between 1 and 200 then raise exception 'Select between 1 and 200 tasks'; end if;
  for t in select * from public.tasks where id = any (p_ids) order by position loop
    perform private.require(private.can_edit_project(t.project_id));
    if p_set_milestone then perform private.require_project_milestone(p_milestone, t.project_id); end if;
    if p_column is not null and p_column <> t.column_id then perform public.move_task(t.id, p_column); end if;
    update public.tasks set
      priority = coalesce(p_priority, priority),
      archived_at = case when p_archive is null then archived_at when p_archive then now() end,
      sprint_id = case when p_set_sprint then p_sprint else sprint_id end,
      milestone_id = case when p_set_milestone then p_milestone else milestone_id end
    where id = t.id and (p_priority is not null or p_archive is not null or p_set_sprint or p_set_milestone);
    if p_assignee is not null then
      insert into public.task_assignees (task_id, project_id, user_id) values (t.id, t.project_id, p_assignee) on conflict do nothing;
    end if;
    total := total + 1;
  end loop;
  if total <> cardinality(p_ids) then raise exception 'Some tasks could not be found'; end if;
  return total;
end $$;

commit;
