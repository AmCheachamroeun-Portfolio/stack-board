create table public.task_relationships (
  source_task_id uuid not null references public.tasks(id) on delete cascade,
  target_task_id uuid not null references public.tasks(id) on delete cascade,
  kind text not null check (kind in ('relates', 'duplicates')),
  created_at timestamptz not null default now(),
  primary key (source_task_id, target_task_id, kind),
  check (source_task_id <> target_task_id),
  check (kind <> 'relates' or source_task_id < target_task_id)
);

create index task_relationships_target_idx on public.task_relationships (target_task_id);
create unique index task_relationships_duplicate_pair_idx on public.task_relationships
  (least(source_task_id, target_task_id), greatest(source_task_id, target_task_id))
  where kind = 'duplicates';

alter table public.task_relationships enable row level security;
revoke all on public.task_relationships from public, anon, authenticated;
grant select on public.task_relationships to authenticated;
grant all on public.task_relationships to service_role;

create policy task_relationships_select on public.task_relationships for select to authenticated using (
  exists (
    select 1
    from public.tasks source
    join public.projects sp on sp.id = source.project_id
    join public.tasks target on target.id = target_task_id
    join public.projects tp on tp.id = target.project_id and tp.workspace_id = sp.workspace_id
    where source.id = source_task_id
      and source.archived_at is null and target.archived_at is null
      and private.can_view_project(source.project_id) and private.can_view_project(target.project_id)
  )
);

create function public.search_relationship_tasks(p_task uuid, p_query text, p_same_project boolean, p_has_checklist boolean default false)
returns table (id uuid, project_id uuid, project_key text, number integer, title text)
language sql stable security invoker set search_path = '' as $$
  select candidate.id, candidate.project_id, cp.key, candidate.number, candidate.title
  from public.tasks current_task
  join public.projects origin on origin.id = current_task.project_id
  join public.projects cp on cp.workspace_id = origin.workspace_id
  join public.tasks candidate on candidate.project_id = cp.id
  cross join lateral (select left(btrim(p_query), 120) as term) search
  where current_task.id = p_task and current_task.archived_at is null
    and private.can_edit_project(origin.id) and private.can_edit_project(cp.id)
    and (not p_same_project or cp.id = origin.id)
    and candidate.id <> current_task.id and candidate.archived_at is null
    and (not p_has_checklist or exists (
      select 1 from public.checklist_items i where i.task_id = candidate.id
    ))
    and char_length(search.term) >= 1
    and (
      candidate.title ilike '%' || replace(replace(replace(search.term, '!', '!!'), '%', '!%'), '_', '!_') || '%' escape '!'
      or lower(cp.key || '-' || lpad(candidate.number::text, greatest(3, length(candidate.number::text)), '0')) = lower(search.term)
    )
  order by (lower(cp.key || '-' || lpad(candidate.number::text, greatest(3, length(candidate.number::text)), '0')) = lower(search.term)) desc,
    candidate.updated_at desc, candidate.id
  limit 25;
$$;

create function public.get_task_relationships(p_task uuid)
returns table (
  source_task_id uuid, target_task_id uuid, kind text, id uuid, project_id uuid,
  project_key text, number integer, title text, completed_at timestamptz, can_remove boolean
)
language sql stable security invoker set search_path = '' as $$
  with links as (
    select r.source_task_id, r.target_task_id, r.kind
    from public.task_relationships r
    where r.source_task_id = p_task or r.target_task_id = p_task
    union all
    select d.blocking_task_id, d.blocked_task_id, 'blocks'
    from public.task_dependencies d where d.blocking_task_id = p_task or d.blocked_task_id = p_task
  )
  select l.source_task_id, l.target_task_id, l.kind, other.id, p.id, p.key, other.number,
    other.title, other.completed_at,
    private.can_edit_project(p.id) and private.can_edit_project(current_task.project_id)
  from links l
  join public.tasks current_task on current_task.id = p_task and current_task.archived_at is null
  join public.tasks other on other.id = case when l.source_task_id = p_task then l.target_task_id else l.source_task_id end
  join public.projects p on p.id = other.project_id
  where other.archived_at is null
  order by l.kind, p.key, other.number;
$$;

create function public.set_task_relationship(p_source uuid, p_target uuid, p_kind text, p_enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  source_project uuid;
  target_project uuid;
  sid uuid := p_source;
  tid uuid := p_target;
begin
  if p_source is null or p_target is null or p_source = p_target or p_enabled is null
    or p_kind is null or p_kind not in ('blocks', 'relates', 'duplicates') then
    raise exception 'Choose a valid task relationship.';
  end if;
  -- Use a stable lock order for concurrent changes and project moves.
  perform id from public.tasks where id in (p_source, p_target) order by id for no key update;
  select s.project_id, t.project_id into source_project, target_project
  from public.tasks s join public.projects sp on sp.id = s.project_id
  join public.tasks t on t.id = p_target
  join public.projects tp on tp.id = t.project_id and tp.workspace_id = sp.workspace_id
  where s.id = p_source and s.archived_at is null and t.archived_at is null
    and private.can_edit_project(s.project_id) and private.can_edit_project(t.project_id);
  perform private.require(source_project is not null);

  if p_kind = 'blocks' then
    perform private.require(source_project = target_project);
    if p_enabled then
      -- PostgreSQL runs the existing dependency cycle trigger on insert.
      insert into public.task_dependencies (blocking_task_id, blocked_task_id, project_id)
      select sid, tid, source_project
      where not exists (
        select 1 from public.task_dependencies where blocking_task_id = sid and blocked_task_id = tid
      )
      on conflict do nothing;
    else
      delete from public.task_dependencies where blocking_task_id = sid and blocked_task_id = tid;
    end if;
    return;
  end if;

  if p_kind = 'relates' then
    sid := least(p_source, p_target);
    tid := greatest(p_source, p_target);
  end if;
  if p_enabled then
    if p_kind = 'duplicates' and exists (
      select 1 from public.task_relationships where source_task_id = tid and target_task_id = sid and kind = p_kind
    ) then
      raise exception 'These tasks already have a duplicate relationship.';
    end if;
    insert into public.task_relationships (source_task_id, target_task_id, kind) values (sid, tid, p_kind)
    on conflict (source_task_id, target_task_id, kind) do nothing;
  else
    delete from public.task_relationships where source_task_id = sid and target_task_id = tid and kind = p_kind;
  end if;
end $$;

revoke execute on function public.search_relationship_tasks(uuid, text, boolean, boolean),
  public.get_task_relationships(uuid), public.set_task_relationship(uuid, uuid, text, boolean) from public, anon;
grant execute on function public.search_relationship_tasks(uuid, text, boolean, boolean),
  public.get_task_relationships(uuid), public.set_task_relationship(uuid, uuid, text, boolean) to authenticated;
