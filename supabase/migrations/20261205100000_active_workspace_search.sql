-- Keep tasks in archived projects out of the workspace command palette.
create or replace function public.search_workspace(p_workspace uuid, p_query text)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  term text := left(btrim(p_query), 80);
  pattern text;
  prefix tsquery;
begin
  if char_length(term) < 2 then return jsonb_build_object('tasks', '[]'::jsonb, 'projects', '[]'::jsonb, 'members', '[]'::jsonb); end if;
  pattern := '%' || replace(replace(replace(term, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  select to_tsquery('simple', string_agg(quote_literal(word) || ':*', ' & ')) into prefix
    from regexp_split_to_table(lower(regexp_replace(term, '[\\'']', ' ', 'g')), '\s+') word where word <> '';
  return jsonb_build_object(
    'tasks', coalesce((select jsonb_agg(x.item) from (
      select private.task_summary(t, p) as item from public.tasks t join public.projects p on p.id = t.project_id
      where p.workspace_id = p_workspace and p.archived_at is null and t.archived_at is null
        and (t.search @@ prefix or t.title ilike pattern or p.key || '-' || lpad(t.number::text, greatest(3, length(t.number::text)), '0') ilike pattern)
      order by coalesce(ts_rank(t.search, prefix), 0) desc, t.updated_at desc limit 12) x), '[]'),
    'projects', coalesce((select jsonb_agg(row_to_json(x)) from (
      select id, name, key, icon, color from public.projects
      where workspace_id = p_workspace and archived_at is null and (name ilike pattern or key ilike pattern) order by name limit 6) x), '[]'),
    'members', coalesce((select jsonb_agg(row_to_json(x)) from (
      select pr.id, pr.full_name, pr.email, pr.avatar_path from public.workspace_members m join public.profiles pr on pr.id = m.user_id
      where m.workspace_id = p_workspace and (pr.full_name ilike pattern or pr.email ilike pattern) order by pr.full_name limit 6) x), '[]')
  );
end $$;
