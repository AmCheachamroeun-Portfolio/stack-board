create table public.task_bookmarks (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, task_id)
);
create index task_bookmarks_task_idx on public.task_bookmarks (task_id);
alter table public.task_bookmarks enable row level security;
revoke all on public.task_bookmarks from public, anon, authenticated;
grant select, delete on public.task_bookmarks to authenticated;
grant insert (task_id) on public.task_bookmarks to authenticated;
grant all on public.task_bookmarks to service_role;

create policy task_bookmarks_select on public.task_bookmarks for select to authenticated using (
  user_id = auth.uid() and exists (
    select 1 from public.tasks t join public.projects p on p.id = t.project_id
    where t.id = task_id and t.archived_at is null and p.archived_at is null
  )
);
create policy task_bookmarks_insert on public.task_bookmarks for insert to authenticated with check (
  user_id = auth.uid() and exists (
    select 1 from public.tasks t join public.projects p on p.id = t.project_id
    where t.id = task_id and t.archived_at is null and p.archived_at is null
  )
);
create policy task_bookmarks_delete on public.task_bookmarks for delete to authenticated using (user_id = auth.uid());

create function public.set_task_bookmark(p_task uuid, p_enabled boolean)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if auth.uid() is null or p_enabled is null then
    raise exception 'You do not have permission to do that' using errcode = '42501';
  end if;
  if p_enabled then
    insert into public.task_bookmarks (task_id) values (p_task) on conflict (user_id, task_id) do nothing;
  else
    delete from public.task_bookmarks where task_id = p_task and user_id = auth.uid();
  end if;
end $$;

create function public.get_personal_tasks(
  p_workspace uuid, p_today date, p_collection text default 'assigned', p_bucket text default '',
  p_project uuid default null, p_priority public.task_priority default null, p_type public.task_type default null,
  p_from date default null, p_to date default null, p_query text default '', p_sort text default 'due',
  p_offset integer default 0
) returns jsonb language sql stable security invoker set search_path = '' as $$
  with selected as (
    select a.task_id, a.created_at as last_seen
    from public.task_assignees a where p_collection = 'assigned' and a.user_id = (select auth.uid())
    union all
    select b.task_id, b.created_at from public.task_bookmarks b
    where p_collection = 'bookmarks' and b.user_id = (select auth.uid())
    union all
    select r.task_id, r.viewed_at from public.recent_tasks r
    where p_collection = 'recent' and r.user_id = (select auth.uid())
  ), matches as (
    select t.id, s.last_seen, t.due_date,
      case
        when t.completed_at is not null then 'completed'
        when t.due_date is null then 'none'
        when t.due_date < p_today then 'overdue'
        when t.due_date = p_today then 'today'
        else 'upcoming'
      end as bucket,
      case when p_sort = 'priority' then -array_position(enum_range(null::public.task_priority), t.priority) end as rank,
      case when p_sort = 'title' then lower(t.title) end as title
    from selected s
    join public.tasks t on t.id = s.task_id
    join public.projects p on p.id = t.project_id
    where p.workspace_id = p_workspace and p.archived_at is null and t.archived_at is null
      and (p_project is null or p_project = p.id)
      and (p_priority is null or p_priority = t.priority)
      and (p_type is null or p_type = t.type)
      and (p_from is null or t.due_date >= p_from)
      and (p_to is null or t.due_date <= p_to)
      and (coalesce(btrim(p_query), '') = ''
        or strpos(lower(p.key || '-' || lpad(t.number::text, greatest(3, length(t.number::text)), '0') || ' ' || t.title),
          lower(left(btrim(p_query), 120))) > 0)
  ), filtered as (
    select m.*,
      case when p_sort = 'recent' then m.last_seen end as recent,
      array_position(array['overdue', 'today', 'upcoming', 'none', 'completed'], m.bucket) as group_order
    from matches m where coalesce(p_bucket, '') = '' or m.bucket = p_bucket
  ), page as (
    select * from filtered f order by f.group_order, f.rank, f.title, f.recent desc nulls last,
      f.due_date nulls last, f.last_seen desc, f.id
    offset greatest(coalesce(p_offset, 0), 0) limit 51
  )
  select jsonb_build_object(
    'tasks', coalesce((
      select jsonb_agg(private.task_summary(t, p) order by pg.group_order, pg.rank, pg.title,
        pg.recent desc nulls last, pg.due_date nulls last, pg.last_seen desc, pg.id)
      from page pg join public.tasks t on t.id = pg.id join public.projects p on p.id = t.project_id
    ), '[]'::jsonb),
    'counts', coalesce((
      select jsonb_object_agg(bucket, count) from (select bucket, count(*) as count from matches group by bucket) totals
    ), '{}'::jsonb)
  );
$$;

revoke execute on function public.set_task_bookmark(uuid, boolean),
  public.get_personal_tasks(uuid, date, text, text, uuid, public.task_priority, public.task_type, date, date, text, text, integer)
  from public, anon;
grant execute on function public.set_task_bookmark(uuid, boolean),
  public.get_personal_tasks(uuid, date, text, text, uuid, public.task_priority, public.task_type, date, date, text, text, integer)
  to authenticated;
