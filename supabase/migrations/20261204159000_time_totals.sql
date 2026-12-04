-- Time tracking: expose report totals alongside capped detail lists. Existing functions keep their contracts.

create or replace function public.get_task_time(p_task uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with mine as (select * from public.time_entries where task_id = p_task),
  people as (
    select m.user_id, pr.full_name, coalesce(sum(m.duration_seconds), 0)::bigint as seconds
    from mine m left join public.profiles pr on pr.id = m.user_id group by m.user_id, pr.full_name
  )
  select jsonb_build_object(
    'total_seconds', (select coalesce(sum(duration_seconds), 0) from mine),
    'entry_count', (select count(*) from mine),
    'people', coalesce((select jsonb_agg(row_to_json(people) order by people.seconds desc) from people), '[]'),
    'entries', coalesce((select jsonb_agg(row_to_json(x) order by x.work_date desc, x.created_at desc) from (
      select m.id, m.user_id, pr.full_name, m.work_date, m.duration_seconds, m.description, m.source, m.started_at, m.created_at
      from mine m left join public.profiles pr on pr.id = m.user_id
      order by m.work_date desc, m.created_at desc limit 100) x), '[]')
  );
$$;

create function public.get_my_time_report(p_workspace uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 62 then
    raise exception 'Choose a period of up to two months';
  end if;
  return (
    with entries as materialized (
      select e.id, e.task_id, e.project_id, e.work_date, e.duration_seconds, e.description, e.source, e.started_at,
        e.created_at, t.number as task_number, t.title as task_title, p.key as project_key, p.name as project_name
      from public.time_entries e
      join public.tasks t on t.id = e.task_id and t.project_id = e.project_id
      join public.projects p on p.id = e.project_id
      where e.user_id = auth.uid() and p.workspace_id = p_workspace and e.work_date between p_from and p_to
    ), days as (
      select work_date, sum(duration_seconds)::bigint as seconds from entries where duration_seconds is not null
      group by work_date
    ), projects as (
      select project_id as id, project_name as name, sum(duration_seconds)::bigint as seconds
      from entries where duration_seconds > 0 group by project_id, project_name
    ), page as (
      select * from entries order by work_date desc, created_at desc, id desc limit 1000
    )
    select jsonb_build_object(
      'entry_count', (select count(*) from entries),
      'running_day', (select work_date from entries where duration_seconds is null),
      'running_id', (select id from entries where duration_seconds is null),
      'days', coalesce((select jsonb_object_agg(work_date, seconds) from days), '{}'),
      'projects', coalesce((select jsonb_agg(to_jsonb(p) order by p.seconds desc, p.id) from projects p), '[]'),
      'entries', coalesce((select jsonb_agg(to_jsonb(e) order by e.work_date desc, e.created_at desc, e.id desc)
        from page e), '[]')
    )
  );
end $$;

revoke execute on function public.get_my_time_report(uuid, date, date) from public, anon;
grant execute on function public.get_my_time_report(uuid, date, date) to authenticated, service_role;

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
    'task_count', (select count(*) from per_task),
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
