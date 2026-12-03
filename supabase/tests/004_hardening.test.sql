-- A picture path can neither name nor delete another account's file.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(7);

insert into auth.users (id, email, email_confirmed_at) values
  ('e0000000-0000-4000-8000-000000000001', 'attacker@test.dev', now()),
  ('e0000000-0000-4000-8000-000000000002', 'victim@test.dev', now());

create temp table ctx (key text primary key, value text);
grant all on ctx to authenticated;
create function pg_temp.act(who int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', 'e0000000-0000-4000-8000-00000000000' || who, 'role', 'authenticated')::text, true);
$$;

set local role authenticated;
select pg_temp.act(1);
insert into ctx select 'ws', create_workspace('Attack');

select throws_ok(
  $$update profiles set avatar_path = 'users/e0000000-0000-4000-8000-000000000002/face.png' where id = auth.uid()$$,
  '23514', null, 'a profile cannot point at another person''s picture');
select throws_ok(
  $$update workspaces set logo_path = 'users/e0000000-0000-4000-8000-000000000002/face.png' where id = (select value::uuid from ctx where key = 'ws')$$,
  '23514', null, 'nor can a workspace');
select lives_ok(
  $$update profiles set avatar_path = 'users/e0000000-0000-4000-8000-000000000001/me.png' where id = auth.uid()$$,
  'a picture in your own folder is accepted');
select lives_ok(
  $$update workspaces set logo_path = 'workspaces/' || id || '/logo.png' where id = (select value::uuid from ctx where key = 'ws')$$,
  'as is a workspace logo in its folder');

-- Even a row that predates the constraint cannot cause another file to be removed.
reset role;
alter table profiles drop constraint profiles_avatar_in_own_folder;
update profiles set avatar_path = 'users/e0000000-0000-4000-8000-000000000002/face.png' where id = 'e0000000-0000-4000-8000-000000000001';
delete from workspaces where id = (select value::uuid from ctx where key = 'ws');
delete from workspaces where created_by = 'e0000000-0000-4000-8000-000000000001';
delete from profiles where id = 'e0000000-0000-4000-8000-000000000001';
select is((select count(*)::int from storage_deletion_queue where path like 'users/e0000000-0000-4000-8000-000000000002/%'), 0,
  'the other person''s file is never queued');
select is((select count(*)::int from storage_deletion_queue where path like 'workspaces/%/logo.png'), 1, 'the workspace''s own logo is');

-- Sanity: the owner's own picture is still cleaned up.
update profiles set avatar_path = 'users/e0000000-0000-4000-8000-000000000002/face.png' where id = 'e0000000-0000-4000-8000-000000000002';
delete from workspaces where created_by = 'e0000000-0000-4000-8000-000000000002';
delete from profiles where id = 'e0000000-0000-4000-8000-000000000002';
select is((select count(*)::int from storage_deletion_queue where path = 'users/e0000000-0000-4000-8000-000000000002/face.png'), 1,
  'a person''s own picture is removed with their profile');

select * from finish();
rollback;
