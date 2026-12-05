create function public.get_workspace_portfolio(
  p_workspace uuid, p_today date, p_query text default '', p_health text default '',
  p_sort text default 'deadline', p_group_health boolean default false, p_offset integer default 0
) returns jsonb language sql stable security invoker set search_path = '' as $$
  with page as materialized (
    select p.id, p.name, p.key, p.health, p.owner_id, p.due_date,
      row_number() over ordered as ordinal
    from public.projects p
    where p.workspace_id = p_workspace and p.archived_at is null
      and (p_health = '' or (p_health = 'unreported' and p.health is null) or p.health = p_health)
      and (coalesce(btrim(p_query), '') = ''
        or strpos(lower(p.name || ' ' || p.key), lower(left(btrim(p_query), 120))) > 0)
    window ordered as (order by
      case when p_group_health then array_position(array['off_track', 'at_risk', 'on_track', 'on_hold', 'completed'], p.health) end,
      case when p_sort = 'deadline' then p.due_date end nulls last, lower(p.name), p.id)
    order by ordinal offset greatest(coalesce(p_offset, 0), 0) limit 21
  ), tasks as (
    select t.project_id, count(*) as total, count(t.completed_at) as completed,
      count(*) filter (where t.completed_at is null and t.due_date < p_today) as overdue,
      sum(t.estimate_hours) as estimated_hours,
      sum(t.estimate_hours) filter (where t.completed_at is null) as open_estimate_hours
    from public.tasks t join page p on p.id = t.project_id where t.archived_at is null group by t.project_id
  ), tracked as (
    select e.project_id, coalesce(sum(e.duration_seconds), 0) as tracked_seconds
    from public.time_entries e join page p on p.id = e.project_id
    where e.duration_seconds is not null group by e.project_id
  ), approvals as (
    select a.project_id, count(*) as pending
    from public.task_approvals a join page p on p.id = a.project_id
    join public.tasks t on t.id = a.task_id and t.project_id = a.project_id
    where a.status = 'pending' and t.archived_at is null group by a.project_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id, 'name', p.name, 'key', p.key, 'health', p.health, 'due_date', p.due_date,
    'owner', nullif(pr.full_name, ''), 'total', coalesce(t.total, 0), 'completed', coalesce(t.completed, 0),
    'overdue', coalesce(t.overdue, 0), 'estimated_hours', t.estimated_hours, 'open_estimate_hours', t.open_estimate_hours,
    'tracked_seconds', coalesce(e.tracked_seconds, 0), 'pending', coalesce(a.pending, 0),
    'milestone', to_jsonb(m), 'sprint', to_jsonb(s), 'last_activity', recent.created_at
  ) order by p.ordinal), '[]'::jsonb)
  from page p left join public.profiles pr on pr.id = p.owner_id
  left join tasks t on t.project_id = p.id
  left join tracked e on e.project_id = p.id
  left join approvals a on a.project_id = p.id
  left join lateral (
    select m.id, m.name, m.target_date
    from public.milestones m where m.project_id = p.id and m.archived_at is null and m.completed_at is null
      and m.target_date >= p_today
    order by m.target_date, m.id limit 1
  ) m on true
  left join lateral (select s.id, s.name from public.sprints s where s.project_id = p.id and s.status = 'active' limit 1) s on true
  left join lateral (
    select l.created_at from public.activity_logs l where l.project_id = p.id order by l.created_at desc limit 1
  ) recent on true;
$$;

revoke execute on function public.get_workspace_portfolio(uuid, date, text, text, text, boolean, integer) from public, anon;
grant execute on function public.get_workspace_portfolio(uuid, date, text, text, text, boolean, integer) to authenticated;
