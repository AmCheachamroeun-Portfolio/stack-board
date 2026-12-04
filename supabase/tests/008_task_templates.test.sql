-- Task templates: who may keep them, what they create, and what they never carry over.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(34);

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('d0000000-0000-4000-8000-000000000001', 'tpl-owner@test.dev', now(), '{"full_name":"Ola Owner"}'),
  ('d0000000-0000-4000-8000-000000000002', 'tpl-member@test.dev', now(), '{"full_name":"Max Member"}'),
  ('d0000000-0000-4000-8000-000000000003', 'tpl-viewer@test.dev', now(), '{"full_name":"Vi Viewer"}'),
  ('d0000000-0000-4000-8000-000000000004', 'tpl-outsider@test.dev', now(), '{"full_name":"Out Sider"}');

create temp table ctx (key text primary key, value text);
grant all on ctx to authenticated;
create function pg_temp.act(who int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', 'd0000000-0000-4000-8000-00000000000' || who, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.get(k text) returns uuid language sql stable as $$ select value::uuid from ctx where key = k $$;

set local role authenticated;
select pg_temp.act(1);
insert into ctx select 'ws', create_workspace('Templates');
reset role;
insert into workspace_members (workspace_id, user_id, role) values
  (pg_temp.get('ws'), 'd0000000-0000-4000-8000-000000000002', 'member'),
  (pg_temp.get('ws'), 'd0000000-0000-4000-8000-000000000003', 'viewer');
set local role authenticated;
select pg_temp.act(1);
insert into ctx select 'p', create_project(pg_temp.get('ws'), 'Source', 'SRC');
insert into ctx select 'q', create_project(pg_temp.get('ws'), 'Target', 'TGT');
insert into ctx select 'secret', create_project(pg_temp.get('ws'), 'Secret', 'SEC');
update projects set visibility = 'restricted' where id = pg_temp.get('secret');
insert into ctx select 'other_ws', create_workspace('Elsewhere');
insert into ctx select 'far', create_project(pg_temp.get('other_ws'), 'Far', 'FAR');

-- A task with everything a template should and should not take.
insert into ctx select 'task', (create_task(pg_temp.get('p'), 'Release checklist', null, 'high', 'story', current_date + 3)).id;
update tasks set description = '{"type":"doc","content":[]}', description_text = 'Steps', estimate_hours = 6, story_points = 5
  where id = pg_temp.get('task');
insert into labels (project_id, name, color) values (pg_temp.get('p'), 'Ops', 'amber'), (pg_temp.get('p'), 'Docs', 'sky');
insert into task_labels (task_id, label_id, project_id) select pg_temp.get('task'), id, project_id from labels where project_id = pg_temp.get('p');
insert into checklist_items (task_id, project_id, content, position, is_done) values
  (pg_temp.get('task'), pg_temp.get('p'), 'Tag the build', 1, true),
  (pg_temp.get('task'), pg_temp.get('p'), 'Write notes', 2, false);
select create_task(pg_temp.get('p'), 'Smoke test', null, 'none', 'task', null, null, pg_temp.get('task'));
insert into comments (task_id, project_id, body, body_text) values (pg_temp.get('task'), pg_temp.get('p'), '{"type":"doc","content":[]}', 'Old talk');
insert into time_entries (task_id, project_id, work_date, duration_seconds) values (pg_temp.get('task'), pg_temp.get('p'), current_date, 600);

-- Saving
select pg_temp.act(3);
select throws_ok($$select save_task_as_template(pg_temp.get('task'), 'Mine')$$, '42501', null, 'a viewer cannot save a template');
select pg_temp.act(2);
select throws_ok($$select save_task_as_template(pg_temp.get('task'), 'Everywhere', true)$$, '42501', null, 'a member cannot publish to the workspace');
insert into ctx select 'tpl', (save_task_as_template(pg_temp.get('task'), '  Release  ')).id;
select is((select name from task_templates where id = pg_temp.get('tpl')), 'Release', 'an editor saves a project template');
select results_eq($$select title, priority::text, type::text, estimate_hours, story_points from task_templates where id = pg_temp.get('tpl')$$,
  $$values ('Release checklist', 'high', 'story', 6::numeric, 5)$$, 'with the shape of the task');
select is((select label_names from task_templates where id = pg_temp.get('tpl')), array['Docs', 'Ops'], 'its labels');
select is((select checklist from task_templates where id = pg_temp.get('tpl')), array['Tag the build', 'Write notes'], 'its checklist in order');
select is((select subtasks from task_templates where id = pg_temp.get('tpl')), array['Smoke test'], 'and its subtasks');
select pg_temp.act(1);
insert into ctx select 'wide', (save_task_as_template(pg_temp.get('task'), 'Company release', true)).id;
select is((select project_id from task_templates where id = pg_temp.get('wide')), null, 'an owner can offer it to every project');

-- Visibility and writing
insert into ctx select 'hidden_task', (create_task(pg_temp.get('secret'), 'Quiet')).id;
insert into ctx select 'hidden', (save_task_as_template(pg_temp.get('hidden_task'), 'Quiet')).id;
select pg_temp.act(3);
select results_eq($$select name from task_templates order by name$$, $$values ('Company release'), ('Release')$$,
  'a viewer reads templates of projects they can open, not of restricted ones');
select throws_ok($$insert into task_templates (workspace_id, project_id, name, title) values (pg_temp.get('ws'), pg_temp.get('p'), 'x', 'y')$$,
  '42501', null, 'and cannot add one');
update task_templates set name = 'Changed' where id = pg_temp.get('tpl');
select is((select name from task_templates where id = pg_temp.get('tpl')), 'Release', 'or change one');
select pg_temp.act(4);
select is((select count(*)::int from task_templates), 0, 'an outsider sees none');
select pg_temp.act(2);
update task_templates set name = 'Hijacked' where id = pg_temp.get('wide');
select is((select name from task_templates where id = pg_temp.get('wide')), 'Company release', 'a member cannot edit a workspace template');
select throws_ok($$update task_templates set project_id = null where id = pg_temp.get('tpl')$$, '42501', null, 'where a template lives cannot be changed');
insert into ctx select 'own', gen_random_uuid();
select lives_ok($$insert into task_templates (workspace_id, project_id, name, title) values (pg_temp.get('other_ws'), pg_temp.get('p'), 'Typed', 'Typed task')$$,
  'an editor can write one by hand');
select is((select workspace_id from task_templates where name = 'Typed'), pg_temp.get('ws'), 'and it belongs to the project''s workspace, whatever was sent');
select throws_ok($$update task_templates set checklist = array[''] where id = pg_temp.get('tpl')$$, '23514', null, 'blank checklist lines are refused');
select throws_ok($$update task_templates set subtasks = array_fill('x'::text, array[31]) where id = pg_temp.get('tpl')$$, '23514', null, 'lists are bounded');
select throws_ok($$update task_templates set label_names = array['A'] , label_colors = '{}' where id = pg_temp.get('tpl')$$, '23514', null, 'labels keep their colours');

-- Using
insert into labels (project_id, name, color) values (pg_temp.get('q'), 'ops', 'red');
insert into ctx select 'made', (create_task_from_template(pg_temp.get('wide'), pg_temp.get('q'))).id;
select results_eq($$select title, priority::text, type::text, estimate_hours, story_points, description_text, due_date, start_date from tasks where id = pg_temp.get('made')$$,
  $$values ('Release checklist', 'high', 'story', 6::numeric, 5, 'Steps', null::date, null::date)$$, 'the new task takes the template''s shape, without dates');
select results_eq($$select l.name, l.color from task_labels tl join labels l on l.id = tl.label_id where tl.task_id = pg_temp.get('made') order by lower(l.name)$$,
  $$values ('Docs', 'sky'), ('ops', 'red')$$, 'an existing label is reused and a missing one is made');
select results_eq($$select content, is_done from checklist_items where task_id = pg_temp.get('made') order by position$$,
  $$values ('Tag the build', false), ('Write notes', false)$$, 'the checklist starts unticked');
select is((select array_agg(title) from tasks where parent_task_id = pg_temp.get('made')), array['Smoke test'], 'subtasks are created');
select is((select count(*)::int from comments where task_id = pg_temp.get('made'))
  + (select count(*)::int from time_entries where task_id = pg_temp.get('made'))
  + (select count(*)::int from task_assignees where task_id = pg_temp.get('made')), 0, 'no talk, time or people come along');
insert into ctx select 'typed', (create_task_from_template(pg_temp.get('tpl'), pg_temp.get('p'), 'Release 2', null, 'low', null, current_date + 5)).id;
select results_eq($$select title, priority::text, due_date from tasks where id = pg_temp.get('typed')$$,
  $$values ('Release 2', 'low', current_date + 5)$$, 'what the person typed wins over the template');
select throws_ok($$select create_task_from_template(pg_temp.get('tpl'), pg_temp.get('q'))$$, '42501', null, 'a project template stays in its project');
select throws_ok($$select create_task_from_template(pg_temp.get('hidden'), pg_temp.get('p'))$$, '42501', null, 'a restricted project''s template cannot be borrowed');
select pg_temp.act(1);
select throws_ok($$select create_task_from_template(pg_temp.get('wide'), pg_temp.get('far'))$$, '42501', null, 'nor carried to another workspace');
select pg_temp.act(3);
select throws_ok($$select create_task_from_template(pg_temp.get('wide'), pg_temp.get('p'))$$, '42501', null, 'a viewer cannot create from one');
select pg_temp.act(4);
select throws_ok($$select create_task_from_template(pg_temp.get('wide'), pg_temp.get('p'))$$, '42501', null, 'nor an outsider');

-- Archiving and removal
select pg_temp.act(2);
update task_templates set archived_at = now() where id = pg_temp.get('tpl');
select throws_ok($$select create_task_from_template(pg_temp.get('tpl'), pg_temp.get('p'))$$, 'P0001', 'That template is archived', 'an archived template is not offered');
delete from task_templates where id = pg_temp.get('tpl');
select is((select count(*)::int from task_templates where id = pg_temp.get('tpl')), 0, 'and can be deleted by an editor');
reset role;
select is((select count(*)::int from tasks where id = pg_temp.get('made')), 1, 'tasks made from templates stay');
delete from projects where id = pg_temp.get('secret');
select is((select count(*)::int from task_templates where id = pg_temp.get('hidden')), 0, 'project templates go with their project');

select * from finish();
rollback;
