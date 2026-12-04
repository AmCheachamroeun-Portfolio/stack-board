-- Followers: who may follow, who is told, and that nobody is told twice.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(24);

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('e0000000-0000-4000-8000-000000000001', 'watch-owner@test.dev', now(), '{"full_name":"Wen Owner"}'),
  ('e0000000-0000-4000-8000-000000000002', 'watch-member@test.dev', now(), '{"full_name":"Mia Member"}'),
  ('e0000000-0000-4000-8000-000000000003', 'watch-viewer@test.dev', now(), '{"full_name":"Vic Viewer"}'),
  ('e0000000-0000-4000-8000-000000000004', 'watch-outsider@test.dev', now(), '{"full_name":"Out Sider"}');

create temp table ctx (key text primary key, value text);
grant all on ctx to authenticated;
create function pg_temp.act(who int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', 'e0000000-0000-4000-8000-00000000000' || who, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.get(k text) returns uuid language sql stable as $$ select value::uuid from ctx where key = k $$;
create function pg_temp.who(n int) returns uuid language sql immutable as $$ select ('e0000000-0000-4000-8000-00000000000' || n)::uuid $$;
-- What one person has been told about one task. Run outside row-level security.
create function pg_temp.told(person int, kind text) returns int language sql security definer as $$
  select count(*)::int from public.notifications
  where user_id = pg_temp.who(person) and task_id = pg_temp.get('t') and type::text = kind;
$$;
create function pg_temp.say(words text, mention int default null) returns void language sql as $$
  insert into comments (task_id, project_id, body, body_text) values (pg_temp.get('t'), pg_temp.get('p'),
    case when mention is null then '{"type":"doc","content":[]}'::jsonb else jsonb_build_object('type', 'doc', 'content', jsonb_build_array(
      jsonb_build_object('type', 'paragraph', 'content', jsonb_build_array(
        jsonb_build_object('type', 'mention', 'attrs', jsonb_build_object('id', pg_temp.who(mention), 'label', 'x')))))) end,
    words);
$$;

set local role authenticated;
select pg_temp.act(1);
insert into ctx select 'ws', create_workspace('Watch');
reset role;
insert into workspace_members (workspace_id, user_id, role) values
  (pg_temp.get('ws'), pg_temp.who(2), 'member'),
  (pg_temp.get('ws'), pg_temp.who(3), 'viewer');
set local role authenticated;
select pg_temp.act(1);
insert into ctx select 'p', create_project(pg_temp.get('ws'), 'Signals', 'SIG');
insert into ctx select 't', (create_task(pg_temp.get('p'), 'Watched')).id;
select is((select user_id from task_watchers where task_id = pg_temp.get('t')), pg_temp.who(1), 'creators follow their own tasks');
update notification_preferences set auto_follow = false where user_id = auth.uid();
select is((select count(*)::int from task_watchers where task_id = (create_task(pg_temp.get('p'), 'Quiet one')).id), 0, 'unless they prefer not to');

select pg_temp.act(3);
select lives_ok($$insert into task_watchers (task_id, project_id) values (pg_temp.get('t'), pg_temp.get('p'))$$, 'a viewer may follow');
select throws_ok($$insert into task_watchers (task_id, project_id, user_id) values (pg_temp.get('t'), pg_temp.get('p'), pg_temp.who(2))$$,
  '42501', null, 'but not sign someone else up');
delete from task_watchers where user_id = pg_temp.who(1);
select is((select count(*)::int from task_watchers where task_id = pg_temp.get('t')), 2, 'or remove another follower');
select pg_temp.act(4);
select throws_ok($$insert into task_watchers (task_id, project_id) values (pg_temp.get('t'), pg_temp.get('p'))$$, '42501', null, 'an outsider cannot follow');
select is((select count(*)::int from task_watchers), 0, 'or see who does');

-- The member is assigned and also follows.
select pg_temp.act(1);
insert into task_assignees (task_id, project_id, user_id) values (pg_temp.get('t'), pg_temp.get('p'), pg_temp.who(2));
select pg_temp.act(2);
insert into task_watchers (task_id, project_id) values (pg_temp.get('t'), pg_temp.get('p'));
select pg_temp.act(1);
select pg_temp.say('First');
select is(pg_temp.told(3, 'comment_added'), 1, 'a follower hears about a comment');
select is(pg_temp.told(2, 'comment_added'), 1, 'an assignee who also follows hears it once');
select is(pg_temp.told(1, 'comment_added'), 0, 'nobody is told about their own comment');
select move_task(pg_temp.get('t'),
  (select id from board_columns where project_id = pg_temp.get('p') and category = 'completed' limit 1));
select is(pg_temp.told(3, 'status_changed'), 1, 'completion reaches followers');
select is(pg_temp.told(2, 'status_changed'), 1, 'once for each person');
update tasks set due_date = current_date + 4 where id = pg_temp.get('t');
select is(pg_temp.told(3, 'task_updated'), 1, 'so does a new due date');
select is(pg_temp.told(2, 'task_updated'), 1, 'for the assignee too');
update tasks set priority = 'urgent' where id = pg_temp.get('t');
select is(pg_temp.told(3, 'task_updated'), 1, 'changes close together stay one entry');
reset role;
select is((select data ->> 'change' from notifications where user_id = pg_temp.who(3) and type = 'task_updated'), 'priority', 'showing the latest');
set local role authenticated;
select pg_temp.act(1);
update tasks set description_text = 'typing' where id = pg_temp.get('t');
select pg_temp.say('Look', 3);
select is(pg_temp.told(3, 'comment_added') + pg_temp.told(3, 'task_mentioned'), 2, 'a mentioned follower gets the mention instead of a second comment notice');

-- Preferences
select pg_temp.act(3);
update notification_preferences set watched_updates = false where user_id = auth.uid();
select pg_temp.act(2);
update notification_preferences set watched_updates = false where user_id = auth.uid();
reset role;
delete from notifications where task_id = pg_temp.get('t');
set local role authenticated;
select pg_temp.act(1);
select pg_temp.say('Again');
update tasks set due_date = current_date + 9 where id = pg_temp.get('t');
select is(pg_temp.told(3, 'comment_added') + pg_temp.told(3, 'task_updated'), 0, 'followed-task updates can be switched off');
select is(pg_temp.told(2, 'comment_added'), 1, 'which leaves comments on your own assignments alone');
select is(pg_temp.told(2, 'task_updated'), 0, 'and silences date and priority changes');

-- Reading and losing access
select is(jsonb_array_length(get_task(pg_temp.get('t')) -> 'followers'), 3, 'the task lists its followers');
update projects set visibility = 'restricted' where id = pg_temp.get('p');
select is(jsonb_array_length(get_task(pg_temp.get('t')) -> 'followers'), 1, 'not the ones who can no longer open it');
reset role;
delete from workspace_members where workspace_id = pg_temp.get('ws') and user_id = pg_temp.who(3);
select is((select count(*)::int from task_watchers where user_id = pg_temp.who(3)), 0, 'leaving the workspace ends following');
delete from tasks where id = pg_temp.get('t');
select is((select count(*)::int from task_watchers where task_id = pg_temp.get('t')), 0, 'followers go with their task');

select * from finish();
rollback;
