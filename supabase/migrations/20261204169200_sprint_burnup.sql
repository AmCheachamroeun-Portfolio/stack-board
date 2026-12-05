create or replace function public.get_burndown(p_sprint uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with sprint as (
    select started_at::date as start_day, least(coalesce(completed_at, now()), now())::date as end_day
    from public.sprints s where s.id = p_sprint and s.started_at is not null
      and exists (select 1 from public.sprint_events where sprint_id = s.id)
  ), events as (
    select greatest(e.created_at::date, s.start_day) as day,
      sum(e.scope_points - e.done_points) as remaining_points,
      sum(e.scope_count - e.done_count) as remaining_count,
      sum(e.scope_points) as scope_points, sum(e.scope_count) as scope_count
    from sprint s join public.sprint_events e on e.sprint_id = p_sprint and e.created_at < s.end_day + 1
    group by 1
  ), daily as (
    select calendar.day::date as day,
      coalesce(sum(e.remaining_points) over history, 0) as remaining_points,
      coalesce(sum(e.remaining_count) over history, 0) as remaining_count,
      coalesce(sum(e.scope_points) over history, 0) as scope_points,
      coalesce(sum(e.scope_count) over history, 0) as scope_count
    from sprint s
    cross join lateral generate_series(s.start_day::timestamp, s.end_day::timestamp, interval '1 day') as calendar(day)
    left join events e on e.day = calendar.day::date
    window history as (order by calendar.day rows unbounded preceding)
  )
  select coalesce(jsonb_agg(to_jsonb(daily) order by day), '[]'::jsonb) from daily;
$$;
