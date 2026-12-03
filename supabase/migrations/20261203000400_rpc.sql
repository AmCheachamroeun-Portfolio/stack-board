-- Transactional operations. SECURITY DEFINER functions check the caller before touching anything.

create function private.require_user() returns uuid
language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  return auth.uid();
end $$;

create function private.require(allowed boolean) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if allowed is not true then raise exception 'You do not have permission to do that' using errcode = '42501'; end if;
end $$;
grant execute on function private.require_user(), private.require(boolean) to authenticated;

-- Workspaces -------------------------------------------------------------------
create function public.create_workspace(p_name text, p_icon text default 'layers', p_color text default 'viridian')
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(); ws uuid;
begin
  if (select count(*) from public.workspace_members where user_id = uid and role = 'owner') >= 20 then
    raise exception 'You have reached the limit of 20 owned workspaces';
  end if;
  insert into public.workspaces (name, slug, icon, color, created_by)
    values (btrim(p_name), private.slugify(p_name), p_icon, p_color, uid) returning id into ws;
  insert into public.workspace_members (workspace_id, user_id, role) values (ws, uid, 'owner');
  return ws;
end $$;

create function public.set_workspace_archived(p_workspace uuid, p_archived boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require(private.role_in(p_workspace) = 'owner');
  update public.workspaces set archived_at = case when p_archived then now() end
    where id = p_workspace and not is_personal;
  if not found then raise exception 'Personal workspaces cannot be archived'; end if;
end $$;

create function public.delete_workspace(p_workspace uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require(private.role_in(p_workspace) = 'owner');
  if (select is_personal from public.workspaces where id = p_workspace) then
    raise exception 'Personal workspaces cannot be deleted';
  end if;
  delete from public.workspaces where id = p_workspace;
end $$;

create function public.change_member_role(p_workspace uuid, p_user uuid, p_role public.workspace_role)
returns void language plpgsql security definer set search_path = '' as $$
declare actor public.workspace_role := private.role_in(p_workspace); target public.workspace_role;
begin
  select role into target from public.workspace_members where workspace_id = p_workspace and user_id = p_user for update;
  perform private.require(actor in ('owner', 'admin') and p_user <> auth.uid() and target is not null
    and target <> 'owner' and p_role <> 'owner'
    and (actor = 'owner' or (target <> 'admin' and p_role <> 'admin')));
  update public.workspace_members set role = p_role where workspace_id = p_workspace and user_id = p_user;
end $$;

create function public.remove_member(p_workspace uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare actor public.workspace_role := private.role_in(p_workspace); target public.workspace_role;
begin
  select role into target from public.workspace_members where workspace_id = p_workspace and user_id = p_user for update;
  if target = 'owner' then raise exception 'Transfer ownership before leaving or removing the owner'; end if;
  perform private.require(actor is not null and target is not null
    and (p_user = auth.uid() or actor = 'owner' or (actor = 'admin' and target <> 'admin')));
  delete from public.workspace_members where workspace_id = p_workspace and user_id = p_user;
end $$;

create function public.transfer_ownership(p_workspace uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require(private.role_in(p_workspace) = 'owner' and p_user <> auth.uid()
    and private.role_in(p_workspace, p_user) is not null);
  if (select is_personal from public.workspaces where id = p_workspace) then
    raise exception 'Personal workspaces cannot change owner';
  end if;
  update public.workspace_members set role = 'admin' where workspace_id = p_workspace and user_id = auth.uid();
  update public.workspace_members set role = 'owner' where workspace_id = p_workspace and user_id = p_user;
end $$;

-- Invitations -----------------------------------------------------------------
create function private.hash_token(token text) returns text
language sql immutable set search_path = '' as $$ select encode(sha256(convert_to(token, 'UTF8')), 'hex'); $$;

create function public.create_invitation(p_workspace uuid, p_email text, p_role public.workspace_role default 'member')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor public.workspace_role := private.role_in(p_workspace);
  address text := lower(btrim(p_email));
  token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  invite uuid;
  invitee uuid;
begin
  perform private.require(actor in ('owner', 'admin') and p_role <> 'owner' and (actor = 'owner' or p_role <> 'admin'));
  if address !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a valid email address'; end if;
  if (select is_personal from public.workspaces where id = p_workspace) then
    raise exception 'Create a team workspace to invite people';
  end if;
  if exists (select 1 from public.workspace_members m join public.profiles p on p.id = m.user_id
             where m.workspace_id = p_workspace and p.email = address) then
    raise exception 'That person is already a member';
  end if;
  if (select count(*) from public.workspace_invitations
      where workspace_id = p_workspace and created_at > now() - interval '1 day') >= 50 then
    raise exception 'Daily invitation limit reached. Try again tomorrow';
  end if;
  update public.workspace_invitations set revoked_at = now()
    where workspace_id = p_workspace and email = address and accepted_at is null and declined_at is null and revoked_at is null;
  insert into public.workspace_invitations (workspace_id, email, role, token_hash, invited_by)
    values (p_workspace, address, p_role, private.hash_token(token), auth.uid()) returning id into invite;
  select id into invitee from public.profiles where email = address;
  if invitee is not null then
    perform private.notify(invitee, 'workspace_invitation', p_workspace, null, null,
      jsonb_build_object('workspace', (select name from public.workspaces where id = p_workspace), 'invitation_id', invite),
      'invite:' || invite);
  end if;
  return jsonb_build_object('id', invite, 'token', token, 'email', address);
end $$;

create function public.revoke_invitation(p_invitation uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare ws uuid;
begin
  select workspace_id into ws from public.workspace_invitations where id = p_invitation;
  perform private.require(private.is_admin(ws));
  update public.workspace_invitations set revoked_at = now()
    where id = p_invitation and accepted_at is null and revoked_at is null;
end $$;

create function private.invitation_status(i public.workspace_invitations) returns text
language sql stable set search_path = '' as $$
  select case when i.accepted_at is not null then 'accepted' when i.declined_at is not null then 'declined'
    when i.revoked_at is not null then 'revoked' when i.expires_at < now() then 'expired' else 'pending' end;
$$;

create function public.get_invitation(p_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := private.require_user(); i public.workspace_invitations; mine text;
begin
  select * into i from public.workspace_invitations where token_hash = private.hash_token(p_token);
  if not found then return null; end if;
  select email into mine from public.profiles where id = uid;
  -- Details are only revealed to the invited address.
  if mine <> i.email then return jsonb_build_object('status', 'wrong_account'); end if;
  return jsonb_build_object('id', i.id, 'status', private.invitation_status(i), 'role', i.role,
    'workspace', (select name from public.workspaces where id = i.workspace_id),
    'invited_by', (select full_name from public.profiles where id = i.invited_by));
end $$;

create function public.my_invitations()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'role', i.role, 'workspace', w.name,
    'invited_by', p.full_name, 'expires_at', i.expires_at) order by i.created_at desc), '[]')
  from public.workspace_invitations i
  join public.workspaces w on w.id = i.workspace_id
  left join public.profiles p on p.id = i.invited_by
  where i.email = (select email from public.profiles where id = auth.uid())
    and private.invitation_status(i) = 'pending';
$$;

-- Single use: the row is locked, checked against the caller's verified email, then consumed.
create function public.respond_to_invitation(p_accept boolean, p_invitation uuid default null, p_token text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(); i public.workspace_invitations; mine text;
begin
  select email into mine from auth.users where id = uid and email_confirmed_at is not null;
  select * into i from public.workspace_invitations
    where (p_token is not null and token_hash = private.hash_token(p_token)) or (p_token is null and id = p_invitation)
    for update;
  if not found or mine is null or lower(mine) <> i.email then raise exception 'This invitation is not valid for your account'; end if;
  if private.invitation_status(i) <> 'pending' then raise exception 'This invitation is no longer valid'; end if;
  if p_accept then
    insert into public.workspace_members (workspace_id, user_id, role) values (i.workspace_id, uid, i.role)
      on conflict do nothing;
    update public.workspace_invitations set accepted_at = now() where id = i.id;
  else
    update public.workspace_invitations set declined_at = now() where id = i.id;
  end if;
  update public.notifications set read_at = coalesce(read_at, now()) where user_id = uid and dedupe_key = 'invite:' || i.id;
  return i.workspace_id;
end $$;

-- Projects ----------------------------------------------------------------------
create function private.require_creator(ws uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require(private.role_in(ws) in ('owner', 'admin', 'member')
    and (select archived_at is null from public.workspaces where id = ws));
end $$;

create function public.create_project(p_workspace uuid, p_name text, p_key text, p_description text default '',
  p_icon text default 'layers', p_color text default 'viridian', p_visibility public.project_visibility default null,
  p_start_date date default null, p_due_date date default null, p_sprints boolean default false)
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(); pid uuid;
begin
  perform private.require_creator(p_workspace);
  insert into public.projects (workspace_id, name, key, description, icon, color, visibility, owner_id,
    start_date, due_date, sprints_enabled, created_by)
  values (p_workspace, btrim(p_name), upper(p_key), coalesce(p_description, ''), p_icon, p_color,
    coalesce(p_visibility, (select default_project_visibility from public.workspaces where id = p_workspace)),
    uid, p_start_date, p_due_date, p_sprints, uid)
  returning id into pid;
  insert into public.project_members (project_id, workspace_id, user_id) values (pid, p_workspace, uid);
  insert into public.board_columns (project_id, name, color, category, position) values
    (pid, 'Backlog', 'slate', 'backlog', 1024), (pid, 'To Do', 'sky', 'unstarted', 2048),
    (pid, 'In Progress', 'amber', 'started', 3072), (pid, 'In Review', 'violet', 'started', 4096),
    (pid, 'Done', 'viridian', 'completed', 5120);
  perform private.log_activity(pid, null, 'project.created', jsonb_build_object('project', btrim(p_name)));
  return pid;
end $$;

create function public.duplicate_project(p_project uuid, p_name text, p_key text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare src public.projects; pid uuid;
begin
  select * into src from public.projects where id = p_project;
  perform private.require(private.can_view_project(p_project));
  perform private.require_creator(src.workspace_id);
  pid := public.create_project(src.workspace_id, p_name, p_key, src.description, src.icon, src.color,
    src.visibility, null, null, src.sprints_enabled);
  delete from public.board_columns where project_id = pid;
  insert into public.board_columns (project_id, name, color, category, position, wip_limit)
    select pid, name, color, category, position, wip_limit from public.board_columns where project_id = p_project;
  insert into public.labels (project_id, name, color) select pid, name, color from public.labels where project_id = p_project;
  insert into public.project_members (project_id, workspace_id, user_id)
    select pid, workspace_id, user_id from public.project_members where project_id = p_project on conflict do nothing;
  -- Open tasks are copied as a template; history, comments and assignments are not.
  insert into public.tasks (project_id, number, title, description, description_text, column_id, position, priority,
    type, estimate_hours, story_points, reporter_id, created_by)
  select pid, row_number() over (order by t.number), t.title, t.description, t.description_text, n.id, t.position,
    t.priority, t.type, t.estimate_hours, t.story_points, auth.uid(), auth.uid()
  from public.tasks t
  join public.board_columns o on o.id = t.column_id
  join public.board_columns n on n.project_id = pid and n.position = o.position and n.name = o.name
  where t.project_id = p_project and t.archived_at is null and t.completed_at is null;
  update public.projects set task_counter = (select coalesce(max(number), 0) from public.tasks where project_id = pid)
    where id = pid;
  return pid;
end $$;

-- Columns -----------------------------------------------------------------------
create function private.rebalance_columns(pid uuid) returns void
language sql security definer set search_path = '' as $$
  update public.board_columns c set position = r.n * 1024
  from (select id, row_number() over (order by position, id) as n from public.board_columns where project_id = pid) r
  where c.id = r.id;
$$;

create function public.move_column(p_column uuid, p_before uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare pid uuid; upper_pos double precision; lower_pos double precision; attempt int := 0;
begin
  select project_id into pid from public.board_columns where id = p_column;
  perform private.require(private.can_manage_project(pid));
  perform 1 from public.projects where id = pid for update;
  if p_before = p_column then return; end if;
  loop
    select position into upper_pos from public.board_columns where id = p_before and project_id = pid;
    select max(position) into lower_pos from public.board_columns
      where project_id = pid and id <> p_column and (upper_pos is null or position < upper_pos);
    exit when upper_pos is null or lower_pos is null or upper_pos - lower_pos > 0.001 or attempt > 0;
    perform private.rebalance_columns(pid);
    attempt := 1;
  end loop;
  update public.board_columns set position = case
    when upper_pos is null then coalesce(lower_pos, 0) + 1024
    when lower_pos is null then upper_pos - 1024
    else (lower_pos + upper_pos) / 2 end
  where id = p_column;
end $$;

create function public.delete_column(p_column uuid, p_target uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare pid uuid; offset_pos double precision;
begin
  select project_id into pid from public.board_columns where id = p_column;
  perform private.require(private.can_manage_project(pid));
  perform 1 from public.projects where id = pid for update;
  if (select count(*) from public.board_columns where project_id = pid) <= 1 then
    raise exception 'A project needs at least one column';
  end if;
  if exists (select 1 from public.tasks where column_id = p_column) then
    if p_target is null or p_target = p_column
       or not exists (select 1 from public.board_columns where id = p_target and project_id = pid) then
      raise exception 'Choose a column to receive the tasks';
    end if;
    select coalesce(max(position), 0) into offset_pos from public.tasks where column_id = p_target;
    update public.tasks t set column_id = p_target, position = offset_pos + r.n * 1024
    from (select id, row_number() over (order by position, id) as n from public.tasks where column_id = p_column) r
    where t.id = r.id;
  end if;
  delete from public.board_columns where id = p_column;
end $$;

-- Tasks --------------------------------------------------------------------------
create function public.create_task(p_project uuid, p_title text, p_column uuid default null,
  p_priority public.task_priority default 'none', p_type public.task_type default 'task', p_due_date date default null,
  p_sprint uuid default null, p_parent uuid default null, p_assignees uuid[] default '{}')
returns public.tasks language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(); col public.board_columns; n integer; t public.tasks; person uuid;
begin
  perform private.require(private.can_edit_project(p_project));
  -- The row lock taken here serialises numbering across concurrent callers.
  update public.projects set task_counter = task_counter + 1 where id = p_project returning task_counter into n;
  if p_column is null then
    select * into col from public.board_columns where project_id = p_project order by (category = 'completed'), position limit 1;
  else
    select * into col from public.board_columns where id = p_column and project_id = p_project;
  end if;
  if col.id is null then raise exception 'Column not found'; end if;
  insert into public.tasks (project_id, number, title, column_id, position, priority, type, due_date, sprint_id,
    parent_task_id, reporter_id, created_by, completed_at)
  values (p_project, n, btrim(p_title), col.id,
    (select coalesce(max(position), 0) + 1024 from public.tasks where column_id = col.id),
    p_priority, p_type, p_due_date, p_sprint, p_parent, uid, uid, case when col.category = 'completed' then now() end)
  returning * into t;
  foreach person in array coalesce(p_assignees, '{}') loop
    insert into public.task_assignees (task_id, project_id, user_id) values (t.id, p_project, person) on conflict do nothing;
  end loop;
  return t;
end $$;

create function private.rebalance_tasks(col uuid) returns void
language sql security definer set search_path = '' as $$
  update public.tasks t set position = r.n * 1024
  from (select id, row_number() over (order by position, id) as n from public.tasks where column_id = col) r
  where t.id = r.id;
$$;

-- Clients describe intent ("place before X"); the server computes the rank under a column lock,
-- so concurrent moves cannot collide.
create function public.move_task(p_task uuid, p_column uuid, p_before uuid default null)
returns public.tasks language plpgsql security definer set search_path = '' as $$
declare t public.tasks; upper_pos double precision; lower_pos double precision; attempt int := 0;
begin
  select * into t from public.tasks where id = p_task;
  perform private.require(t.id is not null and private.can_edit_project(t.project_id));
  perform 1 from public.board_columns where id = p_column and project_id = t.project_id for update;
  if not found then raise exception 'Column not found'; end if;
  if p_before = p_task then return t; end if;
  loop
    upper_pos := null;
    select position into upper_pos from public.tasks where id = p_before and column_id = p_column;
    select max(position) into lower_pos from public.tasks
      where column_id = p_column and id <> p_task and (upper_pos is null or position < upper_pos);
    exit when upper_pos is null or lower_pos is null or upper_pos - lower_pos > 0.001 or attempt > 0;
    perform private.rebalance_tasks(p_column);
    attempt := 1;
  end loop;
  update public.tasks set column_id = p_column, position = case
    when upper_pos is null then coalesce(lower_pos, 0) + 1024
    when lower_pos is null then upper_pos - 1024
    else (lower_pos + upper_pos) / 2 end
  where id = p_task returning * into t;
  return t;
end $$;

create function public.duplicate_task(p_task uuid)
returns public.tasks language plpgsql security definer set search_path = '' as $$
declare src public.tasks; t public.tasks;
begin
  select * into src from public.tasks where id = p_task;
  perform private.require(src.id is not null and private.can_edit_project(src.project_id));
  t := public.create_task(src.project_id, left(src.title || ' (copy)', 200), src.column_id, src.priority, src.type,
    src.due_date, src.sprint_id, src.parent_task_id);
  update public.tasks set description = src.description, description_text = src.description_text,
    start_date = src.start_date, estimate_hours = src.estimate_hours, story_points = src.story_points
    where id = t.id returning * into t;
  insert into public.task_labels (task_id, label_id, project_id) select t.id, label_id, project_id from public.task_labels where task_id = p_task;
  insert into public.checklist_items (task_id, project_id, content, position)
    select t.id, project_id, content, position from public.checklist_items where task_id = p_task;
  insert into public.task_assignees (task_id, project_id, user_id) select t.id, project_id, user_id from public.task_assignees where task_id = p_task;
  return t;
end $$;

-- All or nothing: one unauthorised task aborts the batch.
create function public.bulk_update_tasks(p_ids uuid[], p_column uuid default null, p_priority public.task_priority default null,
  p_archive boolean default null, p_assignee uuid default null, p_set_sprint boolean default false, p_sprint uuid default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare t public.tasks; total integer := 0;
begin
  if coalesce(cardinality(p_ids), 0) not between 1 and 200 then raise exception 'Select between 1 and 200 tasks'; end if;
  for t in select * from public.tasks where id = any (p_ids) order by position loop
    perform private.require(private.can_edit_project(t.project_id));
    if p_column is not null and p_column <> t.column_id then perform public.move_task(t.id, p_column); end if;
    update public.tasks set
      priority = coalesce(p_priority, priority),
      archived_at = case when p_archive is null then archived_at when p_archive then now() end,
      sprint_id = case when p_set_sprint then p_sprint else sprint_id end
    where id = t.id and (p_priority is not null or p_archive is not null or p_set_sprint);
    if p_assignee is not null then
      insert into public.task_assignees (task_id, project_id, user_id) values (t.id, t.project_id, p_assignee) on conflict do nothing;
    end if;
    total := total + 1;
  end loop;
  if total <> cardinality(p_ids) then raise exception 'Some tasks could not be found'; end if;
  return total;
end $$;

-- Sprints -------------------------------------------------------------------------
create function private.notify_sprint(s public.sprints, event text) returns void
language plpgsql security definer set search_path = '' as $$
declare person uuid; ws uuid;
begin
  select workspace_id into ws from public.projects where id = s.project_id;
  for person in
    select distinct a.user_id from public.task_assignees a join public.tasks t on t.id = a.task_id where t.sprint_id = s.id
  loop
    perform private.notify(person, 'sprint_update', ws, s.project_id, null,
      jsonb_build_object('sprint', s.name, 'event', event), 'sprint:' || s.id || ':' || event);
  end loop;
  perform private.log_activity(s.project_id, null, 'sprint.' || event, jsonb_build_object('sprint', s.name));
end $$;

create function public.start_sprint(p_sprint uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.sprints;
begin
  select * into s from public.sprints where id = p_sprint for update;
  perform private.require(s.id is not null and private.can_edit_project(s.project_id));
  if s.status <> 'planned' then raise exception 'Only planned sprints can be started'; end if;
  if exists (select 1 from public.sprints where project_id = s.project_id and status = 'active') then
    raise exception 'Complete the active sprint first';
  end if;
  update public.sprints set status = 'active', started_at = now(), start_date = coalesce(start_date, current_date),
    end_date = coalesce(end_date, greatest(coalesce(start_date, current_date), current_date) + 14)
    where id = p_sprint returning * into s;
  perform private.notify_sprint(s, 'started');
end $$;

create function public.complete_sprint(p_sprint uuid, p_move_to uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.sprints;
begin
  select * into s from public.sprints where id = p_sprint for update;
  perform private.require(s.id is not null and private.can_edit_project(s.project_id));
  if s.status <> 'active' then raise exception 'Only the active sprint can be completed'; end if;
  if p_move_to is not null and not exists (
    select 1 from public.sprints where id = p_move_to and project_id = s.project_id and status = 'planned') then
    raise exception 'Unfinished work can only move to a planned sprint or the backlog';
  end if;
  perform private.notify_sprint(s, 'completed');
  -- Freeze the totals before unfinished work leaves.
  update public.sprints set status = 'completed', completed_at = now(),
    (committed_points, completed_points, committed_count, completed_count) = (
      select coalesce(sum(story_points), 0), coalesce(sum(story_points) filter (where completed_at is not null), 0),
        count(*), count(completed_at)
      from public.tasks where sprint_id = p_sprint and archived_at is null)
    where id = p_sprint;
  update public.tasks set sprint_id = p_move_to where sprint_id = p_sprint and completed_at is null;
end $$;
