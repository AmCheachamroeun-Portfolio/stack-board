-- GitHub development links on tasks, and repositories attached to projects. Additive: no existing data is changed.
-- Links are plain URLs. Nothing here talks to GitHub, so no GitHub App, token or permission is needed.

-- The one place that decides what counts as a GitHub link. A null kind means "not accepted".
create function private.parse_github_url(p_url text, out kind text, out repo_owner text, out repo_name text,
  out reference text, out canonical text)
language plpgsql immutable set search_path = '' as $$
declare path text; seg text[]; n integer; o text; r text; base text;
begin
  if p_url is null or char_length(p_url) > 500 or p_url ~ '[[:space:][:cntrl:]\\]'
     or p_url !~* '^https?://(www\.)?github\.com/' then
    return;
  end if;
  path := regexp_replace(p_url, '^https?://(www\.)?github\.com/', '', 'i');
  path := rtrim(regexp_replace(path, '[?#].*$', ''), '/');
  -- Empty and dot segments would make a browser open something other than what is shown.
  if path ~ '(^|/)(/|$)' or path ~* '(^|/)(\.|%2e){1,2}(/|$)' then return; end if;
  seg := string_to_array(path, '/');
  n := coalesce(array_length(seg, 1), 0);
  if n < 2 then return; end if;
  o := seg[1];
  r := regexp_replace(seg[2], '\.git$', '', 'i');
  if o !~ '^[A-Za-z0-9][A-Za-z0-9-]{0,38}$' or r !~ '^[A-Za-z0-9._-]{1,100}$' or r in ('.', '..') then return; end if;
  base := 'https://github.com/' || o || '/' || r;

  if n = 2 then
    kind := 'repository'; canonical := base;
  elsif n >= 4 and seg[3] = 'pull' and seg[4] ~ '^[1-9][0-9]{0,8}$' then
    if n = 6 and seg[5] = 'commits' and seg[6] ~* '^[0-9a-f]{7,40}$' then
      kind := 'commit'; reference := lower(seg[6]); canonical := base || '/commit/' || reference;
    elsif n = 4 or (n = 5 and seg[5] in ('files', 'commits', 'checks')) then
      kind := 'pull_request'; reference := seg[4]; canonical := base || '/pull/' || reference;
    end if;
  elsif n = 4 and seg[3] = 'issues' and seg[4] ~ '^[1-9][0-9]{0,8}$' then
    kind := 'issue'; reference := seg[4]; canonical := base || '/issues/' || reference;
  elsif n = 4 and seg[3] = 'commit' and seg[4] ~* '^[0-9a-f]{7,40}$' then
    kind := 'commit'; reference := lower(seg[4]); canonical := base || '/commit/' || reference;
  elsif n >= 4 and seg[3] = 'tree' then
    reference := array_to_string(seg[4:n], '/');
    kind := 'branch'; canonical := base || '/tree/' || reference;
  elsif n >= 5 and seg[3] = 'releases' and seg[4] = 'tag' then
    reference := array_to_string(seg[5:n], '/');
    kind := 'release'; canonical := base || '/releases/tag/' || reference;
  end if;

  if kind in ('branch', 'release') and (char_length(reference) > 200 or reference ~ '[<>"''`{}|^]') then
    kind := null;
  end if;
  if kind is null then reference := null; canonical := null; return; end if;
  repo_owner := o; repo_name := r;
end $$;

-- Task links. ------------------------------------------------------------------------------------------------
create table public.development_links (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null,
  project_id uuid not null,
  url text not null check (char_length(url) <= 500),
  -- kind, repository and reference are read from the URL by a trigger. Clients cannot write them.
  kind text not null check (kind in ('repository', 'issue', 'pull_request', 'commit', 'branch', 'release')),
  repo_owner text not null,
  repo_name text not null,
  reference text,
  title text check (title is null or char_length(btrim(title)) between 1 and 200),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Following the task's project keeps links attached if a task is ever moved.
  foreign key (task_id, project_id) references public.tasks (id, project_id) on update cascade on delete cascade
);
-- GitHub treats owner and repository names as case-insensitive; branch and tag names are not.
create unique index development_links_unique on public.development_links
  (task_id, kind, lower(repo_owner), lower(repo_name), coalesce(reference, ''));
create index development_links_project_idx on public.development_links (project_id);

create function private.prepare_development_link() returns trigger
language plpgsql security definer set search_path = '' as $$
declare parsed record;
begin
  select * into parsed from private.parse_github_url(btrim(new.url));
  if parsed.kind is null then
    raise exception 'Enter a link to a GitHub repository, issue, pull request, commit, branch or release';
  end if;
  new.url := parsed.canonical;
  new.kind := parsed.kind;
  new.repo_owner := parsed.repo_owner;
  new.repo_name := parsed.repo_name;
  new.reference := parsed.reference;
  new.title := nullif(btrim(new.title), '');
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtextextended(new.task_id::text, 3));
    if (select count(*) from public.development_links where task_id = new.task_id) >= 100 then
      raise exception 'A task can hold up to 100 development links';
    end if;
  end if;
  return new;
end $$;
create trigger prepare_development_link before insert or update of url, title on public.development_links
  for each row execute function private.prepare_development_link();
create trigger touch_updated_at before update on public.development_links
  for each row execute function private.touch_updated_at();

create function private.log_development_link() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  link public.development_links;
  t public.tasks;
begin
  if tg_op = 'DELETE' then link := old; else link := new; end if;
  select * into t from public.tasks where id = link.task_id;
  -- Links removed because their task was deleted leave no separate trace.
  if not found then return null; end if;
  perform private.log_activity(link.project_id, link.task_id,
    case when tg_op = 'DELETE' then 'link.removed' else 'link.added' end,
    private.task_details(t) || jsonb_build_object('link', link.repo_owner || '/' || link.repo_name ||
      case when link.kind in ('issue', 'pull_request') then '#' || link.reference
        when link.kind = 'commit' then '@' || left(link.reference, 7)
        when link.kind in ('branch', 'release') then ' ' || link.reference
        else '' end));
  return null;
end $$;
create trigger log_development_link after insert or delete on public.development_links
  for each row execute function private.log_development_link();

alter table public.development_links enable row level security;
revoke all on public.development_links from anon, authenticated;
grant select, delete on public.development_links to authenticated;
grant insert (task_id, project_id, url, title) on public.development_links to authenticated;
grant update (url, title) on public.development_links to authenticated;
grant all on public.development_links to service_role;
create policy development_links_select on public.development_links for select to authenticated
  using (project_id in (select private.viewable_project_ids()));
create policy development_links_insert on public.development_links for insert to authenticated
  with check (private.can_edit_project(project_id));
create policy development_links_update on public.development_links for update to authenticated
  using (private.can_edit_project(project_id)) with check (private.can_edit_project(project_id));
create policy development_links_delete on public.development_links for delete to authenticated
  using (private.can_edit_project(project_id));

-- Repositories attached to a project. -------------------------------------------------------------------------
create table public.project_repositories (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  url text not null check (char_length(url) <= 500),
  repo_owner text not null,
  repo_name text not null,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index project_repositories_unique on public.project_repositories
  (project_id, lower(repo_owner), lower(repo_name));

create function private.prepare_project_repository() returns trigger
language plpgsql security definer set search_path = '' as $$
declare parsed record;
begin
  select * into parsed from private.parse_github_url(btrim(new.url));
  if parsed.kind is distinct from 'repository' then
    raise exception 'Enter a GitHub repository, such as https://github.com/owner/name';
  end if;
  new.url := parsed.canonical;
  new.repo_owner := parsed.repo_owner;
  new.repo_name := parsed.repo_name;
  perform pg_advisory_xact_lock(hashtextextended(new.project_id::text, 4));
  if (select count(*) from public.project_repositories where project_id = new.project_id) >= 20 then
    raise exception 'A project can list up to 20 repositories';
  end if;
  return new;
end $$;
create trigger prepare_project_repository before insert on public.project_repositories
  for each row execute function private.prepare_project_repository();

alter table public.project_repositories enable row level security;
revoke all on public.project_repositories from anon, authenticated;
grant select, delete on public.project_repositories to authenticated;
grant insert (project_id, url) on public.project_repositories to authenticated;
grant all on public.project_repositories to service_role;
create policy project_repositories_select on public.project_repositories for select to authenticated
  using (project_id in (select private.viewable_project_ids()));
create policy project_repositories_insert on public.project_repositories for insert to authenticated
  with check (private.can_manage_project(project_id));
create policy project_repositories_delete on public.project_repositories for delete to authenticated
  using (private.can_manage_project(project_id));

revoke execute on function private.parse_github_url(text), private.prepare_development_link(),
  private.log_development_link(), private.prepare_project_repository() from public, anon, authenticated;

-- Reading: the board lists the project's repositories and a task lists its links. ------------------------------
create or replace function public.get_board(p_project uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with assignees as (
    select task_id, jsonb_agg(user_id order by created_at) as ids
    from public.task_assignees where project_id = p_project group by task_id
  ), task_label_ids as (
    select task_id, jsonb_agg(label_id) as ids
    from public.task_labels where project_id = p_project group by task_id
  ), checklist as (
    select task_id, count(*) as total, count(*) filter (where is_done) as done
    from public.checklist_items where project_id = p_project group by task_id
  ), comment_totals as (
    select task_id, count(*) as total from public.comments where project_id = p_project group by task_id
  ), attachment_totals as (
    select task_id, count(*) as total from public.attachments where project_id = p_project group by task_id
  ), blockers as (
    select d.blocked_task_id as task_id, count(*) as total
    from public.task_dependencies d
    join public.tasks b on b.id = d.blocking_task_id
    where d.project_id = p_project and b.completed_at is null and b.archived_at is null
    group by d.blocked_task_id
  ), cards as (
    select jsonb_agg(jsonb_build_object(
      'id', t.id, 'project_id', t.project_id, 'number', t.number, 'title', t.title, 'column_id', t.column_id,
      'position', t.position, 'priority', t.priority, 'type', t.type, 'reporter_id', t.reporter_id,
      'start_date', t.start_date, 'due_date', t.due_date, 'estimate_hours', t.estimate_hours,
      'story_points', t.story_points, 'sprint_id', t.sprint_id, 'parent_task_id', t.parent_task_id,
      'completed_at', t.completed_at, 'archived_at', t.archived_at, 'version', t.version,
      'created_at', t.created_at, 'updated_at', t.updated_at,
      'assignee_ids', coalesce(a.ids, '[]'),
      'label_ids', coalesce(l.ids, '[]'),
      'checklist_total', coalesce(c.total, 0),
      'checklist_done', coalesce(c.done, 0),
      'comment_count', coalesce(m.total, 0),
      'attachment_count', coalesce(f.total, 0),
      'blocked_by', coalesce(b.total, 0)
    ) order by t.position, t.id) as list
    from public.tasks t
    left join assignees a on a.task_id = t.id
    left join task_label_ids l on l.task_id = t.id
    left join checklist c on c.task_id = t.id
    left join comment_totals m on m.task_id = t.id
    left join attachment_totals f on f.task_id = t.id
    left join blockers b on b.task_id = t.id
    where t.project_id = p_project and t.archived_at is null
  )
  select jsonb_build_object(
    'project', to_jsonb(p) - 'task_counter',
    'can_edit', private.can_edit_project(p.id),
    'can_manage', private.can_manage_project(p.id),
    'columns', coalesce((select jsonb_agg(to_jsonb(c) order by c.position, c.id) from public.board_columns c where c.project_id = p.id), '[]'),
    'tasks', coalesce((select list from cards), '[]'),
    'labels', coalesce((select jsonb_agg(to_jsonb(l) order by lower(l.name)) from public.labels l where l.project_id = p.id), '[]'),
    'sprints', coalesce((select jsonb_agg(to_jsonb(s) order by s.created_at) from public.sprints s where s.project_id = p.id), '[]'),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', m.user_id, 'role', m.role, 'full_name', pr.full_name,
        'avatar_path', pr.avatar_path, 'email', pr.email,
        'explicit', exists (select 1 from public.project_members pm where pm.project_id = p.id and pm.user_id = m.user_id)) order by pr.full_name)
      from public.workspace_members m join public.profiles pr on pr.id = m.user_id
      where m.workspace_id = p.workspace_id and (p.visibility = 'workspace' or m.role in ('owner', 'admin')
        or exists (select 1 from public.project_members pm where pm.project_id = p.id and pm.user_id = m.user_id))
    ), '[]'),
    'repositories', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'url', r.url, 'repo_owner', r.repo_owner,
        'repo_name', r.repo_name) order by lower(r.repo_owner), lower(r.repo_name))
      from public.project_repositories r where r.project_id = p.id), '[]')
  )
  from public.projects p where p.id = p_project;
$$;

create or replace function public.get_task(p_task uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.task_card(t) || jsonb_build_object(
    'description', t.description, 'content_version', t.content_version, 'created_by', t.created_by,
    'checklist', coalesce((select jsonb_agg(to_jsonb(c) order by c.position, c.created_at) from public.checklist_items c where c.task_id = t.id), '[]'),
    'comments', coalesce((select jsonb_agg(to_jsonb(c) order by c.created_at) from public.comments c where c.task_id = t.id), '[]'),
    'attachments', coalesce((select jsonb_agg(to_jsonb(f) order by f.created_at) from public.attachments f where f.task_id = t.id), '[]'),
    'dependencies', coalesce((select jsonb_agg(jsonb_build_object('blocking_task_id', d.blocking_task_id, 'blocked_task_id', d.blocked_task_id))
      from public.task_dependencies d where d.blocking_task_id = t.id or d.blocked_task_id = t.id), '[]'),
    'activity', coalesce((select jsonb_agg(to_jsonb(a) order by a.created_at desc) from (
      select * from public.activity_logs where task_id = t.id order by created_at desc limit 40) a), '[]'),
    'recurrence', (select jsonb_build_object('frequency', r.frequency, 'timezone', r.timezone, 'next_task_id', r.next_task_id,
      'spent', r.generated_at is not null)
      from public.task_recurrences r where r.task_id = t.id),
    'development_links', coalesce((select jsonb_agg(to_jsonb(l) order by l.created_at, l.id)
      from public.development_links l where l.task_id = t.id), '[]')
  )
  from public.tasks t where t.id = p_task;
$$;
