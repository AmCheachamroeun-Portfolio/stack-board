-- GitHub development links and project repositories.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(31);

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('d0000000-0000-4000-8000-000000000001', 'dev-owner@test.dev', now(), '{"full_name":"Dev Owner"}'),
  ('d0000000-0000-4000-8000-000000000002', 'dev-viewer@test.dev', now(), '{"full_name":"Dev Viewer"}'),
  ('d0000000-0000-4000-8000-000000000003', 'dev-outsider@test.dev', now(), '{"full_name":"Dev Outsider"}'),
  ('d0000000-0000-4000-8000-000000000004', 'dev-member@test.dev', now(), '{"full_name":"Dev Member"}');

create temp table ctx (key text primary key, value text);
grant all on ctx to authenticated;
create function pg_temp.act(who int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', 'd0000000-0000-4000-8000-00000000000' || who, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.get(k text) returns uuid language sql stable as $$ select value::uuid from ctx where key = k $$;
create function pg_temp.link(u text) returns void language sql as $$
  insert into development_links (task_id, project_id, url) values (pg_temp.get('t'), pg_temp.get('p'), u);
$$;

set local role authenticated;
select pg_temp.act(1);
insert into ctx select 'ws', create_workspace('Dev links');
reset role;
insert into workspace_members (workspace_id, user_id, role) values
  (pg_temp.get('ws'), 'd0000000-0000-4000-8000-000000000002', 'viewer'),
  (pg_temp.get('ws'), 'd0000000-0000-4000-8000-000000000004', 'member');
set local role authenticated;
select pg_temp.act(1);
insert into ctx select 'p', create_project(pg_temp.get('ws'), 'Code', 'CODE');
insert into ctx select 't', (create_task(pg_temp.get('p'), 'Wire it up')).id;

-- Each kind of address is read from the URL itself.
select pg_temp.link('https://github.com/acme/web');
select pg_temp.link('https://github.com/acme/web/issues/7');
select pg_temp.link('http://www.GitHub.com/acme/web/pull/12/files?diff=split#r1');
select pg_temp.link('https://github.com/acme/web/commit/ABCDEF1234567');
select pg_temp.link('https://github.com/acme/web/tree/feature/login-form');
select pg_temp.link('https://github.com/acme/web.git/releases/tag/v1.2.0');
select is((select string_agg(kind || ':' || coalesce(reference, '-'), ' ' order by kind) from development_links),
  'branch:feature/login-form commit:abcdef1234567 issue:7 pull_request:12 release:v1.2.0 repository:-', 'six kinds are recognised');
select is((select url from development_links where kind = 'pull_request'), 'https://github.com/acme/web/pull/12', 'addresses are tidied');
select is((select url from development_links where kind = 'release'), 'https://github.com/acme/web/releases/tag/v1.2.0', 'and .git is dropped');
select is((select created_by from development_links where kind = 'issue'), 'd0000000-0000-4000-8000-000000000001'::uuid, 'the author is recorded');

select throws_ok($$select pg_temp.link('https://github.com/acme/web/issues/7')$$, '23505', null, 'the same link twice is refused');
select throws_ok($$select pg_temp.link('https://github.com/ACME/Web/issues/7/')$$, '23505', null, 'however it is spelled');
select throws_ok($$select pg_temp.link('https://github.com/acme/web/commit/abcdef1234567')$$, '23505', null, 'commit hashes ignore case');
select throws_ok($$select pg_temp.link('javascript:alert(1)')$$, 'P0001', null, 'scripts are refused');
select throws_ok($$select pg_temp.link('https://evil.example/github.com/a/b')$$, 'P0001', null, 'other hosts are refused');
select throws_ok($$select pg_temp.link('https://github.com.evil.example/a/b')$$, 'P0001', null, 'look-alike hosts are refused');
select throws_ok($$select pg_temp.link('https://user@github.com/a/b')$$, 'P0001', null, 'embedded credentials are refused');
select throws_ok($$select pg_temp.link('https://github.com:8443/a/b')$$, 'P0001', null, 'ports are refused');
select throws_ok($$select pg_temp.link('https://github.com/acme/web/tree/../../other')$$, 'P0001', null, 'dot segments are refused');
select throws_ok($$select pg_temp.link('https://github.com/acme/web/tree/%2E%2E/x')$$, 'P0001', null, 'even encoded');
select throws_ok($$select pg_temp.link('https://github.com/acme/web/settings')$$, 'P0001', null, 'other pages are refused');
select throws_ok($$select pg_temp.link('https://github.com/acme')$$, 'P0001', null, 'a profile is not a link kind');
select throws_ok($$insert into development_links (task_id, project_id, url, kind, repo_owner, repo_name)
  values (pg_temp.get('t'), pg_temp.get('p'), 'https://github.com/a/b', 'issue', 'x', 'y')$$, '42501', null, 'clients cannot claim a kind');

update development_links set url = 'https://github.com/acme/api/pull/3', title = '  Add endpoint  ' where kind = 'issue';
select is((select kind || ' ' || repo_name || ' ' || title from development_links where reference = '3'),
  'pull_request api Add endpoint', 'editing the address reads it again');
select is(jsonb_array_length(get_task(pg_temp.get('t')) -> 'development_links'), 6, 'the task lists its links');
select ok(exists (select 1 from activity_logs where task_id = pg_temp.get('t') and action = 'link.added' and meta ->> 'link' = 'acme/web#12'),
  'adding a link is recorded');

-- Permissions
select pg_temp.act(2);
select is((select count(*)::int from development_links), 6, 'a viewer can read');
select throws_ok($$select pg_temp.link('https://github.com/acme/web/issues/99')$$, '42501', null, 'but not add');
delete from development_links;
select is((select count(*)::int from development_links), 6, 'or remove');
select pg_temp.act(3);
select is((select count(*)::int from development_links), 0, 'an outsider sees nothing');
select throws_ok($$select pg_temp.link('https://github.com/acme/web/issues/99')$$, '42501', null, 'and cannot add');

-- Repositories
select pg_temp.act(1);
insert into project_repositories (project_id, url) values (pg_temp.get('p'), 'https://github.com/acme/web.git');
select is((get_board(pg_temp.get('p')) -> 'repositories' -> 0 ->> 'url'), 'https://github.com/acme/web', 'the board lists repositories');
select throws_ok($$insert into project_repositories (project_id, url) values (pg_temp.get('p'), 'https://github.com/Acme/WEB')$$,
  '23505', null, 'once each');
select throws_ok($$insert into project_repositories (project_id, url) values (pg_temp.get('p'), 'https://github.com/acme/web/pull/1')$$,
  'P0001', null, 'only repositories');
select pg_temp.act(4);
select throws_ok($$insert into project_repositories (project_id, url) values (pg_temp.get('p'), 'https://github.com/acme/other')$$,
  '42501', null, 'a member who does not manage the project cannot attach one');

-- An archived project is read only.
reset role;
update projects set archived_at = now() where id = pg_temp.get('p');
set local role authenticated;
select pg_temp.act(1);
select throws_ok($$select pg_temp.link('https://github.com/acme/web/issues/100')$$, '42501', null, 'no new links once archived');
reset role;
delete from tasks where id = pg_temp.get('t');
select is((select count(*)::int from development_links where task_id = pg_temp.get('t')), 0, 'links go with their task');

select * from finish();
rollback;
