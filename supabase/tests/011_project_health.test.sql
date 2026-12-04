-- Project health: only project managers set it, the database records who and when, and nothing computes it.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(22);

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('f1000000-0000-4000-8000-000000000001', 'ph-owner@test.dev', now(), '{"full_name":"Ona Owner"}'),
  ('f1000000-0000-4000-8000-000000000002', 'ph-member@test.dev', now(), '{"full_name":"Mia Member"}'),
  ('f1000000-0000-4000-8000-000000000003', 'ph-viewer@test.dev', now(), '{"full_name":"Vee Viewer"}'),
  ('f1000000-0000-4000-8000-000000000004', 'ph-outsider@test.dev', now(), '{"full_name":"Ozzy Outsider"}');

create temp table ctx (key text primary key, value text);
grant all on ctx to authenticated;
create function pg_temp.act(who int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', 'f1000000-0000-4000-8000-00000000000' || who, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.get(k text) returns uuid language sql stable as $$ select value::uuid from ctx where key = k $$;
create function pg_temp.touched(statement text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute statement;
  get diagnostics n = row_count;
  return n;
end $$;

set local role authenticated;
select pg_temp.act(1);
insert into ctx select 'ws', create_workspace('Health');
reset role;
insert into workspace_members (workspace_id, user_id, role) values
  (pg_temp.get('ws'), 'f1000000-0000-4000-8000-000000000002', 'member'),
  (pg_temp.get('ws'), 'f1000000-0000-4000-8000-000000000003', 'viewer');
set local role authenticated;
select pg_temp.act(1);
insert into ctx select 'p', create_project(pg_temp.get('ws'), 'Launch', 'LCH');

-- A new project has no health: it is never guessed.
select results_eq($$select health, health_note, health_updated_at, health_updated_by from projects where id = pg_temp.get('p')$$,
  $$values (null::text, ''::text, null::timestamptz, null::uuid)$$, 'a new project has no health status');

-- Setting it
update projects set health = 'at_risk', health_note = E'  Vendor is late \n' where id = pg_temp.get('p');
select results_eq($$select health, health_note, health_updated_by::text, health_updated_at is not null from projects where id = pg_temp.get('p')$$,
  $$values ('at_risk', 'Vendor is late', 'f1000000-0000-4000-8000-000000000001', true)$$,
  'a manager sets health; the note is trimmed and the author and time are recorded');
select results_eq($$select action, meta ->> 'health', meta ->> 'from', actor_id::text, meta ? 'note' from activity_logs
    where project_id = pg_temp.get('p') and action = 'project.health'$$,
  $$values ('project.health', 'at_risk', null::text, 'f1000000-0000-4000-8000-000000000001', false)$$,
  'the change is logged without the explanation');

select throws_ok($$update projects set health = 'great' where id = pg_temp.get('p')$$, '23514', null, 'unknown statuses are refused');
select throws_ok($$update projects set health_note = repeat('a', 1001) where id = pg_temp.get('p')$$, '23514', null, 'the explanation is limited');
select throws_ok($$update projects set health_updated_by = 'f1000000-0000-4000-8000-000000000002' where id = pg_temp.get('p')$$,
  '42501', null, 'the author cannot be claimed by a client');
select throws_ok($$update projects set health_updated_at = now() - interval '1 year' where id = pg_temp.get('p')$$,
  '42501', null, 'the time cannot be claimed by a client');

-- Saving the same thing again is not a new status.
select set_config('test.before', (select health_updated_at::text from projects where id = pg_temp.get('p')), true);
update projects set health = 'at_risk', health_note = 'Vendor is late' where id = pg_temp.get('p');
select results_eq($$select count(*)::int from activity_logs where project_id = pg_temp.get('p') and action = 'project.health'$$,
  $$values (1)$$, 'saving an unchanged status logs nothing');

-- Unrelated project edits leave the stamp alone.
update projects set description = 'Ship it' where id = pg_temp.get('p');
select is((select health_updated_at::text from projects where id = pg_temp.get('p')), current_setting('test.before'),
  'editing other fields does not restamp health');

-- Clearing
update projects set health = null, health_note = 'left over' where id = pg_temp.get('p');
select results_eq($$select health, health_note from projects where id = pg_temp.get('p')$$,
  $$values (null::text, ''::text)$$, 'clearing the status clears its explanation');
select results_eq($$select meta ->> 'health', meta ->> 'from' from activity_logs
    where project_id = pg_temp.get('p') and action = 'project.health' order by id desc limit 1$$,
  $$values (null::text, 'at_risk')$$, 'clearing is logged');
update projects set health_note = 'No status given' where id = pg_temp.get('p');
select is((select health_note from projects where id = pg_temp.get('p')), '', 'an explanation without a status is not kept');

update projects set health = 'completed' where id = pg_temp.get('p');
select is((select health from projects where id = pg_temp.get('p')), 'completed',
  'Completed is a statement by a person and needs no finished tasks');

-- Who may not
select pg_temp.act(2);
select is(pg_temp.touched($$update projects set health = 'off_track' where id = pg_temp.get('p')$$), 0::bigint,
  'a member who does not manage the project cannot set health');
select is((select health from projects where id = pg_temp.get('p')), 'completed', 'a member can read it');
select pg_temp.act(3);
select is(pg_temp.touched($$update projects set health = 'off_track' where id = pg_temp.get('p')$$), 0::bigint, 'a viewer cannot set health');
select is((select health from projects where id = pg_temp.get('p')), 'completed', 'a viewer can read it');
select pg_temp.act(4);
select is(pg_temp.touched($$update projects set health = 'off_track' where id = pg_temp.get('p')$$), 0::bigint, 'an outsider cannot set health');
select is_empty($$select 1 from projects where id = pg_temp.get('p')$$, 'an outsider cannot read it');

-- A member who owns the project manages it.
select pg_temp.act(1);
update projects set owner_id = 'f1000000-0000-4000-8000-000000000002' where id = pg_temp.get('p');
select pg_temp.act(2);
select is(pg_temp.touched($$update projects set health = 'on_hold' where id = pg_temp.get('p')$$), 1::bigint,
  'the project owner may set health');

-- The board carries it, and a copy of the project starts without it.
select is((select get_board(pg_temp.get('p')) -> 'project' ->> 'health'), 'on_hold', 'the board includes health');
select pg_temp.act(1);
insert into ctx select 'copy', (duplicate_project(pg_temp.get('p'), 'Copy', 'CPY'))::text;
select results_eq($$select health, health_note from projects where id = pg_temp.get('copy')$$,
  $$values (null::text, ''::text)$$, 'a duplicated project starts with no health status');

select * from finish();
rollback;
