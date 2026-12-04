create function public.get_my_time_page(
  p_workspace uuid, p_from date, p_to date, p_project uuid default null,
  p_before_day date default null, p_before_created timestamptz default null, p_before_id uuid default null
)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 62 then
    raise exception 'Choose a period of up to two months';
  end if;
  if num_nonnulls(p_before_day, p_before_created, p_before_id) not in (0, 3) then
    raise exception 'Invalid time report cursor';
  end if;
  return (
    with entries as materialized (
      select e.id, e.task_id, e.project_id, e.work_date, e.duration_seconds, e.description, e.source, e.started_at,
        e.created_at, t.number as task_number, t.title as task_title, p.key as project_key, p.name as project_name
      from public.time_entries e
      join public.tasks t on t.id = e.task_id and t.project_id = e.project_id
      join public.projects p on p.id = e.project_id
      where e.user_id = auth.uid() and p.workspace_id = p_workspace and e.work_date between p_from and p_to
        and (p_project is null or p.id = p_project)
    ), days as (
      select work_date, sum(duration_seconds)::bigint as seconds from entries where duration_seconds is not null
      group by work_date
    ), projects as (
      select project_id as id, project_name as name, sum(duration_seconds)::bigint as seconds
      from entries where duration_seconds > 0 group by project_id, project_name
    ), page as (
      select * from entries
      where p_before_day is null or (work_date, created_at, id) < (p_before_day, p_before_created, p_before_id)
      order by work_date desc, created_at desc, id desc limit 101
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

revoke execute on function public.get_my_time_page(uuid, date, date, uuid, date, timestamptz, uuid) from public, anon;
grant execute on function public.get_my_time_page(uuid, date, date, uuid, date, timestamptz, uuid) to authenticated, service_role;

