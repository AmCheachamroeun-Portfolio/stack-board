-- Task approvals: someone asks named people to approve a task; all must agree, and one refusal settles it.
-- Additive: two new tables. Every change goes through the functions below; clients cannot write the tables.

create table public.task_approvals (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null,
  project_id uuid not null,
  requested_by uuid references public.profiles (id) on delete set null,
  note text not null default '' check (char_length(note) <= 2000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  foreign key (task_id, project_id) references public.tasks (id, project_id) on update cascade on delete cascade
);
-- One open request per task. Asking again after a refusal makes a new record, so history is kept.
create unique index task_approvals_one_open on public.task_approvals (task_id) where status = 'pending';
create index task_approvals_task_idx on public.task_approvals (task_id, created_at desc);
create index task_approvals_project_idx on public.task_approvals (project_id);
create index task_approvals_project_pending_idx on public.task_approvals (project_id, created_at, id)
  where status = 'pending';
create index task_approvals_requester_idx on public.task_approvals (requested_by, created_at desc);

create table public.task_approvers (
  approval_id uuid not null references public.task_approvals (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  decision text not null default 'pending' check (decision in ('pending', 'approved', 'rejected')),
  comment text not null default '' check (char_length(comment) <= 2000),
  decided_at timestamptz,
  primary key (approval_id, user_id)
);
create index task_approvers_user_idx on public.task_approvers (user_id) where decision = 'pending';

alter table public.task_approvals enable row level security;
alter table public.task_approvers enable row level security;
revoke all on public.task_approvals, public.task_approvers from anon, authenticated;
grant select on public.task_approvals, public.task_approvers to authenticated;
grant all on public.task_approvals, public.task_approvers to service_role;
create policy task_approvals_select on public.task_approvals for select to authenticated
  using (project_id in (select private.viewable_project_ids()));
create policy task_approvers_select on public.task_approvers for select to authenticated
  using (exists (select 1 from public.task_approvals a
    where a.id = approval_id and a.project_id in (select private.viewable_project_ids())));

-- Someone may approve only while they can open the project and are more than a viewer.
create function private.can_approve(pid uuid, uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.user_can_view_project(pid, uid) and coalesce(
    private.role_in((select workspace_id from public.projects where id = pid), uid) <> 'viewer', false);
$$;

-- Closes a request once its approvers have settled it, or once nobody is left to decide.
create function private.settle_approval(p_approval uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare a public.task_approvals; t public.tasks; ws uuid; total integer; agreed integer; refused integer; outcome text;
begin
  select * into a from public.task_approvals where id = p_approval and status = 'pending' for update;
  if not found then return null; end if;
  select count(*), count(*) filter (where decision = 'approved'), count(*) filter (where decision = 'rejected')
    into total, agreed, refused from public.task_approvers where approval_id = a.id;
  outcome := case when refused > 0 then 'rejected' when total = 0 then 'cancelled' when agreed = total then 'approved' end;
  if outcome is null then return 'pending'; end if;
  update public.task_approvals set status = outcome, resolved_at = now() where id = a.id;
  select * into t from public.tasks where id = a.task_id;
  if not found then return outcome; end if;
  perform private.log_activity(t.project_id, t.id, 'approval.' || outcome, private.task_details(t));
  if outcome <> 'cancelled' then
    select workspace_id into ws from public.projects where id = t.project_id;
    perform private.notify(a.requested_by, 'approval_decided', ws, t.project_id, t.id,
      private.task_details(t) || jsonb_build_object('outcome', outcome), 'approval-result:' || a.id);
  end if;
  return outcome;
end $$;

create function public.request_approval(p_task uuid, p_approvers uuid[], p_note text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(); t public.tasks; ws uuid; people uuid[]; person uuid; created uuid; names text;
begin
  select * into t from public.tasks where id = p_task for update;
  perform private.require(t.id is not null and private.can_edit_project(t.project_id));
  if t.archived_at is not null then raise exception 'Restore the task before asking for approval'; end if;
  select coalesce(array_agg(distinct x), '{}') into people from unnest(p_approvers) x where x is not null;
  if cardinality(people) not between 1 and 10 then raise exception 'Choose between 1 and 10 approvers'; end if;
  if uid = any (people) then raise exception 'You cannot approve your own request'; end if;
  foreach person in array people loop
    if not private.can_approve(t.project_id, person) then
      raise exception 'Every approver needs permission to edit this project';
    end if;
  end loop;
  if exists (select 1 from public.task_approvals where task_id = t.id and status = 'pending') then
    raise exception 'This task is already waiting for approval';
  end if;
  insert into public.task_approvals (task_id, project_id, requested_by, note)
    values (t.id, t.project_id, uid, left(btrim(coalesce(p_note, '')), 2000)) returning id into created;
  insert into public.task_approvers (approval_id, user_id) select created, x from unnest(people) x;
  select string_agg(full_name, ', ' order by full_name) into names from public.profiles where id = any (people);
  perform private.log_activity(t.project_id, t.id, 'approval.requested',
    private.task_details(t) || jsonb_build_object('approvers', names));
  select workspace_id into ws from public.projects where id = t.project_id;
  foreach person in array people loop
    perform private.notify(person, 'approval_requested', ws, t.project_id, t.id, private.task_details(t),
      'approval:' || created);
  end loop;
  return created;
end $$;

create function public.decide_approval(p_approval uuid, p_approve boolean, p_comment text default '')
returns text language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(); a public.task_approvals; t public.tasks;
  reason text := left(btrim(coalesce(p_comment, '')), 2000);
begin
  -- Match the task-then-approval lock order used by cross-project moves.
  select * into t from public.tasks where id = (
    select task_id from public.task_approvals where id = p_approval) for share;
  select * into a from public.task_approvals where id = p_approval for update;
  perform private.require(t.id is not null and a.id is not null and private.can_edit_project(t.project_id));
  perform private.require(exists (select 1 from public.task_approvers where approval_id = a.id and user_id = uid));
  if t.archived_at is not null then raise exception 'Restore the task before deciding its approval'; end if;
  if a.status <> 'pending' then raise exception 'This request has already been settled'; end if;
  if p_approve is null then raise exception 'Approve or reject the request'; end if;
  if not p_approve and reason = '' then raise exception 'Say why you are rejecting it'; end if;
  update public.task_approvers set decision = case when p_approve then 'approved' else 'rejected' end,
      comment = reason, decided_at = now()
    where approval_id = a.id and user_id = uid and decision = 'pending';
  if not found then raise exception 'You have already answered this request'; end if;
  perform private.log_activity(t.project_id, t.id,
    case when p_approve then 'approval.agreed' else 'approval.refused' end, private.task_details(t));
  return private.settle_approval(a.id);
end $$;

create function public.cancel_approval(p_approval uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(); a public.task_approvals; t public.tasks;
begin
  select * into t from public.tasks where id = (
    select task_id from public.task_approvals where id = p_approval) for share;
  select * into a from public.task_approvals where id = p_approval for update;
  perform private.require(t.id is not null and a.id is not null and private.can_edit_project(t.project_id)
    and (a.requested_by = uid or private.can_manage_project(t.project_id)));
  if a.status <> 'pending' then raise exception 'This request has already been settled'; end if;
  update public.task_approvals set status = 'cancelled', resolved_at = now() where id = a.id;
  perform private.log_activity(t.project_id, t.id, 'approval.cancelled', private.task_details(t));
end $$;

-- Requests stop waiting for a reviewer who loses permission to decide.
create function private.drop_departed_approver() returns trigger
language plpgsql security definer set search_path = '' as $$
declare affected record; ws uuid; project uuid; reviewer uuid;
begin
  if tg_table_name = 'workspace_members' then
    ws := old.workspace_id;
    reviewer := old.user_id;
  elsif tg_table_name = 'project_members' then
    project := old.project_id;
    reviewer := old.user_id;
  else
    project := new.id;
  end if;
  for affected in
    select a.id, a.project_id from public.task_approvals a
    join public.projects p on p.id = a.project_id
    where ((ws is not null and p.workspace_id = ws) or a.project_id = project)
      and a.status = 'pending' and exists (
        select 1 from public.task_approvers v where v.approval_id = a.id and v.decision = 'pending'
          and (reviewer is null or v.user_id = reviewer) and not private.can_approve(a.project_id, v.user_id))
    order by a.id for update of a
  loop
    delete from public.task_approvers where approval_id = affected.id and decision = 'pending'
      and (reviewer is null or user_id = reviewer) and not private.can_approve(affected.project_id, user_id);
    if found then perform private.settle_approval(affected.id); end if;
  end loop;
  return null;
end $$;
create trigger drop_departed_approver after delete on public.workspace_members
  for each row execute function private.drop_departed_approver();
create trigger drop_demoted_approver after update of role on public.workspace_members
  for each row when (old.role is distinct from new.role and new.role = 'viewer')
  execute function private.drop_departed_approver();
create trigger drop_removed_project_approver after delete on public.project_members
  for each row execute function private.drop_departed_approver();
create trigger drop_restricted_project_approver after update of visibility on public.projects
  for each row when (old.visibility is distinct from new.visibility and new.visibility = 'restricted')
  execute function private.drop_departed_approver();

create function private.approval_json(a public.task_approvals) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('id', a.id, 'task_id', a.task_id, 'project_id', a.project_id,
    'requested_by', a.requested_by, 'note', a.note, 'status', a.status, 'created_at', a.created_at,
    'resolved_at', a.resolved_at,
    'approvers', coalesce((select jsonb_agg(jsonb_build_object('user_id', v.user_id, 'decision', v.decision,
      'comment', v.comment, 'decided_at', v.decided_at) order by v.decided_at nulls last, v.user_id)
      from public.task_approvers v where v.approval_id = a.id), '[]'));
$$;

create function public.get_task_approvals(p_task uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(private.approval_json(x) order by x.created_at desc), '[]') from (
    select * from public.task_approvals where task_id = p_task order by created_at desc limit 20) x;
$$;

-- What waits for the caller's answer, and the caller's own requests from the last month.
create function public.get_my_approvals(p_workspace uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with mine as (
    select a, t.title, t.number, p.key as project_key, p.name as project_name,
      exists (select 1 from public.task_approvers v
        where v.approval_id = a.id and v.user_id = (select auth.uid()) and v.decision = 'pending') as waiting_on_me,
      a.requested_by = (select auth.uid()) as asked_by_me
    from public.task_approvals a
    join public.tasks t on t.id = a.task_id
    join public.projects p on p.id = a.project_id
    where p.workspace_id = p_workspace and p.archived_at is null and t.archived_at is null
      and (a.status = 'pending' or a.resolved_at > now() - interval '30 days')
  )
  select jsonb_build_object(
    'to_decide', coalesce((select jsonb_agg(x.item order by x.at) from (
      select private.approval_json(m.a) || jsonb_build_object('title', m.title, 'number', m.number,
        'project_key', m.project_key, 'project_name', m.project_name) as item, (m.a).created_at as at
      from mine m where m.waiting_on_me and (m.a).status = 'pending' order by (m.a).created_at limit 50) x), '[]'),
    'requested', coalesce((select jsonb_agg(x.item order by x.at desc) from (
      select private.approval_json(m.a) || jsonb_build_object('title', m.title, 'number', m.number,
        'project_key', m.project_key, 'project_name', m.project_name) as item, (m.a).created_at as at
      from mine m where m.asked_by_me order by (m.a).created_at desc limit 50) x), '[]')
  );
$$;

revoke execute on function private.can_approve(uuid, uuid), private.settle_approval(uuid),
  private.drop_departed_approver(), private.approval_json(public.task_approvals) from public, anon, authenticated;
grant execute on function private.approval_json(public.task_approvals) to authenticated, service_role;
revoke execute on function public.request_approval(uuid, uuid[], text), public.decide_approval(uuid, boolean, text),
  public.cancel_approval(uuid), public.get_task_approvals(uuid), public.get_my_approvals(uuid) from public, anon;
grant execute on function public.request_approval(uuid, uuid[], text), public.decide_approval(uuid, boolean, text),
  public.cancel_approval(uuid), public.get_task_approvals(uuid), public.get_my_approvals(uuid)
  to authenticated, service_role;
