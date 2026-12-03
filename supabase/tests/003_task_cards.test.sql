-- Targeted card refresh: same data as the board, and no more access than the board gives.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(10);

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('d0000000-0000-4000-8000-000000000001', 'cards@test.dev', now(), '{"full_name":"Cara Cards"}'),
  ('d0000000-0000-4000-8000-000000000002', 'nosy@test.dev', now(), '{"full_name":"Nils Nosy"}');

create temp table ctx (key text primary key, value text);
grant all on ctx to authenticated;
create function pg_temp.act(who int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', 'd0000000-0000-4000-8000-00000000000' || who, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.get(k text) returns uuid language sql stable as $$ select value::uuid from ctx where key = k $$;
create function pg_temp.cards(variadic k text[]) returns jsonb language sql as $$
  select public.get_task_cards(pg_temp.get('project'), array(select pg_temp.get(x) from unnest(k) x));
$$;

set local role authenticated;
select pg_temp.act(1);
insert into ctx select 'ws', create_workspace('Cards');
insert into ctx select 'project', create_project(pg_temp.get('ws'), 'Cards', 'CRD');
insert into ctx select 'other', create_project(pg_temp.get('ws'), 'Other', 'OTH');
insert into ctx select 'blocker', (create_task(pg_temp.get('project'), 'Blocker')).id;
insert into ctx select 'blocked', (create_task(pg_temp.get('project'), 'Blocked')).id;
insert into ctx select 'bystander', (create_task(pg_temp.get('project'), 'Bystander')).id;
insert into ctx select 'foreign', (create_task(pg_temp.get('other'), 'Foreign')).id;
insert into task_dependencies (blocking_task_id, blocked_task_id, project_id)
  values (pg_temp.get('blocker'), pg_temp.get('blocked'), pg_temp.get('project'));

select is(jsonb_array_length(pg_temp.cards('bystander') -> 'cards'), 1, 'only the requested card comes back');
select is(jsonb_array_length(pg_temp.cards('blocker') -> 'cards'), 2, 'with the tasks it blocks');
select is(
  pg_temp.cards('bystander') -> 'cards' -> 0,
  (select card from jsonb_array_elements(get_board(pg_temp.get('project')) -> 'tasks') card where card ->> 'id' = pg_temp.get('bystander')::text),
  'a refreshed card is identical to the one on the board');
select is(jsonb_array_length(pg_temp.cards('foreign') -> 'cards'), 0, 'a task from another project is not returned');
select is(
  jsonb_array_length(get_task_cards(pg_temp.get('project'), '{}', (select column_id from tasks where id = pg_temp.get('blocker'))) -> 'positions'),
  3, 'a column returns the position of each of its tasks');

update tasks set archived_at = now() where id = pg_temp.get('bystander');
select is(jsonb_array_length(pg_temp.cards('bystander') -> 'cards'), 0, 'an archived task is not returned');
select is(jsonb_array_length(pg_temp.cards('bystander') -> 'requested'), 1, 'but is listed as requested, so the app removes it');

select pg_temp.act(2);
select is(jsonb_array_length(pg_temp.cards('blocker', 'blocked') -> 'cards'), 0, 'an outsider gets no cards');
select is(
  get_task_cards(pg_temp.get('project'), '{}', gen_random_uuid()) -> 'positions', '[]'::jsonb, 'and no positions');

reset role;
set local role anon;
select throws_ok($$select get_task_cards(gen_random_uuid(), '{}')$$, '42501', null, 'the anonymous role cannot call it');

select * from finish();
rollback;
