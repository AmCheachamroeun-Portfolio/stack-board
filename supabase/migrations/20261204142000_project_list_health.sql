-- Project lists show the hand-set health next to the counted progress. Same signature, two more fields.
create or replace function public.list_projects(p_workspace uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(row_to_json(x) order by x.name), '[]') from (
    select p.id, p.workspace_id, p.name, p.key, p.description, p.icon, p.color, p.visibility, p.owner_id,
      p.start_date, p.due_date, p.sprints_enabled, p.archived_at, p.health, p.health_updated_at,
      exists (select 1 from public.project_favorites f where f.project_id = p.id and f.user_id = auth.uid()) as is_favorite,
      count(t.id)::int as task_count,
      count(t.completed_at)::int as completed_count
    from public.projects p
    left join public.tasks t on t.project_id = p.id and t.archived_at is null
    where p.workspace_id = p_workspace
    group by p.id
  ) x;
$$;
