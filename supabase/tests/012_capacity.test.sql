-- Capacity: who may configure it, who can read it, and that workload only counts what the reader may see.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(38);

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('f2000000-0000-4000-8000-000000000001', 'cap-owner@test.dev', now(), '{"full_name":"Ona Owner"}'),
  ('f2000000-0000-4000-8000-000000000002', 'cap-member@test.dev', now(), '{"full_name":"Mia Member"}'),
  ('f2000000-0000-4000-8000-000000000003', 'cap-viewer@test.dev', now(), '{"full_name":"Vee Viewer"}'),
  ('f2000000-0000-4000-8000-000000000004', 'cap-outsider@test.dev', now(), '{"full_name":"Ozzy Outsider"}');

create temp table ctx (key text primary key, value text);
grant all on ctx to authenticated;
create function pg_temp.act(who int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', 'f2000000-0000-4000-8000-00000000000' || who, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.get(k text) returns uuid language sql stable as $$ select value::uuid from ctx where key = k $$;
create function pg_temp.who(n int) returns uuid language sql immutable as $$ select ('f2000000-0000-4000-8000-00000000000' || n)::uuid $$;
create function pg_temp.load(project uuid default null) returns jsonb language sql stable as $$
  select get_workload(pg_temp.get('ws'), current_date, current_date + 13, project);
$$;
create function pg_temp.person(doc jsonb, n int) returns jsonb language sql immutable as $$
  select e from jsonb_array_elements(doc -> 'members') e where e ->> 'user_id' = pg_temp.who(n)::text;
$$;
create function pg_temp.work(doc jsonb, task uuid) returns jsonb language sql immutable as $$
  select e from jsonb_array_elements(doc -> 'tasks') e where e ->> 'id' = task::text;
$$;
create function pg_temp.touched(statement text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute statement;
  get diagnostics n = row_count;
  return n;
end $$;

set local role authenticated;
select pg_temp.act(1);
insert into ctx select 'ws', create_workspace('Capacity');
reset role;
insert into workspace_members (workspace_id, user_id, role) values
  (pg_temp.get('ws'), pg_temp.who(2), 'member'), (pg_temp.get('ws'), pg_temp.who(3), 'viewer');
set local role authenticated;
select pg_temp.act(1);
insert into ctx select 'p', create_project(pg_temp.get('ws'), 'Launch', 'LCH');
insert into ctx select 'secret', create_project(pg_temp.get('ws'), 'Secret', 'SEC');
update projects set visibility = 'restricted' where id = pg_temp.get('secret');
insert into ctx select 'task', (create_task(pg_temp.get('p'), 'Write')).id;
insert into ctx select 'hidden', (create_task(pg_temp.get('secret'), 'Hidden work')).id;
update tasks set estimate_hours = 8, due_date = current_date + 3 where id = pg_temp.get('task');
insert into task_assignees (task_id, project_id, user_id) values
  (pg_temp.get('task'), pg_temp.get('p'), pg_temp.who(2)), (pg_temp.get('task'), pg_temp.get('p'), pg_temp.who(1));
insert into time_entries (task_id, project_id, work_date, duration_seconds)
  values (pg_temp.get('task'), pg_temp.get('p'), current_date, 3600),
         (pg_temp.get('task'), pg_temp.get('p'), current_date - 40, 1800);

-- Defaults without any setting
select is(pg_temp.load() -> 'default', '{"weekly_hours": 40, "working_days": [1, 2, 3, 4, 5]}'::jsonb,
  'a workspace without settings plans 40 hours, Monday to Friday');
select is((pg_temp.load() ->> 'can_configure')::boolean, true, 'an owner may configure');
select is((pg_temp.work(pg_temp.load(), pg_temp.get('task')) ->> 'tracked_seconds')::int, 5400,
  'tracked time on a task covers every date');
select is((select sum((e ->> 'seconds')::int)::int from jsonb_array_elements(pg_temp.load() -> 'time') e), 3600,
  'time in the period leaves older entries out');
select is(jsonb_array_length(pg_temp.work(pg_temp.load(), pg_temp.get('task')) -> 'assignee_ids'), 2,
  'a shared task appears once with both assignees');
select is(jsonb_array_length(pg_temp.load() -> 'tasks'), 2, 'an owner counts restricted projects too');

-- Settings
select lives_ok($$select set_workspace_capacity(pg_temp.get('ws'), 32, '{4,1,2,3,3}')$$, 'a manager sets the default');
select results_eq($$select weekly_hours::int, working_days::text from workspace_capacity where workspace_id = pg_temp.get('ws')$$,
  $$values (32, '{1,2,3,4}')$$, 'days are stored once each, in order');
select throws_ok($$select set_workspace_capacity(pg_temp.get('ws'), 30, '{1}')$$, 'P0001', 'Weekly hours must fit into the working days',
  'more than 24 hours a day is refused');
select throws_ok($$select set_workspace_capacity(pg_temp.get('ws'), 30, '{}')$$, 'P0001', 'Choose at least one working day',
  'at least one working day is needed');
select lives_ok($$select set_member_capacity(pg_temp.get('ws'), pg_temp.who(2), 16)$$, 'a manager adjusts one person');
select results_eq($$select (pg_temp.person(pg_temp.load(), 2) ->> 'weekly_hours')::numeric::int, pg_temp.person(pg_temp.load(), 2) ->> 'working_days'$$,
  $$values (16, null::text)$$, 'only what differs is stored');
select throws_ok($$select set_member_capacity(pg_temp.get('ws'), pg_temp.who(4), 16)$$, 'P0001', 'That person is not in this workspace',
  'outsiders get no capacity');
select lives_ok($$select set_member_capacity(pg_temp.get('ws'), pg_temp.who(2))$$, 'leaving both values out');
select is_empty($$select 1 from member_capacity where workspace_id = pg_temp.get('ws')$$, 'removes the adjustment');
select lives_ok($$select set_project_allocation(pg_temp.get('p'), pg_temp.who(2), 50)$$, 'a manager allocates a share');
select is((pg_temp.person(pg_temp.load(pg_temp.get('p')), 2) ->> 'allocation')::int, 50, 'the project view carries it');
select throws_ok($$select set_project_allocation(pg_temp.get('p'), pg_temp.who(2), 120)$$, 'P0001', null, 'a share cannot exceed 100');
select throws_ok($$select set_project_allocation(pg_temp.get('secret'), pg_temp.who(2), 10)$$, 'P0001', 'That person cannot access this project',
  'no share in a project the person cannot see');
select lives_ok($$insert into availability_exceptions (workspace_id, user_id, start_date, end_date, hours_per_day)
  values (pg_temp.get('ws'), pg_temp.who(2), current_date + 1, current_date + 2, 0)$$, 'a manager records days away');
select throws_ok($$insert into availability_exceptions (workspace_id, user_id, start_date, end_date)
  values (pg_temp.get('ws'), pg_temp.who(2), current_date, current_date - 1)$$, '23514', null, 'a period cannot end before it starts');
select throws_ok($$update workspace_capacity set weekly_hours = 1$$, '42501', null, 'settings cannot be written around the functions');
select throws_ok($$select get_workload(pg_temp.get('ws'), current_date, current_date + 400)$$, 'P0001', 'Choose a period of up to six months',
  'the period is limited rather than silently cut');

-- A member reads, with only what they may see, and configures nothing.
select pg_temp.act(2);
select is(jsonb_array_length(pg_temp.load() -> 'tasks'), 1, 'work in a project the reader cannot see is not counted');
select is((pg_temp.load() ->> 'can_configure')::boolean, false, 'a member may not configure');
select is(jsonb_array_length(pg_temp.load() -> 'exceptions'), 1, 'a member sees availability');
select throws_ok($$select set_workspace_capacity(pg_temp.get('ws'), 40, '{1,2,3,4,5}')$$, '42501', null, 'a member cannot set the default');
select throws_ok($$select set_member_capacity(pg_temp.get('ws'), pg_temp.who(2), 5)$$, '42501', null, 'a member cannot change their own hours');
select throws_ok($$select set_project_allocation(pg_temp.get('p'), pg_temp.who(2), 5)$$, '42501', null, 'a member cannot allocate');
select throws_ok($$insert into availability_exceptions (workspace_id, user_id, start_date, end_date)
  values (pg_temp.get('ws'), pg_temp.who(2), current_date, current_date)$$, '42501', null, 'a member cannot add days away');
select is(pg_temp.touched($$delete from availability_exceptions$$), 0::bigint, 'a member cannot remove them either');
select is(pg_temp.load(pg_temp.get('secret')), null, 'asking about a hidden project returns nothing');

-- An outsider
select pg_temp.act(4);
select is(pg_temp.load(), null, 'an outsider gets nothing');
select is_empty($$select 1 from availability_exceptions$$, 'and sees no availability');
select is_empty($$select 1 from workspace_capacity$$, 'or settings');
reset role;
set local role anon;
select throws_ok($$select get_workload('00000000-0000-0000-0000-000000000000', current_date, current_date)$$, '42501', null,
  'signed-out callers cannot run it');
reset role;

-- Leaving the workspace removes the person's settings.
set local role authenticated;
select pg_temp.act(1);
select set_member_capacity(pg_temp.get('ws'), pg_temp.who(2), 20);
reset role;
delete from workspace_members where workspace_id = pg_temp.get('ws') and user_id = pg_temp.who(2);
select is_empty($$select 1 from member_capacity where user_id = pg_temp.who(2)
  union all select 1 from project_allocations where user_id = pg_temp.who(2)
  union all select 1 from availability_exceptions where user_id = pg_temp.who(2)$$,
  'capacity, allocations and availability leave with the person');
select is((select count(*)::int from workspace_capacity where workspace_id = pg_temp.get('ws')), 1,
  'the workspace default stays');

select * from finish();
rollback;
