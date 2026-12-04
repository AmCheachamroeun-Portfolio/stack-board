-- Leave, unavailability and holidays: who may write them, and what the workload read returns.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(29);

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('f4000000-0000-4000-8000-000000000001', 'av-owner@test.dev', now(), '{"full_name":"Ona Owner"}'),
  ('f4000000-0000-4000-8000-000000000002', 'av-member@test.dev', now(), '{"full_name":"Mia Member"}'),
  ('f4000000-0000-4000-8000-000000000003', 'av-viewer@test.dev', now(), '{"full_name":"Vee Viewer"}'),
  ('f4000000-0000-4000-8000-000000000004', 'av-outsider@test.dev', now(), '{"full_name":"Ozzy Outsider"}');

create temp table ctx (key text primary key, value text);
grant all on ctx to authenticated;
create function pg_temp.act(who int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', 'f4000000-0000-4000-8000-00000000000' || who, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.get(k text) returns uuid language sql stable as $$ select value::uuid from ctx where key = k $$;
create function pg_temp.who(n int) returns uuid language sql immutable as $$ select ('f4000000-0000-4000-8000-00000000000' || n)::uuid $$;
create function pg_temp.load() returns jsonb language sql stable as $$ select get_workload(pg_temp.get('ws'), current_date, current_date + 13) $$;
create function pg_temp.touched(statement text) returns bigint language plpgsql as $$
declare n bigint; begin execute statement; get diagnostics n = row_count; return n; end $$;
create function pg_temp.away(person int, kind text, hours numeric default 0) returns text language sql as $$
  select format($q$insert into public.availability_exceptions (workspace_id, user_id, start_date, end_date, hours_per_day, kind)
    values ('%s', '%s', current_date + 1, current_date + 2, %s, '%s')$q$, pg_temp.get('ws'), pg_temp.who(person), hours, kind);
$$;

set local role authenticated;
select pg_temp.act(1);
insert into ctx select 'ws', create_workspace('Availability');
insert into ctx select 'p', create_project(pg_temp.get('ws'), 'Launch', 'LCH');
insert into milestones (project_id, name) values (pg_temp.get('p'), 'Beta');
reset role;
insert into workspace_members (workspace_id, user_id, role) values
  (pg_temp.get('ws'), pg_temp.who(2), 'member'), (pg_temp.get('ws'), pg_temp.who(3), 'viewer');
-- A row from before this migration has no kind of its own.
insert into availability_exceptions (workspace_id, user_id, start_date, end_date, hours_per_day)
  values (pg_temp.get('ws'), pg_temp.who(2), current_date + 5, current_date + 5, 4);
select is((select kind from availability_exceptions where workspace_id = pg_temp.get('ws')), 'adjustment',
  'existing entries are adjustments');
set local role authenticated;

-- A member records their own time away
select pg_temp.act(2);
select lives_ok(pg_temp.away(2, 'leave'), 'a member records their own leave');
select lives_ok(pg_temp.away(2, 'unavailable', 3), 'and a short absence');
select throws_ok(pg_temp.away(2, 'adjustment', 12), '42501', null, 'but cannot raise their own hours');
select throws_ok(pg_temp.away(1, 'leave'), '42501', null, 'or record time away for someone else');
select throws_ok(pg_temp.away(2, 'leave', 4), '23514', null, 'leave is a whole day');
select is(pg_temp.touched($$delete from availability_exceptions where kind = 'adjustment'$$), 0::bigint,
  'an adjustment made by an administrator stays');
select is(pg_temp.touched($$delete from availability_exceptions where kind = 'unavailable'$$), 1::bigint,
  'their own entry can be removed');
select pg_temp.act(3);
select throws_ok(pg_temp.away(3, 'leave'), '42501', null, 'a viewer cannot record anything');
select pg_temp.act(4);
select throws_ok(pg_temp.away(4, 'leave'), '42501', null, 'an outsider cannot add themselves');
select is((select count(*)::int from availability_exceptions), 0, 'an outsider reads nothing');
select pg_temp.act(1);
select lives_ok(pg_temp.away(2, 'adjustment', 10), 'an administrator may adjust anyone');
select throws_ok(pg_temp.away(2, 'holiday'), '23514', null, 'unknown kinds are refused');
insert into availability_exceptions (workspace_id, user_id, start_date, end_date, kind)
  values (pg_temp.get('ws'), pg_temp.who(1), current_date, current_date, 'leave');
select pg_temp.act(2);
select is(pg_temp.touched(format($$delete from availability_exceptions where user_id = '%s'$$, pg_temp.who(1))), 0::bigint,
  'a member cannot remove another person''s leave');

-- Holidays
select throws_ok(format($$insert into workspace_holidays (workspace_id, day, name) values ('%s', current_date + 4, 'Mine')$$, pg_temp.get('ws')),
  '42501', null, 'a member cannot declare a holiday');
select pg_temp.act(1);
select lives_ok(format($$insert into workspace_holidays (workspace_id, day, name) values ('%s', current_date + 4, '  Water Festival  ')$$, pg_temp.get('ws')),
  'an administrator can');
select is((select name from workspace_holidays), 'Water Festival', 'names are trimmed');
select throws_ok(format($$insert into workspace_holidays (workspace_id, day, name) values ('%s', current_date + 4, 'Again')$$, pg_temp.get('ws')),
  '23505', null, 'one holiday per date');
select throws_ok(format($$insert into workspace_holidays (workspace_id, day, name) values ('%s', current_date + 6, '   ')$$, pg_temp.get('ws')),
  '23514', null, 'a name is required');
select pg_temp.act(3);
select is((select count(*)::int from workspace_holidays), 1, 'every member sees holidays');
select is(pg_temp.touched($$delete from workspace_holidays$$), 0::bigint, 'a viewer cannot remove them');
select pg_temp.act(4);
select is((select count(*)::int from workspace_holidays), 0, 'an outsider sees none');

-- The workload read
select pg_temp.act(2);
select is(pg_temp.load() -> 'holidays' -> 0 ->> 'name', 'Water Festival', 'workload carries holidays');
select is((select count(*)::int from jsonb_array_elements(pg_temp.load() -> 'exceptions') e where e ? 'kind' and e ? 'created_by'), 4,
  'and says what each entry is and who wrote it');
select is((pg_temp.load() ->> 'can_record_own')::boolean, true, 'a member may record their own');
select is(pg_temp.load() ->> 'user_id', pg_temp.who(2)::text, 'the reader is named');
select is(pg_temp.load() -> 'milestones' -> 0 ->> 'project_id', pg_temp.get('p')::text,
  'the workspace view lists milestones with their project');
select pg_temp.act(3);
select is((pg_temp.load() ->> 'can_record_own')::boolean, false, 'a viewer may not');
reset role;
select ok(exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'time_entries'),
  'logged time is published for live updates');

select * from finish();
rollback;
