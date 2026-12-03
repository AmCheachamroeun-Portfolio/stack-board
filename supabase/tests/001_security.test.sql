-- Row level security, role permissions and integrity rules. Runs inside a transaction and rolls back.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(51);

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('b0000000-0000-4000-8000-000000000001', 'owner@test.dev', now(), '{"full_name":"Olive Owner"}'),
  ('b0000000-0000-4000-8000-000000000002', 'admin@test.dev', now(), '{"full_name":"Ada Admin"}'),
  ('b0000000-0000-4000-8000-000000000003', 'member@test.dev', now(), '{"full_name":"Mo Member"}'),
  ('b0000000-0000-4000-8000-000000000004', 'viewer@test.dev', now(), '{"full_name":"Vi Viewer"}'),
  ('b0000000-0000-4000-8000-000000000005', 'outsider@test.dev', now(), '{"full_name":"Ozzy Outsider"}'),
  ('b0000000-0000-4000-8000-000000000006', 'guest@test.dev', now(), '{"full_name":"Gus Guest"}');

create temp table ctx (key text primary key, value text);
grant all on ctx to authenticated;
create function pg_temp.act(who int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', 'b0000000-0000-4000-8000-00000000000' || who, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.get(k text) returns uuid language sql stable as $$ select value::uuid from ctx where key = k $$;
create function pg_temp.affected(statement text) returns int language plpgsql as $$
declare n int; begin execute statement; get diagnostics n = row_count; return n; end $$;

select is((select count(*)::int from workspaces w join workspace_members m on m.workspace_id = w.id
  where w.is_personal and m.role = 'owner' and m.user_id::text like 'b0000000%'), 6, 'every new user gets a personal workspace');

set local role authenticated;
select pg_temp.act(1);
insert into ctx select 'ws', create_workspace('Acme');
reset role;
insert into workspace_members (workspace_id, user_id, role) values
  (pg_temp.get('ws'), 'b0000000-0000-4000-8000-000000000002', 'admin'),
  (pg_temp.get('ws'), 'b0000000-0000-4000-8000-000000000003', 'member'),
  (pg_temp.get('ws'), 'b0000000-0000-4000-8000-000000000004', 'viewer');
set local role authenticated;
select pg_temp.act(1);
insert into ctx select 'open', create_project(pg_temp.get('ws'), 'Open', 'OPEN');
insert into ctx select 'secret', create_project(pg_temp.get('ws'), 'Secret', 'SEC', '', 'lock', 'slate', 'restricted');
insert into ctx select 'task', (create_task(pg_temp.get('open'), 'First')).id;
insert into ctx select 'task2', (create_task(pg_temp.get('open'), 'Second')).id;
insert into ctx select 'hidden', (create_task(pg_temp.get('secret'), 'Hidden')).id;
select is((select number from tasks where id = pg_temp.get('task2')), 2, 'task numbers increase per project');
select is((select number from tasks where id = pg_temp.get('hidden')), 1, 'numbering is independent between projects');

-- Isolation
select pg_temp.act(5);
select is((select count(*)::int from workspaces where id = pg_temp.get('ws')), 0, 'outsider cannot see the workspace');
select is((select count(*)::int from projects), 0, 'outsider cannot see projects');
select is((select count(*)::int from tasks), 0, 'outsider cannot see tasks');
select is(get_board(pg_temp.get('open')), null, 'board query returns nothing to outsiders');
select throws_ok($$select create_task(pg_temp.get('open'), 'x')$$, '42501', null, 'outsider cannot create tasks');
select throws_ok($$select move_task(pg_temp.get('task'), gen_random_uuid())$$, '42501', null, 'outsider cannot move tasks');
select is((search_workspace(pg_temp.get('ws'), 'First') -> 'tasks'), '[]'::jsonb, 'search leaks nothing across workspaces');
select is((select count(*)::int from profiles), 1, 'outsider sees only their own profile');

-- Viewer
select pg_temp.act(4);
select is((select count(*)::int from tasks), 2, 'viewer reads workspace-visible tasks only');
select is(pg_temp.affected($$update tasks set title = 'hacked'$$), 0, 'viewer cannot update tasks');
select throws_ok($$select create_task(pg_temp.get('open'), 'x')$$, '42501', null, 'viewer cannot create tasks');
select throws_ok($$insert into comments (task_id, project_id, body, body_text) values (pg_temp.get('task'), pg_temp.get('open'), '{}', 'hi')$$, '42501', null, 'viewer cannot comment');
select throws_ok($$select move_task(pg_temp.get('task'), (select id from board_columns where project_id = pg_temp.get('open') limit 1))$$, '42501', null, 'viewer cannot move tasks');

-- Member and privilege escalation
select pg_temp.act(3);
select is((select count(*)::int from projects where id = pg_temp.get('secret')), 0, 'member cannot see a restricted project');
select is((select count(*)::int from tasks where id = pg_temp.get('hidden')), 0, 'member cannot see restricted tasks');
select is(pg_temp.affected($$update tasks set title = 'Renamed' where id = pg_temp.get('task')$$), 1, 'member can edit tasks');
select throws_ok($$update workspace_members set role = 'owner' where user_id = auth.uid()$$, '42501', null, 'member cannot write memberships directly');
select throws_ok($$select change_member_role(pg_temp.get('ws'), auth.uid(), 'admin')$$, '42501', null, 'member cannot promote themselves');
select throws_ok($$select create_invitation(pg_temp.get('ws'), 'x@test.dev')$$, '42501', null, 'member cannot invite');
select throws_ok($$update tasks set project_id = pg_temp.get('secret')$$, '42501', null, 'project_id cannot be mass assigned');
select throws_ok($$update projects set task_counter = 0$$, '42501', null, 'task counter is not writable');
select throws_ok($$insert into project_members (project_id, workspace_id, user_id) values (pg_temp.get('secret'), pg_temp.get('ws'), auth.uid())$$, '42501', null, 'member cannot add themselves to a restricted project');
select throws_ok($$select run_deadline_notifications()$$, '42501', null, 'scheduled job is not callable by users');
select throws_ok($$insert into notifications (user_id, workspace_id, type) values (auth.uid(), pg_temp.get('ws'), 'comment_added')$$, '42501', null, 'notifications cannot be forged');

-- Admin limits and ownership safety
select pg_temp.act(2);
select throws_ok($$select change_member_role(pg_temp.get('ws'), 'b0000000-0000-4000-8000-000000000003', 'admin')$$, '42501', null, 'admin cannot create admins');
select throws_ok($$select remove_member(pg_temp.get('ws'), 'b0000000-0000-4000-8000-000000000001')$$, 'P0001', null, 'owner cannot be removed');
select throws_ok($$select delete_workspace(pg_temp.get('ws'))$$, '42501', null, 'admin cannot delete the workspace');
reset role;
select throws_ok($$delete from workspace_members where workspace_id = pg_temp.get('ws') and role = 'owner'; set constraints all immediate$$, 'P0001', null, 'a workspace cannot lose its owner');
set constraints all deferred;
set local role authenticated;

-- Cross-project references
select pg_temp.act(1);
select throws_ok($$select create_task(pg_temp.get('open'), 'x', (select id from board_columns where project_id = pg_temp.get('secret') limit 1))$$, 'P0001', null, 'cannot place a task in another project''s column');
select throws_ok($$update tasks set parent_task_id = pg_temp.get('hidden') where id = pg_temp.get('task')$$, '23503', null, 'cannot parent across projects');
select throws_ok($$insert into task_assignees (task_id, project_id, user_id) values (pg_temp.get('task'), pg_temp.get('open'), 'b0000000-0000-4000-8000-000000000005')$$, 'P0001', null, 'cannot assign an outsider');
insert into task_dependencies values (pg_temp.get('task'), pg_temp.get('task2'), pg_temp.get('open'));
select throws_ok($$insert into task_dependencies values (pg_temp.get('task2'), pg_temp.get('task'), pg_temp.get('open'))$$, 'P0001', null, 'dependency cycles are rejected');
select throws_ok($$update tasks set description = '{"type":"doc","content":[{"type":"text","text":"x","marks":[{"type":"link","attrs":{"href":"javascript:alert(1)"}}]}]}' where id = pg_temp.get('task')$$, '23514', null, 'script links are rejected');

-- Ordering
select move_task(pg_temp.get('task2'), (select column_id from tasks where id = pg_temp.get('task')), pg_temp.get('task'));
select ok((select position from tasks where id = pg_temp.get('task2')) < (select position from tasks where id = pg_temp.get('task')), 'move before places the task first');
select move_task(pg_temp.get('task'), (select id from board_columns where project_id = pg_temp.get('open') and category = 'completed'));
select isnt((select completed_at from tasks where id = pg_temp.get('task')), null, 'moving to a done column completes the task');

-- Notifications and mentions
insert into task_assignees (task_id, project_id, user_id) values (pg_temp.get('task2'), pg_temp.get('open'), 'b0000000-0000-4000-8000-000000000003');
insert into comments (task_id, project_id, body, body_text) values (pg_temp.get('hidden'), pg_temp.get('secret'),
  '{"type":"doc","content":[{"type":"mention","attrs":{"id":"b0000000-0000-4000-8000-000000000003"}}]}', '@Mo');
select pg_temp.act(3);
select is((select count(*)::int from notifications where type = 'task_assigned'), 1, 'assignment notifies the assignee');
select is((select count(*)::int from notifications where type = 'task_mentioned'), 0, 'mentions never reach people without access');

-- Invitations are bound to an address and single use
select pg_temp.act(1);
insert into ctx select 'token', create_invitation(pg_temp.get('ws'), 'guest@test.dev', 'member') ->> 'token';
select throws_ok($$select token_hash from workspace_invitations$$, '42501', null, 'token hashes are not readable');
select pg_temp.act(5);
select throws_ok($$select respond_to_invitation(true, null, (select value from ctx where key = 'token'))$$, 'P0001', null, 'another account cannot use the invitation');
select is(get_invitation((select value from ctx where key = 'token')) ->> 'status', 'wrong_account', 'details stay hidden from other accounts');
select pg_temp.act(6);
select is(respond_to_invitation(true, null, (select value from ctx where key = 'token')), pg_temp.get('ws'), 'invited address can accept');
select throws_ok($$select respond_to_invitation(true, null, (select value from ctx where key = 'token'))$$, 'P0001', null, 'invitation cannot be reused');

-- Storage
select pg_temp.act(3);
select lives_ok(format($$insert into storage.objects (bucket_id, name) values ('attachments', '%s/%s/%s/a.txt')$$, pg_temp.get('ws'), pg_temp.get('open'), pg_temp.get('task')), 'member can upload to an accessible task');
select throws_ok(format($$insert into storage.objects (bucket_id, name) values ('attachments', '%s/%s/%s/b.txt')$$, pg_temp.get('ws'), pg_temp.get('secret'), pg_temp.get('hidden')), '42501', null, 'cannot upload into a restricted project');
select pg_temp.act(4);
select throws_ok(format($$insert into storage.objects (bucket_id, name) values ('attachments', '%s/%s/%s/c.txt')$$, pg_temp.get('ws'), pg_temp.get('open'), pg_temp.get('task')), '42501', null, 'viewer cannot upload');
select pg_temp.act(5);
select is((select count(*)::int from storage.objects where bucket_id = 'attachments'), 0, 'outsider cannot list attachments');

reset role;
select is((select count(*)::int from pg_tables where schemaname = 'public' and not rowsecurity), 0, 'every public table has row level security');
select is((select count(*)::int from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public'), 0, 'anonymous role has no table access');

select * from finish();
rollback;
