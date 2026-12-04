-- Milestones: who may manage them, which tasks they may hold, and what happens when one goes away.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(36);

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('e0000000-0000-4000-8000-000000000001', 'ms-owner@test.dev', now(), '{"full_name":"Ona Owner"}'),
  ('e0000000-0000-4000-8000-000000000002', 'ms-member@test.dev', now(), '{"full_name":"Mia Member"}'),
  ('e0000000-0000-4000-8000-000000000003', 'ms-viewer@test.dev', now(), '{"full_name":"Vee Viewer"}'),
  ('e0000000-0000-4000-8000-000000000004', 'ms-outsider@test.dev', now(), '{"full_name":"Ozzy Outsider"}');

create temp table ctx (key text primary key, value text);
grant all on ctx to authenticated;
create function pg_temp.act(who int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', 'e0000000-0000-4000-8000-00000000000' || who, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.get(k text) returns uuid language sql stable as $$ select value::uuid from ctx where key = k $$;
-- Data-changing statements report how many rows row level security let them touch.
create function pg_temp.touched(statement text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute statement;
  get diagnostics n = row_count;
  return n;
end $$;

set local role authenticated;
select pg_temp.act(1);
insert into ctx select 'ws', create_workspace('Milestones');
reset role;
insert into workspace_members (workspace_id, user_id, role) values
  (pg_temp.get('ws'), 'e0000000-0000-4000-8000-000000000002', 'member'),
  (pg_temp.get('ws'), 'e0000000-0000-4000-8000-000000000003', 'viewer');
set local role authenticated;
select pg_temp.act(1);
insert into ctx select 'p', create_project(pg_temp.get('ws'), 'Launch', 'LCH');
insert into ctx select 'q', create_project(pg_temp.get('ws'), 'Other', 'OTH');
insert into ctx select 'secret', create_project(pg_temp.get('ws'), 'Secret', 'SEC');
update projects set visibility = 'restricted' where id = pg_temp.get('secret');
insert into ctx select 'task', (create_task(pg_temp.get('p'), 'Write the announcement')).id;
insert into ctx select 'second', (create_task(pg_temp.get('p'), 'Book the room')).id;
insert into ctx select 'foreign', (create_task(pg_temp.get('q'), 'Unrelated')).id;
insert into milestones (project_id, name, target_date) values (pg_temp.get('secret'), 'Hidden', current_date);

-- Creating
select pg_temp.act(2);
insert into milestones (project_id, name, description, target_date, owner_id)
  values (pg_temp.get('p'), '  Public beta  ', 'First outside users', current_date + 14, 'e0000000-0000-4000-8000-000000000002');
insert into ctx select 'm', id from milestones where project_id = pg_temp.get('p');
select results_eq($$select name, created_by::text, completed_at is null, archived_at is null from milestones where id = pg_temp.get('m')$$,
  $$values ('Public beta', 'e0000000-0000-4000-8000-000000000002', true, true)$$,
  'an editor creates a milestone, with the name trimmed and the author recorded');
select throws_ok($$insert into milestones (project_id, name) values (pg_temp.get('p'), '   ')$$, '23514', null, 'a name is required');
select throws_ok($$insert into milestones (project_id, name, owner_id) values (pg_temp.get('p'), 'X', 'e0000000-0000-4000-8000-000000000004')$$,
  'P0001', 'That person cannot access this project', 'someone outside the project cannot be made responsible');
select throws_ok($$insert into milestones (project_id, name, completed_at) values (pg_temp.get('p'), 'X', now())$$,
  '42501', null, 'a milestone cannot be created already finished');
select throws_ok($$update milestones set project_id = pg_temp.get('q') where id = pg_temp.get('m')$$,
  '42501', null, 'a milestone cannot be moved to another project');
select throws_ok($$insert into milestones (project_id, name) values (pg_temp.get('secret'), 'Peek')$$,
  '42501', null, 'a member without access cannot add to a restricted project');
select is((select count(*) from milestones where project_id = pg_temp.get('secret')), 0::bigint, 'or see its milestones');

select pg_temp.act(3);
select is((select count(*) from milestones where id = pg_temp.get('m')), 1::bigint, 'a viewer reads milestones');
select throws_ok($$insert into milestones (project_id, name) values (pg_temp.get('p'), 'Mine')$$, '42501', null, 'but cannot add one');
select is(pg_temp.touched($$update milestones set name = 'Changed' where id = pg_temp.get('m')$$), 0::bigint, 'or change one');
select is(pg_temp.touched($$delete from milestones where id = pg_temp.get('m')$$), 0::bigint, 'or delete one');
select is(pg_temp.touched($$update tasks set milestone_id = pg_temp.get('m') where id = pg_temp.get('task')$$), 0::bigint, 'or put a task under one');

select pg_temp.act(4);
select is((select count(*) from milestones), 0::bigint, 'an outsider sees none');
select throws_ok($$insert into milestones (project_id, name) values (pg_temp.get('p'), 'Spam')$$, '42501', null, 'and cannot add any');

-- Tasks
select pg_temp.act(2);
select is(pg_temp.touched($$update tasks set milestone_id = pg_temp.get('m') where id in (pg_temp.get('task'), pg_temp.get('second'))$$),
  2::bigint, 'an editor puts several tasks under a milestone at once');
select throws_ok($$update tasks set milestone_id = pg_temp.get('m') where id = pg_temp.get('foreign')$$,
  '23503', null, 'a task cannot use another project''s milestone');
select ok(exists (select 1 from activity_logs where task_id = pg_temp.get('task') and action = 'task.updated' and meta -> 'fields' ? 'milestone'),
  'the change is in the task history');
select is((select t ->> 'milestone_id' from jsonb_array_elements(get_board(pg_temp.get('p')) -> 'tasks') t where t ->> 'id' = pg_temp.get('task')::text),
  pg_temp.get('m')::text, 'the board card names the milestone');
select is(get_board(pg_temp.get('p')) -> 'milestones' -> 0 ->> 'name', 'Public beta', 'and the board lists it');
select is(get_task(pg_temp.get('task')) ->> 'milestone_id', pg_temp.get('m')::text, 'so does the task');
select is(get_task_cards(pg_temp.get('p'), array[pg_temp.get('task')]) -> 'cards' -> 0 ->> 'milestone_id', pg_temp.get('m')::text,
  'and a refreshed card');

-- Completing and reopening: the database keeps the time.
update milestones set completed_at = '2001-01-01' where id = pg_temp.get('m');
select ok((select completed_at > now() - interval '1 minute' from milestones where id = pg_temp.get('m')),
  'completion is stamped by the database, whatever time was sent');
update milestones set completed_at = null where id = pg_temp.get('m');
select ok((select completed_at is null from milestones where id = pg_temp.get('m')), 'it can be reopened');
select results_eq($$select action from activity_logs where project_id = pg_temp.get('p') and action like 'milestone.%' order by id$$,
  $$values ('milestone.created'), ('milestone.completed'), ('milestone.reopened')$$, 'and both are recorded');

select is((duplicate_task(pg_temp.get('task'))).milestone_id, pg_temp.get('m'), 'a duplicated task stays under the milestone');

-- Archiving
update milestones set archived_at = now() where id = pg_temp.get('m');
select is((select count(*) from tasks where milestone_id = pg_temp.get('m')), 3::bigint, 'an archived milestone keeps its tasks');
select lives_ok($$update tasks set title = 'Write the launch announcement', milestone_id = pg_temp.get('m') where id = pg_temp.get('task')$$,
  'which can still be edited');
insert into ctx select 'third', (create_task(pg_temp.get('p'), 'Late arrival')).id;
select throws_ok($$update tasks set milestone_id = pg_temp.get('m') where id = pg_temp.get('third')$$,
  'P0001', 'That milestone is archived. Restore it before adding tasks.', 'but takes no new ones');
select is((duplicate_task(pg_temp.get('task'))).milestone_id, null::uuid, 'and a copy of its task is left without one');
update milestones set archived_at = null where id = pg_temp.get('m');
select lives_ok($$update tasks set milestone_id = pg_temp.get('m') where id = pg_temp.get('third')$$, 'until it is restored');

-- Deleting
select is(pg_temp.touched($$delete from milestones where id = pg_temp.get('m')$$), 1::bigint, 'an editor deletes a milestone');
select is((select count(*) from tasks where id in (pg_temp.get('task'), pg_temp.get('second'), pg_temp.get('third')) and milestone_id is null),
  3::bigint, 'and its tasks remain, under none');
select ok(exists (select 1 from activity_logs where project_id = pg_temp.get('p') and action = 'milestone.deleted'), 'the deletion is recorded');

-- Removing a whole project or workspace still works with milestones in use.
insert into milestones (project_id, name) values (pg_temp.get('q'), 'Gone soon');
update tasks set milestone_id = (select id from milestones where project_id = pg_temp.get('q')) where id = pg_temp.get('foreign');
select pg_temp.act(1);
select is(pg_temp.touched($$delete from projects where id = pg_temp.get('q')$$), 1::bigint, 'a project with milestones can be deleted');
select lives_ok($$select delete_workspace(pg_temp.get('ws'))$$, 'and so can its workspace');

reset role;
select is((select count(*) from milestones where project_id in (pg_temp.get('p'), pg_temp.get('q'), pg_temp.get('secret'))), 0::bigint,
  'nothing is left behind');

select * from finish();
rollback;
