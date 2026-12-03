-- Account recovery and the set-based read policies. Runs inside a transaction and rolls back.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(19);

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('c0000000-0000-4000-8000-000000000001', 'legacy@test.dev', now(), '{"name":"Lee Legacy"}'),
  ('c0000000-0000-4000-8000-000000000002', 'noprefs@test.dev', now(), '{"full_name":"Nia Noprefs"}'),
  ('c0000000-0000-4000-8000-000000000003', 'lead@test.dev', now(), '{"full_name":"Lou Lead"}'),
  ('c0000000-0000-4000-8000-000000000004', 'plain@test.dev', now(), '{"full_name":"Pat Plain"}');

create temp table ctx (key text primary key, value text);
grant all on ctx to authenticated;
create function pg_temp.act(who int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', 'c0000000-0000-4000-8000-00000000000' || who, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.get(k text) returns uuid language sql stable as $$ select value::uuid from ctx where key = k $$;

-- Reproduce an account that predates the sign-up trigger: an auth user with nothing behind it.
delete from workspaces where created_by = 'c0000000-0000-4000-8000-000000000001';
delete from profiles where id = 'c0000000-0000-4000-8000-000000000001';
-- A partly set up account.
delete from user_preferences where user_id = 'c0000000-0000-4000-8000-000000000002';
delete from notification_preferences where user_id = 'c0000000-0000-4000-8000-000000000002';

set local role authenticated;
select pg_temp.act(1);
select is(get_context() -> 'profile', 'null'::jsonb, 'a legacy account has no profile to show');
select is(ensure_account(), true, 'the owner of the account can repair it');
select is(get_context() -> 'profile' ->> 'full_name', 'Lee Legacy', 'the name comes from the sign-in metadata');
select is(jsonb_array_length(get_context() -> 'workspaces'), 1, 'a personal workspace is created');
select is(get_context() -> 'workspaces' -> 0 ->> 'role', 'owner', 'the person owns it');
select is(get_context() -> 'preferences' ->> 'last_workspace_id', get_context() -> 'workspaces' -> 0 ->> 'id', 'preferences point at it');
select is(ensure_account(), false, 'running the repair again changes nothing');
select is((select count(*)::int from workspaces), 1, 'and creates no duplicate workspace');
select throws_ok($$select private.ensure_account('c0000000-0000-4000-8000-000000000002')$$, '42501', null, 'nobody can repair someone else''s account');

select pg_temp.act(2);
select is(ensure_account(), true, 'missing preferences are restored');
select is((select count(*)::int from workspaces), 1, 'an existing workspace is kept rather than duplicated');

-- A signed token whose account no longer exists creates nothing.
select pg_temp.act(9);
select is(ensure_account(), false, 'a deleted account is not recreated');

select set_config('request.jwt.claims', '', true);
select throws_ok($$select ensure_account()$$, '42501', null, 'a signed-out caller is refused');
reset role;
set local role anon;
select throws_ok($$select ensure_account()$$, '42501', null, 'the anonymous role cannot execute the repair');

-- The set-based read rule must agree with the per-project rule for every person and project.
set local role authenticated;
select pg_temp.act(3);
insert into ctx select 'ws', create_workspace('Parity');
reset role;
insert into workspace_members (workspace_id, user_id, role) values
  (pg_temp.get('ws'), 'c0000000-0000-4000-8000-000000000001', 'member'),
  (pg_temp.get('ws'), 'c0000000-0000-4000-8000-000000000002', 'viewer');
set local role authenticated;
select pg_temp.act(3);
insert into ctx select 'open', create_project(pg_temp.get('ws'), 'Open', 'OPEN');
insert into ctx select 'secret', create_project(pg_temp.get('ws'), 'Secret', 'SEC', '', 'lock', 'slate', 'restricted');
insert into project_members (project_id, workspace_id, user_id) values (pg_temp.get('secret'), pg_temp.get('ws'), 'c0000000-0000-4000-8000-000000000002');
reset role;

create function pg_temp.disagreements() returns int language plpgsql as $$
declare u uuid; n int := 0; d int;
begin
  for u in select id from auth.users loop
    perform set_config('request.jwt.claims', json_build_object('sub', u)::text, true);
    select count(*) into d from public.projects p
      where private.user_can_view_project(p.id, u) <> (p.id in (select private.viewable_project_ids()));
    n := n + d;
  end loop;
  return n;
end $$;
select is(pg_temp.disagreements(), 0, 'set-based visibility matches the per-project rule');

set local role authenticated;
select pg_temp.act(1);
select is((select count(*)::int from projects where id = pg_temp.get('secret')), 0, 'a member still cannot see a restricted project');
select pg_temp.act(2);
select is((select count(*)::int from projects where id = pg_temp.get('secret')), 1, 'an explicit project member can');
select pg_temp.act(4);
select is((select count(*)::int from projects where workspace_id = pg_temp.get('ws')), 0, 'an outsider sees none of them');
select is((select count(*)::int from board_columns where project_id in (pg_temp.get('open'), pg_temp.get('secret'))), 0, 'nor their columns');

select * from finish();
rollback;
