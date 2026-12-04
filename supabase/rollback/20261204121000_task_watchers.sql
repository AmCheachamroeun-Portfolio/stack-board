-- Manual rollback of 20261204121000. NOT a migration: nothing runs this automatically.
-- Run it only on purpose, in the SQL editor, after taking a backup. DELETES who follows which task and the two new notification settings.
-- Afterwards record it:  pnpm exec supabase migration repair --status reverted 20261204121000 --remote
begin;

drop trigger follow_own_task on public.tasks;
drop trigger unfollow_on_departure on public.workspace_members;

create or replace function private.notify(recipient uuid, kind public.notification_type, ws uuid, pid uuid, tid uuid,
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

create or replace function private.on_task_change() returns trigger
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

create or replace function private.on_comment_change() returns trigger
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

drop function private.follow_own_task();
drop function private.unfollow_on_departure();
drop function private.task_audience(uuid);
drop table public.task_watchers;
alter table public.notification_preferences drop column auto_follow, drop column watched_updates;
-- The older app has no wording for this kind, so its entries go.
delete from public.notifications where type = 'task_updated';

commit;
