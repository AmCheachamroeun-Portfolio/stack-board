-- Integrity triggers, activity history, sprint history and notifications.

create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['profiles', 'workspaces', 'workspace_members', 'workspace_invitations', 'projects',
    'board_columns', 'sprints', 'labels', 'checklist_items', 'comments', 'notification_preferences', 'user_preferences'] loop
    execute format('create trigger touch_updated_at before update on public.%I for each row execute function private.touch_updated_at()', t);
  end loop;
end $$;

-- New accounts get a profile, preferences and a personal workspace.
create function private.slugify(value text) returns text
language sql volatile set search_path = '' as $$
  select coalesce(nullif(left(trim(both '-' from regexp_replace(lower(value), '[^a-z0-9]+', '-', 'g')), 32), ''), 'workspace')
    || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
$$;

create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  display text := left(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(btrim(new.raw_user_meta_data ->> 'name'), ''), split_part(new.email, '@', 1), 'New user'), 80);
  ws uuid;
begin
  insert into public.profiles (id, email, full_name) values (new.id, lower(coalesce(new.email, '')), display);
  insert into public.notification_preferences (user_id) values (new.id);
  insert into public.workspaces (name, slug, is_personal, created_by)
    values (left(split_part(display, ' ', 1), 40) || '’s workspace', private.slugify(display), true, new.id)
    returning id into ws;
  insert into public.workspace_members (workspace_id, user_id, role) values (ws, new.id, 'owner');
  insert into public.user_preferences (user_id, last_workspace_id) values (new.id, ws);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function private.handle_new_user();

create function private.handle_user_email_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = lower(coalesce(new.email, '')) where id = new.id;
  return new;
end $$;
create trigger on_auth_user_email_changed after update of email on auth.users
  for each row when (old.email is distinct from new.email) execute function private.handle_user_email_change();

-- A surviving workspace must always have an owner. Deferred so ownership can be swapped in one transaction.
create function private.require_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.workspaces where id = old.workspace_id)
     and not exists (select 1 from public.workspace_members where workspace_id = old.workspace_id and role = 'owner') then
    raise exception 'A workspace must keep an owner' using errcode = 'P0001';
  end if;
  return null;
end $$;
create constraint trigger workspace_requires_owner after update or delete on public.workspace_members
  deferrable initially deferred for each row execute function private.require_owner();

create function private.unassign_removed_member() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.task_assignees a using public.projects p
    where a.project_id = p.id and p.workspace_id = old.workspace_id and a.user_id = old.user_id;
  delete from public.project_favorites f using public.projects p
    where f.project_id = p.id and p.workspace_id = old.workspace_id and f.user_id = old.user_id;
  return old;
end $$;
create trigger unassign_removed_member after delete on public.workspace_members
  for each row execute function private.unassign_removed_member();

create function private.unassign_removed_project_member() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.task_assignees
    where project_id = old.project_id and user_id = old.user_id
    and not private.user_can_view_project(old.project_id, old.user_id);
  return old;
end $$;
create trigger unassign_removed_project_member after delete on public.project_members
  for each row execute function private.unassign_removed_project_member();

create function private.check_project_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.owner_id is not null and private.role_in(new.workspace_id, new.owner_id) is null then
    raise exception 'The project owner must belong to the workspace';
  end if;
  return new;
end $$;
create trigger check_project_owner before insert or update of owner_id on public.projects
  for each row execute function private.check_project_owner();

create function private.check_assignee() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not private.user_can_view_project(new.project_id, new.user_id) then
    raise exception 'That person cannot access this project';
  end if;
  return new;
end $$;
create trigger check_assignee before insert on public.task_assignees
  for each row execute function private.check_assignee();

create function private.check_dependency_cycle() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.project_id::text, 1));
  if exists (
    with recursive downstream(id) as (
      select new.blocked_task_id
      union
      select d.blocked_task_id from public.task_dependencies d join downstream s on d.blocking_task_id = s.id
    )
    select 1 from downstream where id = new.blocking_task_id
  ) then
    raise exception 'This dependency would create a cycle';
  end if;
  return new;
end $$;
create trigger check_dependency_cycle before insert on public.task_dependencies
  for each row execute function private.check_dependency_cycle();

create function private.prepare_task_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.parent_task_id is not null and new.parent_task_id is distinct from old.parent_task_id then
    perform pg_advisory_xact_lock(hashtextextended(new.project_id::text, 2));
    if exists (
      with recursive ancestors(id, parent) as (
        select t.id, t.parent_task_id from public.tasks t where t.id = new.parent_task_id
        union
        select t.id, t.parent_task_id from public.tasks t join ancestors a on t.id = a.parent
      )
      select 1 from ancestors where id = new.id
    ) then
      raise exception 'A task cannot be nested under its own subtask';
    end if;
  end if;
  if new.column_id is distinct from old.column_id then
    if (select category from public.board_columns where id = new.column_id) = 'completed' then
      new.completed_at := coalesce(old.completed_at, now());
    else
      new.completed_at := null;
    end if;
  end if;
  if new.title is distinct from old.title or new.description is distinct from old.description then
    new.content_version := old.content_version + 1;
  end if;
  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end $$;
create trigger prepare_task_update before update on public.tasks
  for each row execute function private.prepare_task_update();

create function private.sync_column_completion() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.tasks set completed_at = case when new.category = 'completed' then coalesce(completed_at, now()) end
    where column_id = new.id;
  return new;
end $$;
create trigger sync_column_completion after update of category on public.board_columns
  for each row when (old.category is distinct from new.category) execute function private.sync_column_completion();

-- Sprint history ------------------------------------------------------------
create function private.add_sprint_event(sid uuid, pid uuid, points integer, done boolean, sign integer) returns void
language sql security definer set search_path = '' as $$
  insert into public.sprint_events (sprint_id, project_id, scope_points, done_points, scope_count, done_count)
  select sid, pid, sign * coalesce(points, 0), case when done then sign * coalesce(points, 0) else 0 end,
    sign, case when done then sign else 0 end
  from public.sprints s where s.id = sid and s.status <> 'completed';
$$;

create function private.record_sprint_history() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  had boolean := tg_op <> 'INSERT' and old.sprint_id is not null and old.archived_at is null;
  has boolean := tg_op <> 'DELETE' and new.sprint_id is not null and new.archived_at is null;
begin
  if tg_op = 'UPDATE' and had = has and new.sprint_id is not distinct from old.sprint_id
     and new.story_points is not distinct from old.story_points
     and (new.completed_at is null) = (old.completed_at is null) then
    return null;
  end if;
  if had and exists (select 1 from public.projects where id = old.project_id) then
    perform private.add_sprint_event(old.sprint_id, old.project_id, old.story_points, old.completed_at is not null, -1);
  end if;
  if has then
    perform private.add_sprint_event(new.sprint_id, new.project_id, new.story_points, new.completed_at is not null, 1);
  end if;
  return null;
end $$;
create trigger record_sprint_history after insert or update or delete on public.tasks
  for each row execute function private.record_sprint_history();

-- Activity and notifications ---------------------------------------------------
create function private.log_activity(pid uuid, tid uuid, act text, details jsonb default '{}') returns void
language sql security definer set search_path = '' as $$
  insert into public.activity_logs (workspace_id, project_id, task_id, actor_id, action, meta)
  select p.workspace_id, p.id, tid, (select id from public.profiles where id = auth.uid()), act, details
  from public.projects p join public.workspaces w on w.id = p.workspace_id where p.id = pid;
$$;

create function private.notify(recipient uuid, kind public.notification_type, ws uuid, pid uuid, tid uuid,
  details jsonb, dedupe text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare prefs public.notification_preferences;
begin
  if recipient is null or recipient = auth.uid() then return; end if;
  if pid is not null and not private.user_can_view_project(pid, recipient) then return; end if;
  select * into prefs from public.notification_preferences where user_id = recipient;
  if found and not (case kind
      when 'task_assigned' then prefs.task_assigned
      when 'task_mentioned' then prefs.task_mentioned
      when 'comment_added' then prefs.comment_added
      when 'status_changed' then prefs.status_changed
      when 'deadline_upcoming' then prefs.deadlines
      when 'task_overdue' then prefs.deadlines
      when 'sprint_update' then prefs.sprint_updates
      else true end) then
    return;
  end if;
  insert into public.notifications (user_id, workspace_id, project_id, task_id, actor_id, type, data, dedupe_key)
  values (recipient, ws, pid, tid, (select id from public.profiles where id = auth.uid()), kind,
    details || jsonb_strip_nulls(jsonb_build_object('actor', (select full_name from public.profiles where id = auth.uid()))),
    dedupe)
  on conflict (user_id, dedupe_key) do update
    set data = excluded.data, actor_id = excluded.actor_id, read_at = null, created_at = now()
    where excluded.type = 'status_changed';
end $$;

create function private.task_details(t public.tasks) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('title', t.title, 'number', t.number, 'key', p.key, 'project', p.name)
  from public.projects p where p.id = t.project_id;
$$;

create function private.on_task_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  details jsonb;
  ws uuid;
  col text;
  person uuid;
  changed text[] := '{}';
begin
  if tg_op = 'INSERT' then
    perform private.log_activity(new.project_id, new.id, 'task.created', private.task_details(new));
    return null;
  elsif tg_op = 'DELETE' then
    perform private.log_activity(old.project_id, null, 'task.deleted', private.task_details(old));
    return null;
  end if;
  details := private.task_details(new);
  if new.column_id is distinct from old.column_id then
    select name into col from public.board_columns where id = new.column_id;
    details := details || jsonb_build_object('column', col);
    perform private.log_activity(new.project_id, new.id, 'task.moved', details);
    select workspace_id into ws from public.projects where id = new.project_id;
    for person in
      select user_id from public.task_assignees where task_id = new.id
      union select new.reporter_id
    loop
      perform private.notify(person, 'status_changed', ws, new.project_id, new.id, details,
        'status:' || new.id || ':' || to_char(now(), 'YYYYMMDDHH24'));
    end loop;
  end if;
  if new.archived_at is distinct from old.archived_at then
    perform private.log_activity(new.project_id, new.id,
      case when new.archived_at is null then 'task.restored' else 'task.archived' end, details);
  end if;
  if new.title is distinct from old.title then changed := changed || 'title'::text; end if;
  if new.description is distinct from old.description then changed := changed || 'description'::text; end if;
  if new.priority is distinct from old.priority then changed := changed || 'priority'::text; end if;
  if new.type is distinct from old.type then changed := changed || 'type'::text; end if;
  if new.due_date is distinct from old.due_date then changed := changed || 'due date'::text; end if;
  if new.start_date is distinct from old.start_date then changed := changed || 'start date'::text; end if;
  if new.story_points is distinct from old.story_points then changed := changed || 'story points'::text; end if;
  if new.sprint_id is distinct from old.sprint_id then changed := changed || 'sprint'::text; end if;
  if cardinality(changed) > 0 then
    perform private.log_activity(new.project_id, new.id, 'task.updated', details || jsonb_build_object('fields', changed));
  end if;
  return null;
end $$;
create trigger on_task_change after insert or update or delete on public.tasks
  for each row execute function private.on_task_change();

create function private.on_assignee_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  row_data public.task_assignees := case when tg_op = 'DELETE' then old else new end;
  t public.tasks;
  who text;
  ws uuid;
begin
  select * into t from public.tasks where id = row_data.task_id;
  if not found then return null; end if;
  select full_name into who from public.profiles where id = row_data.user_id;
  perform private.log_activity(t.project_id, t.id,
    case when tg_op = 'DELETE' then 'task.unassigned' else 'task.assigned' end,
    private.task_details(t) || jsonb_build_object('assignee', who));
  if tg_op = 'INSERT' then
    select workspace_id into ws from public.projects where id = t.project_id;
    perform private.notify(new.user_id, 'task_assigned', ws, t.project_id, t.id, private.task_details(t),
      'assigned:' || t.id || ':' || to_char(now(), 'YYYYMMDD'));
  end if;
  return null;
end $$;
create trigger on_assignee_change after insert or delete on public.task_assignees
  for each row execute function private.on_assignee_change();

create function private.on_comment_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  t public.tasks;
  ws uuid;
  details jsonb;
  mentioned uuid[];
  previous uuid[] := '{}';
  person uuid;
begin
  select * into t from public.tasks where id = new.task_id;
  select workspace_id into ws from public.projects where id = new.project_id;
  details := private.task_details(t) || jsonb_build_object('excerpt', left(new.body_text, 140));
  select coalesce(array_agg(distinct private.to_uuid(m #>> '{}')), '{}') into mentioned
    from jsonb_path_query(new.body, 'strict $.** ? (@.type == "mention").attrs.id') m;
  if tg_op = 'UPDATE' then
    select coalesce(array_agg(distinct private.to_uuid(m #>> '{}')), '{}') into previous
      from jsonb_path_query(old.body, 'strict $.** ? (@.type == "mention").attrs.id') m;
    if new.body is distinct from old.body then new.edited_at := now(); end if;
  end if;
  -- notify() silently drops anyone without access to the project.
  foreach person in array mentioned loop
    if person is not null and not person = any (previous) then
      perform private.notify(person, 'task_mentioned', ws, new.project_id, new.task_id, details, 'mention:' || new.id);
    end if;
  end loop;
  if tg_op = 'INSERT' then
    perform private.log_activity(new.project_id, new.task_id, 'comment.added', details);
    for person in
      select user_id from public.task_assignees where task_id = new.task_id
      union select t.reporter_id
      union select author_id from public.comments where id = new.parent_id
    loop
      if person is not null and not person = any (mentioned) then
        perform private.notify(person, 'comment_added', ws, new.project_id, new.task_id, details, 'comment:' || new.id);
      end if;
    end loop;
  end if;
  return new;
end $$;
create trigger on_comment_insert after insert on public.comments for each row execute function private.on_comment_change();
create trigger on_comment_update before update on public.comments for each row execute function private.on_comment_change();

create function private.on_attachment_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform private.log_activity(new.project_id, new.task_id, 'attachment.added', jsonb_build_object('file', new.file_name));
  else
    insert into public.storage_deletion_queue (bucket, path) values ('attachments', old.storage_path);
    if exists (select 1 from public.tasks where id = old.task_id) then
      perform private.log_activity(old.project_id, old.task_id, 'attachment.removed', jsonb_build_object('file', old.file_name));
    end if;
  end if;
  return null;
end $$;
create trigger on_attachment_change after insert or delete on public.attachments
  for each row execute function private.on_attachment_change();

-- Pictures of deleted workspaces and profiles are queued for removal like any other orphaned file.
create function private.queue_picture_cleanup() returns trigger
language plpgsql security definer set search_path = '' as $$
declare path text := coalesce(to_jsonb(old) ->> 'logo_path', to_jsonb(old) ->> 'avatar_path');
begin
  if path is not null then
    insert into public.storage_deletion_queue (bucket, path) values ('avatars', path);
  end if;
  return null;
end $$;
create trigger on_workspace_removed after delete on public.workspaces
  for each row execute function private.queue_picture_cleanup();
create trigger on_profile_removed after delete on public.profiles
  for each row execute function private.queue_picture_cleanup();
