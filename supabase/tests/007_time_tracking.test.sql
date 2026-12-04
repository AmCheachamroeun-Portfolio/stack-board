-- Timers, manual entries, summaries and who may see or change them.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(34);

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('c0000000-0000-4000-8000-000000000001', 'time-owner@test.dev', now(), '{"full_name":"Tia Owner"}'),
  ('c0000000-0000-4000-8000-000000000002', 'time-member@test.dev', now(), '{"full_name":"Tom Member"}'),
  ('c0000000-0000-4000-8000-000000000003', 'time-viewer@test.dev', now(), '{"full_name":"Val Viewer"}'),
  ('c0000000-0000-4000-8000-000000000004', 'time-outsider@test.dev', now(), '{"full_name":"Oz Outsider"}');

create temp table ctx (key text primary key, value text);
grant all on ctx to authenticated;
create function pg_temp.act(who int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', 'c0000000-0000-4000-8000-00000000000' || who, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.get(k text) returns uuid language sql stable as $$ select value::uuid from ctx where key = k $$;
create function pg_temp.log(task text, seconds int, day date default current_date) returns void language sql as $$
  insert into time_entries (task_id, project_id, work_date, duration_seconds)
  values (pg_temp.get(task), pg_temp.get('p'), day, seconds);
$$;

set local role authenticated;
select pg_temp.act(1);
insert into ctx select 'ws', create_workspace('Time');
reset role;
insert into workspace_members (workspace_id, user_id, role) values
  (pg_temp.get('ws'), 'c0000000-0000-4000-8000-000000000002', 'member'),
  (pg_temp.get('ws'), 'c0000000-0000-4000-8000-000000000003', 'viewer');
set local role authenticated;
select pg_temp.act(1);
insert into ctx select 'p', create_project(pg_temp.get('ws'), 'Hours', 'HRS');
insert into ctx select 'a', (create_task(pg_temp.get('p'), 'Alpha')).id;
insert into ctx select 'b', (create_task(pg_temp.get('p'), 'Beta')).id;
update tasks set estimate_hours = 4 where id = pg_temp.get('a');

-- Timers
select pg_temp.act(2);
insert into ctx select 'first', (start_timer(pg_temp.get('a'), 'Asia/Phnom_Penh')).id;
select is((start_timer(pg_temp.get('a'), 'Asia/Phnom_Penh')).id, pg_temp.get('first'), 'starting twice keeps one timer');
select is(get_active_timer() -> 'timer' ->> 'task_title', 'Alpha', 'the running timer is reported');
select ok(get_active_timer() ->> 'server_now' is not null, 'with the server clock');
reset role;
update time_entries set started_at = now() - interval '90 minutes' where id = pg_temp.get('first');
set local role authenticated;
select pg_temp.act(2);
insert into ctx select 'second', (start_timer(pg_temp.get('b'))).id;
select is((select duration_seconds from time_entries where id = pg_temp.get('first')), 5400, 'starting another stops the first and records it');
select is((select count(*)::int from time_entries where user_id = auth.uid() and ended_at is null and source = 'timer'), 1, 'only one runs');
reset role;
select throws_ok($$insert into time_entries (task_id, project_id, user_id, work_date, started_at, source)
  values (pg_temp.get('a'), pg_temp.get('p'), 'c0000000-0000-4000-8000-000000000002', current_date, now(), 'timer')$$,
  '23505', null, 'the database itself refuses a second running timer');
set local role authenticated;
select pg_temp.act(2);
select throws_ok($$update time_entries set duration_seconds = 600 where id = pg_temp.get('second')$$,
  'P0001', 'Stop the timer before changing it', 'a running timer has no typed duration');
select ok((stop_timer(pg_temp.get('second'))).ended_at is not null, 'it can be stopped');
select ok((stop_timer(pg_temp.get('second'))).ended_at is not null, 'and stopping again is harmless');
select is(get_active_timer() -> 'timer', 'null'::jsonb, 'nothing is running');
select pg_temp.act(1);
select throws_ok($$select stop_timer(pg_temp.get('first'))$$, '42501', null, 'nobody else can stop a timer');
select pg_temp.act(3);
select throws_ok($$select start_timer(pg_temp.get('a'))$$, '42501', null, 'a viewer cannot track time');
select pg_temp.act(4);
select throws_ok($$select start_timer(pg_temp.get('a'))$$, '42501', null, 'nor an outsider');
select is((select count(*)::int from time_entries), 0, 'who sees nothing');
select pg_temp.act(2);
select throws_ok($$select start_timer(pg_temp.get('a'), 'Mars/Olympus')$$, 'P0001', 'Unknown time zone', 'time zones are checked');

-- Manual entries
select lives_ok($$select pg_temp.log('a', 3600)$$, 'time can be added by hand');
select throws_ok($$select pg_temp.log('a', 30)$$, 'P0001', null, 'under a minute is refused');
select throws_ok($$select pg_temp.log('a', 90000)$$, 'P0001', null, 'over a day is refused');
select throws_ok($$select pg_temp.log('a', 600, current_date + 3)$$, 'P0001', null, 'the future is refused');
select throws_ok($$insert into time_entries (task_id, project_id, work_date, duration_seconds, user_id)
  values (pg_temp.get('a'), pg_temp.get('p'), current_date, 600, 'c0000000-0000-4000-8000-000000000001')$$,
  '42501', null, 'time cannot be logged in someone else''s name');
select throws_ok($$insert into time_entries (task_id, project_id, work_date, started_at, source)
  values (pg_temp.get('a'), pg_temp.get('p'), current_date, now() - interval '9 hours', 'timer')$$,
  '42501', null, 'nor a start time invented');

-- Summaries
select pg_temp.act(1);
select pg_temp.log('a', 1800);
select is((get_task_time(pg_temp.get('a')) ->> 'total_seconds')::int, 10800, 'a task totals everyone');
select is(jsonb_array_length(get_task_time(pg_temp.get('a')) -> 'people'), 2, 'and splits it by person');
select is((get_project_time(pg_temp.get('p')) ->> 'estimated_hours')::numeric, 4::numeric, 'the project knows its estimates');
select is((get_project_time(pg_temp.get('p')) ->> 'spent_on_estimated')::int, 10800, 'and what went into them');
select is((get_project_time(pg_temp.get('p'), current_date + 1) ->> 'total_seconds')::int, 0, 'a period narrows the total');
select is(jsonb_array_length(get_my_time(pg_temp.get('ws'), current_date - 6, current_date + 1)), 1, 'personal history shows only your own');
select throws_ok($$select get_my_time(pg_temp.get('ws'), current_date - 100, current_date)$$, 'P0001', null, 'for a bounded period');

-- Changing and removing
update time_entries set duration_seconds = 60 where user_id = 'c0000000-0000-4000-8000-000000000002';
select is((select count(*)::int from time_entries where duration_seconds = 60), 0, 'even an owner cannot rewrite another person''s time');
select pg_temp.act(2);
select lives_ok($$update time_entries set duration_seconds = 4000, description = '  Review ' where id = pg_temp.get('first')$$, 'your own entry can be corrected');
select is((select description from time_entries where id = pg_temp.get('first')), 'Review', 'and is tidied');
delete from time_entries where user_id = 'c0000000-0000-4000-8000-000000000001';
select is((select count(*)::int from time_entries where user_id = 'c0000000-0000-4000-8000-000000000001'), 1, 'a member cannot delete another''s');

-- Leaving the workspace stops the clock.
insert into ctx select 'third', (start_timer(pg_temp.get('a'))).id;
reset role;
delete from workspace_members where workspace_id = pg_temp.get('ws') and user_id = 'c0000000-0000-4000-8000-000000000002';
select ok((select ended_at is not null from time_entries where id = pg_temp.get('third')), 'removing a member stops their timer');
delete from tasks where id = pg_temp.get('a');
select is((select count(*)::int from time_entries where task_id = pg_temp.get('a')), 0, 'entries go with their task');

select * from finish();
rollback;
