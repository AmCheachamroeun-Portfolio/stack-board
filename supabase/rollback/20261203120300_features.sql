-- Manual rollback of 20261203120300. NOT a migration: nothing runs this automatically.
-- Run it only on purpose, in the SQL editor, after taking a backup. DELETES saved views and repeat rules. Tasks already created by a repeat remain. Roll this back before 120000.
-- Afterwards record it:  pnpm exec supabase migration repair --status reverted 20261203120300 --remote
begin;

drop trigger spawn_next_occurrence on public.tasks;
drop trigger reanchor_recurrence on public.tasks;
create or replace function public.get_task(p_task uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.task_card(t) || jsonb_build_object(
    'description', t.description, 'content_version', t.content_version, 'created_by', t.created_by,
    'checklist', coalesce((select jsonb_agg(to_jsonb(c) order by c.position, c.created_at) from public.checklist_items c where c.task_id = t.id), '[]'),
    'comments', coalesce((select jsonb_agg(to_jsonb(c) order by c.created_at) from public.comments c where c.task_id = t.id), '[]'),
    'attachments', coalesce((select jsonb_agg(to_jsonb(f) order by f.created_at) from public.attachments f where f.task_id = t.id), '[]'),
    'dependencies', coalesce((select jsonb_agg(jsonb_build_object('blocking_task_id', d.blocking_task_id, 'blocked_task_id', d.blocked_task_id))
      from public.task_dependencies d where d.blocking_task_id = t.id or d.blocked_task_id = t.id), '[]'),
    'activity', coalesce((select jsonb_agg(to_jsonb(a) order by a.created_at desc) from (
      select * from public.activity_logs where task_id = t.id order by created_at desc limit 40) a), '[]')
  )
  from public.tasks t where t.id = p_task;
$$;

drop table public.task_recurrences;
drop table public.saved_views;
drop function private.spawn_next_occurrence();
drop function private.reanchor_recurrence();
drop function private.prepare_recurrence();
drop function private.next_occurrence(text, date, date);
drop function public.create_project_from_template(text, uuid, text, text, text, text, text, public.project_visibility, date, date);
drop function public.import_tasks(uuid, jsonb);

-- Without the repeat tables, get_task_cards must stop reading them.
create or replace function public.get_task_cards(p_project uuid, p_ids uuid[], p_column uuid default null)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with asked as (select unnest(p_ids[1:200]) as id),
  wanted as (
    select id from asked
    union
    select d.blocked_task_id from public.task_dependencies d
    where d.project_id = p_project and d.blocking_task_id in (select id from asked)
  )
  select jsonb_build_object(
    'requested', coalesce((select jsonb_agg(id) from wanted), '[]'),
    'cards', coalesce((select jsonb_agg(private.task_card(t)) from public.tasks t
      where t.project_id = p_project and t.archived_at is null and t.id in (select id from wanted)), '[]'),
    'positions', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'position', t.position)) from public.tasks t
      where p_column is not null and t.project_id = p_project and t.column_id = p_column and t.archived_at is null), '[]')
  );
$$;

commit;
