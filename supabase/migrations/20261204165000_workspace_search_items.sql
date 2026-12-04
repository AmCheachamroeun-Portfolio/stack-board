create function public.search_workspace_items(p_workspace uuid, p_query text)
returns table (kind text, id uuid, project_id uuid, title text, project_name text)
language sql stable security invoker set search_path = '' as $$
  with needle as (
    select '%' || replace(replace(replace(term, '\', '\\'), '%', '\%'), '_', '\_') || '%' as pattern,
      plainto_tsquery('simple', term) as words
    from (select left(btrim(p_query), 80) as term) input where char_length(term) >= 2
  ), projects as (
    select p.id, p.name, p.sprints_enabled from public.projects p where p.workspace_id = p_workspace and p.archived_at is null
  )
  (select 'note', n.id, n.project_id, n.title, p.name
   from public.project_notes n join projects p on p.id = n.project_id cross join needle q
   where n.title ilike q.pattern or n.search_document @@ q.words
   order by ts_rank(n.search_document, q.words) desc, n.updated_at desc, n.id limit 6)
  union all
  (select 'milestone', m.id, m.project_id, m.name, p.name
   from public.milestones m join projects p on p.id = m.project_id cross join needle q
   where m.archived_at is null and m.name ilike q.pattern
   order by m.name, m.id limit 6)
  union all
  (select 'sprint', s.id, s.project_id, s.name, p.name
   from public.sprints s join projects p on p.id = s.project_id cross join needle q
   where p.sprints_enabled and s.name ilike q.pattern
   order by s.name, s.id limit 6);
$$;

revoke execute on function public.search_workspace_items(uuid, text) from public, anon;
grant execute on function public.search_workspace_items(uuid, text) to authenticated;
