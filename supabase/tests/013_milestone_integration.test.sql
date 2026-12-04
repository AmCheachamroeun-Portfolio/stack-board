-- Milestones in task creation, bulk edits, import, project duplication, repeating tasks and templates.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(34);

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('f3000000-0000-4000-8000-000000000001', 'mi-owner@test.dev', now(), '{"full_name":"Ona Owner"}'),
  ('f3000000-0000-4000-8000-000000000002', 'mi-viewer@test.dev', now(), '{"full_name":"Vee Viewer"}');

create temp table ctx (key text primary key, value text);
grant all on ctx to authenticated;
create function pg_temp.act(who int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', 'f3000000-0000-4000-8000-00000000000' || who, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.get(k text) returns uuid language sql stable as $$ select value::uuid from ctx where key = k $$;
-- Volatile, so that a task made in the same statement is visible.
create function pg_temp.goal(task uuid) returns uuid language sql volatile as $$ select milestone_id from public.tasks where id = task $$;

set local role authenticated;
select pg_temp.act(1);
insert into ctx select 'ws', create_workspace('Goals');
insert into ctx select 'p', create_project(pg_temp.get('ws'), 'Launch', 'LCH');
insert into ctx select 'other', create_project(pg_temp.get('ws'), 'Other', 'OTH');
reset role;
insert into workspace_members (workspace_id, user_id, role)
  values (pg_temp.get('ws'), 'f3000000-0000-4000-8000-000000000002', 'viewer');
set local role authenticated;
select pg_temp.act(1);
insert into milestones (project_id, name, description, target_date) values
  (pg_temp.get('p'), 'Beta', 'First users', current_date + 30),
  (pg_temp.get('p'), 'Launch day', '', current_date + 60),
  (pg_temp.get('p'), 'Dropped', '', null),
  (pg_temp.get('other'), 'Elsewhere', '', null);
insert into ctx select case name when 'Beta' then 'beta' when 'Launch day' then 'launch' when 'Dropped' then 'dropped'
  else 'elsewhere' end, id from milestones where project_id in (pg_temp.get('p'), pg_temp.get('other'));
insert into ctx select 'parked', (create_task(pg_temp.get('p'), 'Parked', p_milestone => pg_temp.get('dropped'))).id;
update milestones set archived_at = now() where id = pg_temp.get('dropped');

-- Creating
insert into ctx select 'a', (create_task(pg_temp.get('p'), 'In beta', p_milestone => pg_temp.get('beta'))).id;
select is(pg_temp.goal(pg_temp.get('a')), pg_temp.get('beta'), 'a task can be created under a milestone');
select throws_ok($$select create_task(pg_temp.get('p'), 'Wrong', p_milestone => pg_temp.get('elsewhere'))$$,
  'P0001', 'That milestone does not belong to this project', 'a milestone of another project is refused');
select throws_ok($$select create_task(pg_temp.get('p'), 'Late', p_milestone => pg_temp.get('dropped'))$$,
  'P0001', 'That milestone is archived. Restore it before adding tasks.', 'an archived milestone takes no new tasks');
select is((select count(*)::int from tasks where project_id = pg_temp.get('p') and title in ('Wrong', 'Late')), 0,
  'a refused task is not created');
select is((select count(*)::int from pg_proc where proname = 'create_task' and pronamespace = 'public'::regnamespace), 1,
  'there is exactly one create_task');

-- Bulk edits
insert into ctx select 'b', (create_task(pg_temp.get('p'), 'Loose')).id;
insert into ctx select 'x', (create_task(pg_temp.get('other'), 'Foreign')).id;
select is(bulk_update_tasks(array[pg_temp.get('a'), pg_temp.get('b')], p_set_milestone => true, p_milestone => pg_temp.get('launch')), 2,
  'several tasks move to a milestone');
select is((select count(*)::int from tasks where milestone_id = pg_temp.get('launch')), 2, 'both are under it');
select is(bulk_update_tasks(array[pg_temp.get('a')], p_priority => 'high'), 1, 'another bulk change');
select is(pg_temp.goal(pg_temp.get('a')), pg_temp.get('launch'), 'leaves the milestone alone');
select is(bulk_update_tasks(array[pg_temp.get('b')], p_set_milestone => true), 1, 'an empty choice');
select is(pg_temp.goal(pg_temp.get('b')), null, 'removes the milestone');
select throws_ok($$select bulk_update_tasks(array[pg_temp.get('b'), pg_temp.get('x')], p_set_milestone => true, p_milestone => pg_temp.get('beta'))$$,
  'P0001', 'That milestone does not belong to this project', 'a selection from two projects cannot share a milestone');
select is(pg_temp.goal(pg_temp.get('b')), null, 'and nothing changes');
select pg_temp.act(2);
select throws_ok($$select bulk_update_tasks(array[pg_temp.get('b')], p_set_milestone => true, p_milestone => pg_temp.get('beta'))$$,
  '42501', null, 'a viewer cannot bulk edit');
select pg_temp.act(1);

-- Duplicating a project
update milestones set completed_at = now() where id = pg_temp.get('beta');
select bulk_update_tasks(array[pg_temp.get('b')], p_set_milestone => true, p_milestone => pg_temp.get('beta'));
insert into ctx select 'copy', duplicate_project(pg_temp.get('p'), 'Launch copy', 'CPY');
select results_eq($$select name, description, target_date, completed_at, archived_at from milestones where project_id = pg_temp.get('copy') order by created_at$$,
  $$values ('Beta', 'First users', null::date, null::timestamptz, null::timestamptz),
           ('Launch day', '', null::date, null::timestamptz, null::timestamptz)$$,
  'milestones come along in order, without dates, completion or the archived one');
select is((select count(*)::int from tasks t join milestones m on m.id = t.milestone_id
  where t.project_id = pg_temp.get('copy') and m.project_id <> pg_temp.get('copy')), 0, 'no copied task points at the original');
select results_eq($$select t.title, m.name from tasks t left join milestones m on m.id = t.milestone_id
    where t.project_id = pg_temp.get('copy') order by t.title$$,
  $$values ('In beta', 'Launch day'), ('Loose', 'Beta'), ('Parked', null)$$, 'tasks keep their grouping');
select is((select count(*)::int from tasks where milestone_id = pg_temp.get('launch')), 1, 'the original is untouched');

-- Repeating tasks
insert into ctx select 'r', (create_task(pg_temp.get('p'), 'Weekly', p_milestone => pg_temp.get('launch'))).id;
insert into task_recurrences (task_id, project_id, frequency) values (pg_temp.get('r'), pg_temp.get('p'), 'weekly');
select move_task(pg_temp.get('r'), (select id from board_columns where project_id = pg_temp.get('p') and category = 'completed'));
select is((select t.milestone_id from task_recurrences x join tasks t on t.id = x.next_task_id where x.task_id = pg_temp.get('r')),
  pg_temp.get('launch'), 'the next occurrence stays under an open milestone');
insert into ctx select 'r2', next_task_id from task_recurrences where task_id = pg_temp.get('r');
update milestones set completed_at = now() where id = pg_temp.get('launch');
select move_task(pg_temp.get('r2'), (select id from board_columns where project_id = pg_temp.get('p') and category = 'completed'));
select is((select t.milestone_id from task_recurrences x join tasks t on t.id = x.next_task_id where x.task_id = pg_temp.get('r2')),
  null, 'a completed milestone is not given new occurrences');
select is((select count(*)::int from task_recurrences where task_id = pg_temp.get('r2') and next_task_id is not null), 1,
  'the series still continues');
update milestones set completed_at = null where id = pg_temp.get('launch');

-- Templates
insert into ctx select 'tpl', (save_task_as_template(pg_temp.get('r'), 'Weekly check', true)).id;
select is((select milestone_name from task_templates where id = pg_temp.get('tpl')), 'Launch day', 'a template remembers the name');
select is(pg_temp.goal((create_task_from_template(pg_temp.get('tpl'), pg_temp.get('p'))).id), pg_temp.get('launch'),
  'the same open milestone is used');
select is(pg_temp.goal((create_task_from_template(pg_temp.get('tpl'), pg_temp.get('other'))).id), null,
  'a project without that milestone is left alone');
select is((select count(*)::int from milestones where project_id = pg_temp.get('other')), 1, 'and gains none');
select is(pg_temp.goal((create_task_from_template(pg_temp.get('tpl'), pg_temp.get('p'), p_set_milestone => true)).id), null,
  'choosing no milestone overrides the template');
select throws_ok($$select create_task_from_template(pg_temp.get('tpl'), pg_temp.get('p'), p_set_milestone => true, p_milestone => pg_temp.get('elsewhere'))$$,
  'P0001', 'That milestone does not belong to this project', 'a template cannot reach another project');
update task_templates set milestone_name = 'LAUNCH DAY' where id = pg_temp.get('tpl');
select is(pg_temp.goal((create_task_from_template(pg_temp.get('tpl'), pg_temp.get('p'))).id), pg_temp.get('launch'),
  'names match without regard to case');

-- Import
select is(import_tasks(pg_temp.get('p'), jsonb_build_array(jsonb_build_object('title', 'Imported',
    'column_id', (select id from board_columns where project_id = pg_temp.get('p') order by position limit 1),
    'milestone_id', pg_temp.get('launch'))), true), 1, 'a row can name a milestone');
select is((select milestone_id from tasks where title = 'Imported'), pg_temp.get('launch'), 'and lands under it');
select throws_ok(format($$select import_tasks(pg_temp.get('p'), '[{"title":"Ok"},{"title":"Bad","milestone_id":"%s"}]', true)$$, pg_temp.get('elsewhere')),
  'P0001', 'That milestone does not belong to this project', 'a foreign milestone stops the import');
select is((select count(*)::int from tasks where title in ('Ok', 'Bad')), 0, 'with nothing half done');

-- Project list
update projects set health = 'at_risk' where id = pg_temp.get('p');
select is((select e ->> 'health' from jsonb_array_elements(list_projects(pg_temp.get('ws'))) e where e ->> 'id' = pg_temp.get('p')::text),
  'at_risk', 'the project list carries health');
select is((select e ->> 'health' from jsonb_array_elements(list_projects(pg_temp.get('ws'))) e where e ->> 'id' = pg_temp.get('other')::text),
  null, 'and nothing where none was set');

select * from finish();
rollback;
