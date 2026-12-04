-- Manual rollback of 20261204159000. NOT a migration: nothing runs this automatically.
-- Restores the two read functions as they were. No data is involved.
-- Afterwards record it:  pnpm exec supabase migration repair --status reverted 20261204159000 --remote
begin;

drop function if exists public.get_my_time_report(uuid, date, date);

create or replace function public.get_task_time(p_task uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with mine as (select * from public.time_entries where task_id = p_task),
  people as (
    select m.user_id, pr.full_name, coalesce(sum(m.duration_seconds), 0)::bigint as seconds
    from mine m left join public.profiles pr on pr.id = m.user_id group by m.user_id, pr.full_name
  )
  select jsonb_build_object(
    'total_seconds', (select coalesce(sum(duration_seconds), 0) from mine),
    'people', coalesce((select jsonb_agg(row_to_json(people) order by people.seconds desc) from people), '[]'),
    'entries', coalesce((select jsonb_agg(row_to_json(x) order by x.work_date desc, x.created_at desc) from (
      select m.id, m.user_id, pr.full_name, m.work_date, m.duration_seconds, m.description, m.source, m.started_at, m.created_at
      from mine m left join public.profiles pr on pr.id = m.user_id
      order by m.work_date desc, m.created_at desc limit 100) x), '[]')
  );
$$;

create or replace function public.get_project_time(p_project uuid, p_from date default null, p_to date default null) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with entries as (
    select * from public.time_entries where project_id = p_project and duration_seconds is not null
  ), period as (
    select * from entries where (p_from is null or work_date >= p_from) and (p_to is null or work_date <= p_to)
  ), per_task as (
    select task_id, sum(duration_seconds)::bigint as seconds from period group by task_id
  ), all_time as (
    select task_id, sum(duration_seconds)::bigint as seconds from entries group by task_id
  )
  select jsonb_build_object(
    'total_seconds', (select coalesce(sum(duration_seconds), 0) from period),
    'people', coalesce((select jsonb_agg(row_to_json(q) order by q.seconds desc) from (
      select e.user_id, pr.full_name, sum(e.duration_seconds)::bigint as seconds
      from period e left join public.profiles pr on pr.id = e.user_id group by e.user_id, pr.full_name) q), '[]'),
    'tasks', coalesce((select jsonb_agg(row_to_json(q) order by q.seconds desc, q.number) from (
      select t.id as task_id, t.number, t.title, t.estimate_hours, k.seconds, a.seconds as total_seconds
      from per_task k join all_time a using (task_id) join public.tasks t on t.id = k.task_id
      order by k.seconds desc, t.number limit 100) q), '[]'),
    -- Open and finished tasks that carry an estimate, and what has been spent on exactly those.
    'estimated_hours', (select coalesce(sum(estimate_hours), 0) from public.tasks
      where project_id = p_project and archived_at is null and estimate_hours is not null),
    'spent_on_estimated', (select coalesce(sum(a.seconds), 0) from all_time a join public.tasks t on t.id = a.task_id
      where t.archived_at is null and t.estimate_hours is not null)
  );
$$;

commit;
