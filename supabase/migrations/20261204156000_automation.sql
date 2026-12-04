-- Lightweight automation: "when this happens to a task, do that". Additive.
-- Rules run inside the database, with the authority of the manager who last saved them. A change made by a rule
-- never starts another rule, so rules cannot loop. A rule that fails is recorded and never undoes the
-- change that started it.

create table public.automation_rules (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  enabled boolean not null default true,
  trigger_type text not null check (trigger_type in
    ('task_created', 'status_changed', 'priority_changed', 'assignee_changed', 'due_date_reached')),
  -- Optional narrowing: {"column": id}, {"priority": "urgent"} or {"user": id}, depending on the trigger.
  trigger_config jsonb not null default '{}',
  actions jsonb not null,
  -- Which calendar decides that a due date has arrived.
  timezone text not null default 'UTC',
  enabled_at timestamptz not null default now(),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, project_id)
);
create index automation_rules_active_idx on public.automation_rules (project_id, trigger_type) where enabled;

create table public.automation_runs (
  id bigint generated always as identity primary key,
  rule_id uuid not null,
  project_id uuid not null,
  task_id uuid references public.tasks (id) on delete set null,
  status text not null check (status in ('success', 'skipped', 'failed')),
  detail text not null default '' check (char_length(detail) <= 500),
  created_at timestamptz not null default now(),
  foreign key (rule_id, project_id) references public.automation_rules (id, project_id) on delete cascade
);
create index automation_runs_rule_idx on public.automation_runs (rule_id, id desc);
create index automation_runs_project_idx on public.automation_runs (project_id, id desc);
create index automation_runs_task_idx on public.automation_runs (task_id);

-- One due date fires a rule once, however often the schedule runs. Moving the due date arms it again.
create table private.automation_due_log (
  rule_id uuid not null references public.automation_rules (id) on delete cascade,
  task_id uuid not null references public.tasks (id) on delete cascade,
  due_date date not null,
  primary key (rule_id, task_id, due_date)
);
revoke all on private.automation_due_log from public, anon, authenticated;

create function private.user_can_manage_project(pid uuid, uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.projects p
    join public.workspaces w on w.id = p.workspace_id
    join public.workspace_members m on m.workspace_id = p.workspace_id and m.user_id = uid
    where p.id = pid and p.archived_at is null and w.archived_at is null
      and (m.role in ('owner', 'admin') or (m.role = 'member' and p.owner_id = uid))
  );
$$;

create function private.prepare_automation_rule() returns trigger
language plpgsql security definer set search_path = '' as $$
declare action jsonb; allowed text[]; key text; target uuid; kind text; normalized jsonb := '[]';
begin
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtextextended(new.project_id::text, 5));
    if (select count(*) from public.automation_rules where project_id = new.project_id) >= 20 then
      raise exception 'A project can have up to 20 rules';
    end if;
  end if;
  new.name := btrim(new.name);
  if not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = new.timezone) then
    raise exception 'Unknown time zone';
  end if;

  if jsonb_typeof(new.trigger_config) <> 'object' then raise exception 'That condition is not valid'; end if;
  allowed := case new.trigger_type
    when 'task_created' then array['column', 'priority']
    when 'status_changed' then array['column']
    when 'priority_changed' then array['priority']
    when 'assignee_changed' then array['user']
    else array[]::text[] end;
  for key in select jsonb_object_keys(new.trigger_config) loop
    if not key = any (allowed) or new.trigger_config ->> key is null then
      raise exception 'That condition does not fit this trigger';
    end if;
    if key = 'priority' then perform (new.trigger_config ->> key)::public.task_priority;
    else
      target := private.to_uuid(new.trigger_config ->> key);
      if target is null then raise exception 'That condition is not valid'; end if;
      if key = 'column' and not exists (select 1 from public.board_columns where id = target and project_id = new.project_id) then
        raise exception 'Column not found';
      end if;
      if key = 'user' and not private.user_can_view_project(new.project_id, target) then
        raise exception 'That person cannot access this project';
      end if;
    end if;
  end loop;

  if jsonb_typeof(new.actions) <> 'array' then
    raise exception 'A rule needs between 1 and 5 actions';
  end if;
  if jsonb_array_length(new.actions) not between 1 and 5 then
    raise exception 'A rule needs between 1 and 5 actions';
  end if;
  for action in select value from jsonb_array_elements(new.actions) loop
    kind := action ->> 'type';
    case kind
      when 'move' then
        target := private.to_uuid(action ->> 'column');
        if not exists (select 1 from public.board_columns
            where id = target and project_id = new.project_id) then
          raise exception 'Choose a column for the move';
        end if;
        action := jsonb_build_object('type', kind, 'column', target);
      when 'priority' then
        if action ->> 'priority' is null then raise exception 'Choose a priority'; end if;
        action := jsonb_build_object('type', kind, 'priority', (action ->> 'priority')::public.task_priority);
      when 'assign' then
        target := private.to_uuid(action ->> 'user');
        if target is null or not private.user_can_view_project(new.project_id, target) then
          raise exception 'That person cannot access this project';
        end if;
        action := jsonb_build_object('type', kind, 'user', target);
      when 'add_label', 'remove_label' then
        target := private.to_uuid(action ->> 'label');
        if not exists (select 1 from public.labels
            where id = target and project_id = new.project_id) then
          raise exception 'Choose a label';
        end if;
        action := jsonb_build_object('type', kind, 'label', target);
      when 'notify' then
        target := null;
        if coalesce(action ->> 'to', '') not in ('assignees', 'reporter', 'owner') then
          target := private.to_uuid(action ->> 'to');
          if target is null or not private.user_can_view_project(new.project_id, target) then
            raise exception 'Choose who to notify';
          end if;
        end if;
        if char_length(coalesce(action ->> 'message', '')) > 200 then raise exception 'Keep the message under 200 characters'; end if;
        action := jsonb_build_object('type', kind, 'to', coalesce(target::text, action ->> 'to'),
          'message', coalesce(action ->> 'message', ''));
      else
        raise exception 'Unknown action';
    end case;
    if normalized @> jsonb_build_array(action) then raise exception 'An action appears twice'; end if;
    normalized := normalized || jsonb_build_array(action);
  end loop;
  new.actions := normalized;

  -- Whoever saves a rule becomes responsible for what it does. Switching one off changes nothing else.
  if tg_op = 'UPDATE' then
    if new.enabled and (not old.enabled or new.trigger_type <> old.trigger_type or new.timezone <> old.timezone) then
      new.enabled_at := now();
    end if;
    new.updated_at := now();
  end if;
  if auth.uid() is not null then new.created_by := auth.uid(); end if;
  return new;
end $$;
-- Clearing created_by when a profile is removed must not run the validation.
create trigger prepare_automation_rule
  before insert or update of name, enabled, trigger_type, trigger_config, actions, timezone on public.automation_rules
  for each row execute function private.prepare_automation_rule();

create function private.apply_automation(r public.automation_rules, p_task uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.tasks; action jsonb; outcome text := 'skipped'; note text := ''; changed integer; done integer := 0;
  ws uuid; target uuid; person uuid; people uuid[];
  previous_skip text := coalesce(current_setting('app.skip_automation', true), '');
begin
  -- Once per rule and task within one change, however many rows that change touched.
  if exists (select 1 from public.automation_runs where rule_id = r.id and task_id = p_task and created_at = now()) then
    return;
  end if;
  if r.created_by is null or not private.user_can_manage_project(r.project_id, r.created_by) then
    note := 'The person who saved this rule can no longer manage the project. Save it again to resume.';
  else
    perform set_config('app.skip_automation', 'on', true);
    begin
      for action in select value from jsonb_array_elements(r.actions) loop
        select * into t from public.tasks where id = p_task and project_id = r.project_id for update;
        exit when not found;
        changed := 0;
        case action ->> 'type'
          when 'move' then
            target := (action ->> 'column')::uuid;
            if not exists (select 1 from public.board_columns where id = target and project_id = r.project_id) then
              raise exception 'The column in this rule no longer exists';
            end if;
            update public.tasks set column_id = target,
              position = coalesce((select max(x.position) from public.tasks x where x.column_id = target), 0) + 1024
              where id = t.id and column_id <> target;
            get diagnostics changed = row_count;
          when 'priority' then
            update public.tasks set priority = (action ->> 'priority')::public.task_priority
              where id = t.id and priority <> (action ->> 'priority')::public.task_priority;
            get diagnostics changed = row_count;
          when 'assign' then
            target := (action ->> 'user')::uuid;
            if not private.user_can_view_project(r.project_id, target) then
              raise exception 'The person in this rule can no longer access the project';
            end if;
            insert into public.task_assignees (task_id, project_id, user_id) values (t.id, r.project_id, target)
              on conflict do nothing;
            get diagnostics changed = row_count;
          when 'add_label' then
            target := (action ->> 'label')::uuid;
            if not exists (select 1 from public.labels where id = target and project_id = r.project_id) then
              raise exception 'The label in this rule no longer exists';
            end if;
            insert into public.task_labels (task_id, project_id, label_id) values (t.id, r.project_id, target)
              on conflict do nothing;
            get diagnostics changed = row_count;
          when 'remove_label' then
            delete from public.task_labels where task_id = t.id and label_id = (action ->> 'label')::uuid;
            get diagnostics changed = row_count;
          when 'notify' then
            select workspace_id into ws from public.projects where id = r.project_id;
            if action ->> 'to' = 'assignees' then
              select coalesce(array_agg(user_id), '{}') into people from public.task_assignees where task_id = t.id;
            elsif action ->> 'to' = 'reporter' then
              people := array_remove(array[t.reporter_id], null);
            elsif action ->> 'to' = 'owner' then
              select array_remove(array[owner_id], null) into people from public.projects where id = r.project_id;
            else
              people := array[(action ->> 'to')::uuid];
            end if;
            -- notify() leaves out the person who made the change and anyone without access.
            foreach person in array people loop
              continue when person is null or person = auth.uid()
                or not private.user_can_view_project(r.project_id, person);
              perform private.notify(person, 'automation', ws, r.project_id, t.id,
                private.task_details(t) || jsonb_build_object('rule', r.name, 'message', coalesce(action ->> 'message', '')),
                'automation:' || r.id || ':' || t.id || ':' || person || ':' || extract(epoch from now()) || ':'
                  || hashtextextended(coalesce(action ->> 'message', ''), 0));
              changed := changed + 1;
            end loop;
        end case;
        done := done + changed;
      end loop;
      outcome := case when done > 0 then 'success' else 'skipped' end;
      if done = 0 then note := 'Nothing needed changing'; end if;
    exception when others then
      outcome := 'failed';
      done := 0;
      note := case when sqlstate = 'P0001' then left(sqlerrm, 500) else 'An action could not be completed' end;
    end;
    perform set_config('app.skip_automation', previous_skip, true);
  end if;

  insert into public.automation_runs (rule_id, project_id, task_id, status, detail)
    select r.id, r.project_id, p_task, outcome, note where exists (select 1 from public.tasks where id = p_task);
  delete from public.automation_runs where rule_id = r.id and id <= (
    select id from public.automation_runs where rule_id = r.id order by id desc offset 200 limit 1);
  if outcome = 'success' then
    select * into t from public.tasks where id = p_task;
    perform private.log_activity(r.project_id, p_task, 'automation.ran',
      private.task_details(t) || jsonb_build_object('rule', r.name));
  end if;
end $$;

create function private.run_automations(p_task uuid, p_trigger text, p_event jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.tasks; r public.automation_rules;
begin
  for r in
    select a.* from public.automation_rules a join public.tasks x on x.project_id = a.project_id
    where x.id = p_task and a.enabled and a.trigger_type = p_trigger order by a.created_at, a.id
  loop
    -- Read again for every rule: the one before may have changed the task.
    select * into t from public.tasks where id = p_task;
    exit when not found or t.archived_at is not null;
    if r.trigger_config ? 'column' and (r.trigger_config ->> 'column')::uuid <> t.column_id then continue; end if;
    if r.trigger_config ? 'priority' and r.trigger_config ->> 'priority' <> t.priority::text then continue; end if;
    if r.trigger_config ? 'user' and not (coalesce((p_event ->> 'added')::boolean, false)
        and p_event ->> 'user' = r.trigger_config ->> 'user') then continue; end if;
    perform private.apply_automation(r, p_task);
  end loop;
end $$;

create function private.automate_task() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform private.run_automations(new.id, 'task_created', '{}');
  else
    -- A value that has already been changed again is no longer news.
    if new.column_id <> old.column_id
       and exists (select 1 from public.tasks where id = new.id and column_id = new.column_id) then
      perform private.run_automations(new.id, 'status_changed', '{}');
    end if;
    if new.priority <> old.priority
       and exists (select 1 from public.tasks where id = new.id and priority = new.priority) then
      perform private.run_automations(new.id, 'priority_changed', '{}');
    end if;
  end if;
  return null;
end $$;

create function private.automate_assignment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare row_data public.task_assignees := case when tg_op = 'DELETE' then old else new end; born timestamptz;
begin
  select created_at into born from public.tasks where id = row_data.task_id;
  -- People named while the task is being created are part of creating it.
  if born is null or born = now() then return null; end if;
  perform private.run_automations(row_data.task_id, 'assignee_changed',
    jsonb_build_object('user', row_data.user_id, 'added', tg_op = 'INSERT'));
  return null;
end $$;

-- Deferred to the end of the transaction, so a rule sees the finished change and never collides with it.
-- The WHEN clause is evaluated at once, which is what keeps a rule's own changes from queueing rules.
create constraint trigger automate_new_task after insert on public.tasks
  deferrable initially deferred for each row
  when (coalesce(current_setting('app.skip_automation', true), '') <> 'on')
  execute function private.automate_task();
create constraint trigger automate_task_change after update of column_id, priority on public.tasks
  deferrable initially deferred for each row
  when (old.project_id = new.project_id
    and (old.column_id is distinct from new.column_id or old.priority is distinct from new.priority)
    and coalesce(current_setting('app.skip_automation', true), '') <> 'on')
  execute function private.automate_task();
create constraint trigger automate_assignment after insert or delete on public.task_assignees
  deferrable initially deferred for each row
  when (coalesce(current_setting('app.skip_automation', true), '') <> 'on')
  execute function private.automate_assignment();

-- Rules that wait for a date. Run by the database schedule or the maintenance job.
create function public.run_due_automations() returns integer
language plpgsql security definer set search_path = '' as $$
declare item record; r public.automation_rules; t public.tasks; total integer := 0;
begin
  for item in
    select a.id as rule, t.id as task, t.due_date
    from public.automation_rules a
    join public.projects p on p.id = a.project_id and p.archived_at is null
    join public.tasks t on t.project_id = a.project_id
    where a.enabled and a.trigger_type = 'due_date_reached'
      and t.archived_at is null and t.completed_at is null
      and t.due_date <= (now() at time zone a.timezone)::date
      -- Switching a rule on does not reach back to tasks that were already overdue.
      and t.due_date >= (a.enabled_at at time zone a.timezone)::date
      and not exists (select 1 from private.automation_due_log d
        where d.rule_id = a.id and d.task_id = t.id and d.due_date = t.due_date)
    order by t.due_date, t.id
    limit 500
  loop
    select * into r from public.automation_rules where id = item.rule and enabled and trigger_type = 'due_date_reached';
    continue when not found;
    select * into t from public.tasks where id = item.task and project_id = r.project_id
      and archived_at is null and completed_at is null and due_date = item.due_date
      for update skip locked;
    continue when not found;
    continue when t.due_date > (now() at time zone r.timezone)::date
      or t.due_date < (r.enabled_at at time zone r.timezone)::date;
    insert into private.automation_due_log (rule_id, task_id, due_date) values (item.rule, item.task, item.due_date)
      on conflict do nothing;
    continue when not found;
    perform private.apply_automation(r, item.task);
    total := total + 1;
  end loop;
  return total;
end $$;

alter table public.automation_rules enable row level security;
alter table public.automation_runs enable row level security;
revoke all on public.automation_rules, public.automation_runs from anon, authenticated;
grant select, delete on public.automation_rules to authenticated;
grant insert (project_id, name, enabled, trigger_type, trigger_config, actions, timezone) on public.automation_rules to authenticated;
grant update (name, enabled, trigger_type, trigger_config, actions, timezone) on public.automation_rules to authenticated;
grant select on public.automation_runs to authenticated;
grant all on public.automation_rules, public.automation_runs to service_role;
create policy automation_rules_select on public.automation_rules for select to authenticated
  using (project_id in (select private.viewable_project_ids()));
create policy automation_rules_insert on public.automation_rules for insert to authenticated
  with check (private.can_manage_project(project_id) and private.can_edit_project(project_id));
create policy automation_rules_update on public.automation_rules for update to authenticated
  using (private.can_manage_project(project_id) and private.can_edit_project(project_id))
  with check (private.can_manage_project(project_id) and private.can_edit_project(project_id));
create policy automation_rules_delete on public.automation_rules for delete to authenticated
  using (private.can_manage_project(project_id) and private.can_edit_project(project_id));
create policy automation_runs_select on public.automation_runs for select to authenticated
  using (project_id in (select private.viewable_project_ids()));

revoke execute on function private.user_can_manage_project(uuid, uuid), private.prepare_automation_rule(),
  private.apply_automation(public.automation_rules, uuid), private.run_automations(uuid, text, jsonb),
  private.automate_task(), private.automate_assignment() from public, anon, authenticated;
revoke execute on function public.run_due_automations() from public, anon, authenticated;
grant execute on function public.run_due_automations() to service_role;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('stackboard-due-automations', '*/15 * * * *', 'select public.run_due_automations()');
  end if;
end $$;
