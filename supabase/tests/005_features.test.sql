-- Saved views, repeating tasks, templates and import.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(30);

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('f0000000-0000-4000-8000-000000000001', 'feat-owner@test.dev', now(), '{"full_name":"Fern Owner"}'),
  ('f0000000-0000-4000-8000-000000000002', 'feat-viewer@test.dev', now(), '{"full_name":"Finn Viewer"}'),
  ('f0000000-0000-4000-8000-000000000003', 'feat-outsider@test.dev', now(), '{"full_name":"Fay Outsider"}');

create temp table ctx (key text primary key, value text);
grant all on ctx to authenticated;
create function pg_temp.act(who int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', 'f0000000-0000-4000-8000-00000000000' || who, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.get(k text) returns uuid language sql stable as $$ select value::uuid from ctx where key = k $$;

set local role authenticated;
select pg_temp.act(1);
insert into ctx select 'ws', create_workspace('Features');
reset role;
insert into workspace_members (workspace_id, user_id, role) values (pg_temp.get('ws'), 'f0000000-0000-4000-8000-000000000002', 'viewer');
set local role authenticated;
select pg_temp.act(1);

-- Templates
insert into ctx select 'p', create_project_from_template('software', pg_temp.get('ws'), 'Soft', 'SOFT');
select is((select array_agg(name order by position)::text from board_columns where project_id = pg_temp.get('p')),
  '{Backlog,"To Do","In Progress","In Review",Done}', 'the software template creates its columns in order');
select is((select count(*)::int from labels where project_id = pg_temp.get('p')), 4, 'and its labels');
select ok((select sprints_enabled from projects where id = pg_temp.get('p')), 'with sprints switched on');
select lives_ok($$select create_project_from_template('bugs', pg_temp.get('ws'), 'Bugs', 'BUGS')$$, 'bug tracking template');
select lives_ok($$select create_project_from_template('personal', pg_temp.get('ws'), 'Me', 'ME')$$, 'personal template');
select lives_ok($$select create_project_from_template('team', pg_temp.get('ws'), 'Team', 'TEAM')$$, 'team template');
select throws_ok($$select create_project_from_template('nope', pg_temp.get('ws'), 'X', 'XX')$$, 'P0001', 'Unknown template', 'unknown templates are refused');
select pg_temp.act(2);
select throws_ok($$select create_project_from_template('team', pg_temp.get('ws'), 'V', 'VV')$$, '42501', null, 'a viewer cannot create from a template');

-- Import
select pg_temp.act(1);
insert into ctx select 'label', id from labels where project_id = pg_temp.get('p') and name = 'Bug';
insert into ctx select 'foreign', id from labels where name = 'Critical' limit 1;
select is(import_tasks(pg_temp.get('p'), jsonb_build_array(
  jsonb_build_object('title', 'Imported one', 'priority', 'high', 'story_points', 3, 'label_ids', jsonb_build_array(pg_temp.get('label'))),
  jsonb_build_object('title', 'Imported two', 'due_date', '2026-12-24', 'start_date', '2026-12-20'))), 2, 'rows are imported');
select is((select story_points from tasks where title = 'Imported one'), 3, 'with their fields');
select is((select count(*)::int from task_labels l join tasks t on t.id = l.task_id where t.title = 'Imported one'), 1, 'and labels');
select throws_ok($$select import_tasks(pg_temp.get('p'), jsonb_build_array(
  jsonb_build_object('title', 'Good row'), jsonb_build_object('title', 'Bad row', 'label_ids', jsonb_build_array(pg_temp.get('foreign')))))$$,
  '23503', null, 'a label from another project is refused');
select is((select count(*)::int from tasks where title = 'Good row'), 0, 'and nothing from that file is kept');
select pg_temp.act(2);
select throws_ok($$select import_tasks(pg_temp.get('p'), '[{"title":"x"}]')$$, '42501', null, 'a viewer cannot import');

-- Repeating tasks
select pg_temp.act(1);
insert into ctx select 'weekly', (create_task(pg_temp.get('p'), 'Standup notes', null, 'low', 'task', current_date)).id;
insert into checklist_items (task_id, project_id, content, is_done) values (pg_temp.get('weekly'), pg_temp.get('p'), 'Collect', true);
insert into task_recurrences (task_id, project_id, frequency, timezone) values (pg_temp.get('weekly'), pg_temp.get('p'), 'weekly', 'Asia/Phnom_Penh');
select throws_ok($$insert into task_recurrences (task_id, project_id, frequency, timezone)
  select id, project_id, 'daily', 'Mars/Olympus' from tasks where title = 'Imported one'$$, 'P0001', 'Unknown time zone', 'time zones are checked');
insert into ctx select 'done', id from board_columns where project_id = pg_temp.get('p') and category = 'completed';
insert into ctx select 'todo', id from board_columns where project_id = pg_temp.get('p') and name = 'To Do';
select move_task(pg_temp.get('weekly'), pg_temp.get('done'));
insert into ctx select 'next', next_task_id from task_recurrences where task_id = pg_temp.get('weekly');
select is((select due_date from tasks where id = pg_temp.get('next')),
  greatest(current_date, (now() at time zone 'Asia/Phnom_Penh')::date) + case when (now() at time zone 'Asia/Phnom_Penh')::date > current_date then 6 else 7 end,
  'completing creates the next week''s occurrence');
select is((select column_id from tasks where id = pg_temp.get('next')), pg_temp.get('todo'), 'in the first unstarted column');
select is((select bool_or(is_done) from checklist_items where task_id = pg_temp.get('next')), false, 'with its checklist unticked');
select is((select frequency from task_recurrences where task_id = pg_temp.get('next')), 'weekly', 'which carries the rule');
select ok((select jsonb_array_length(get_task_cards(pg_temp.get('p'), array[pg_temp.get('weekly')]) -> 'cards') = 2), 'the card refresh includes it');
select is(get_task(pg_temp.get('next')) -> 'recurrence' ->> 'frequency', 'weekly', 'the task panel can read the rule');
select move_task(pg_temp.get('weekly'), pg_temp.get('todo'));
select move_task(pg_temp.get('weekly'), pg_temp.get('done'));
select is((select count(*)::int from tasks where title = 'Standup notes'), 2, 'finishing the same task again creates no duplicate');

reset role;
select is(private.next_occurrence('monthly', date '2027-01-31', date '2027-01-31'), date '2027-02-28', 'month ends clamp');
select is(private.next_occurrence('monthly', date '2027-01-31', date '2027-02-28'), date '2027-03-31', 'without drifting afterwards');
select is(private.next_occurrence('daily', date '2027-01-01', date '2027-01-09'), date '2027-01-10', 'daily skips missed days');
select is(private.next_occurrence('weekly', date '2027-01-04', date '2027-01-20'), date '2027-01-25', 'weekly keeps its weekday');
set local role authenticated;

select pg_temp.act(2);
select throws_ok($$insert into task_recurrences (task_id, project_id, frequency) select id, project_id, 'daily' from tasks where title = 'Imported two'$$,
  '42501', null, 'a viewer cannot set a rule');

-- Saved views are private to their author.
insert into saved_views (project_id, name, settings) values (pg_temp.get('p'), 'Mine', '{"sort":"due"}');
select is((select count(*)::int from saved_views), 1, 'a viewer can save a view');
select pg_temp.act(1);
select is((select count(*)::int from saved_views), 0, 'which nobody else sees');
select pg_temp.act(3);
select throws_ok($$insert into saved_views (project_id, name, settings) values (pg_temp.get('p'), 'Peek', '{}')$$, '42501', null, 'outsiders cannot save views on a project');

select * from finish();
rollback;
