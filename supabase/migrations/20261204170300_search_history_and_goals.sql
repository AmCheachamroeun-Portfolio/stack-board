create table public.workspace_search_history (
  user_id uuid not null references public.profiles(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  term text not null check (char_length(term) between 2 and 120),
  term_key text generated always as (lower(term)) stored,
  searched_at timestamptz not null default now(),
  primary key (user_id, workspace_id, term_key)
);
create index workspace_search_history_workspace_idx on public.workspace_search_history (workspace_id);
alter table public.workspace_search_history enable row level security;
revoke all on public.workspace_search_history from public, anon, authenticated;
grant select on public.workspace_search_history to authenticated;
grant all on public.workspace_search_history to service_role;
create policy workspace_search_history_read on public.workspace_search_history for select to authenticated
  using (user_id = (select auth.uid()) and private.is_member(workspace_id));

create function public.update_workspace_search_history(p_workspace uuid, p_term text)
returns void language plpgsql security definer set search_path = '' as $$
declare actor uuid := private.require_user(); term text := left(btrim(p_term), 120);
begin
  perform private.require(private.is_member(p_workspace));
  perform pg_advisory_xact_lock(hashtextextended('stackboard:search:' || actor::text || ':' || p_workspace::text, 0));
  if p_term is null then
    delete from public.workspace_search_history h where h.user_id = actor and h.workspace_id = p_workspace;
  elsif char_length(term) >= 2 then
    insert into public.workspace_search_history (user_id, workspace_id, term)
    values (actor, p_workspace, term)
    on conflict (user_id, workspace_id, term_key)
    do update set term = excluded.term, searched_at = clock_timestamp();
    delete from public.workspace_search_history h
    where h.user_id = actor and h.workspace_id = p_workspace and h.term_key in (
      select old.term_key from public.workspace_search_history old
      where old.user_id = actor and old.workspace_id = p_workspace
      order by old.searched_at desc, old.term_key offset 5
    );
  end if;
end $$;

create index project_goals_title_trgm_idx on public.project_goals using gin (title extensions.gin_trgm_ops)
  where archived_at is null;

create or replace function public.search_workspace_items(p_workspace uuid, p_query text)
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
   where n.archived_at is null and (n.title ilike q.pattern or n.search_document @@ q.words)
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
   order by s.name, s.id limit 6)
  union all
  (select 'goal', g.id, g.project_id, g.title, p.name
   from public.project_goals g join projects p on p.id = g.project_id cross join needle q
   where g.archived_at is null and g.title ilike q.pattern
   order by g.title, g.id limit 6);
$$;


revoke execute on function public.update_workspace_search_history(uuid, text) from public, anon;
grant execute on function public.update_workspace_search_history(uuid, text) to authenticated;
