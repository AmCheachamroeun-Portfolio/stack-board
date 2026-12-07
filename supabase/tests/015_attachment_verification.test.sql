-- Unchecked files stay with their uploader, and a checked file cannot be swapped.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
-- This transaction emulates Storage API operations against metadata only.
set local storage.allow_delete_query = 'true';
select plan(27);

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('f5000000-0000-4000-8000-000000000001', 'at-owner@test.dev', now(), '{"full_name":"Ona Owner"}'),
  ('f5000000-0000-4000-8000-000000000002', 'at-member@test.dev', now(), '{"full_name":"Mia Member"}'),
  ('f5000000-0000-4000-8000-000000000003', 'at-viewer@test.dev', now(), '{"full_name":"Vee Viewer"}'),
  ('f5000000-0000-4000-8000-000000000004', 'at-outsider@test.dev', now(), '{"full_name":"Ozzy Outsider"}');

create temp table ctx (key text primary key, value text);
grant all on ctx to authenticated, service_role;
create function pg_temp.act(who int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', 'f5000000-0000-4000-8000-00000000000' || who, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.get(k text) returns uuid language sql stable as $$ select value::uuid from ctx where key = k $$;
create function pg_temp.path(file text) returns text language sql stable as $$
  select pg_temp.get('ws') || '/' || pg_temp.get('p') || '/' || pg_temp.get('task') || '/' || file;
$$;
create function pg_temp.upload(file text) returns text language sql as $$
  select format($q$insert into storage.objects (bucket_id, name, owner_id) values ('attachments', %L, %L)$q$, pg_temp.path(file), auth.uid()::text);
$$;
create function pg_temp.record(file text, label text default 'a.txt') returns text language sql as $$
  select format($q$insert into public.attachments (task_id, project_id, storage_path, file_name, mime_type, size_bytes)
    values ('%s', '%s', '%s', %L, 'text/plain', 3)$q$, pg_temp.get('task'), pg_temp.get('p'), pg_temp.path(file), label);
$$;
create function pg_temp.sees(file text) returns boolean language sql stable as $$
  select exists (select 1 from storage.objects where bucket_id = 'attachments' and name = pg_temp.path(file));
$$;
create function pg_temp.touched(statement text) returns bigint language plpgsql as $$
declare n bigint; begin execute statement; get diagnostics n = row_count; return n; end $$;
create function pg_temp.drop_object(file text) returns bigint language sql as $$
  select pg_temp.touched(format($q$delete from storage.objects where bucket_id = 'attachments' and name = '%s'$q$, pg_temp.path(file)));
$$;

set local role authenticated;
select pg_temp.act(1);
insert into ctx select 'ws', create_workspace('Files');
reset role;
insert into workspace_members (workspace_id, user_id, role) values
  (pg_temp.get('ws'), 'f5000000-0000-4000-8000-000000000002', 'member'),
  (pg_temp.get('ws'), 'f5000000-0000-4000-8000-000000000003', 'viewer');
set local role authenticated;
select pg_temp.act(1);
insert into ctx select 'p', create_project(pg_temp.get('ws'), 'Docs', 'DOC');
insert into ctx select 'task', (create_task(pg_temp.get('p'), 'Brief')).id;

select pg_temp.act(2);
select lives_ok(pg_temp.upload('one-a.txt'), 'a member uploads');
select lives_ok(pg_temp.record('one-a.txt'), 'and records the file');
select is((select check_status from attachments where storage_path = pg_temp.path('one-a.txt')), 'pending', 'new files are unchecked');
select throws_ok(format($$update attachments set check_status = 'passed' where storage_path = '%s'$$, pg_temp.path('one-a.txt')),
  '42501', null, 'the uploader cannot mark it checked');
select throws_ok(format($$insert into attachments (task_id, project_id, storage_path, file_name, mime_type, size_bytes, check_status)
  values ('%s', '%s', '%s', 'b.txt', 'text/plain', 3, 'passed')$$, pg_temp.get('task'), pg_temp.get('p'), pg_temp.path('two-b.txt')),
  '42501', null, 'or record it as checked');
select ok(pg_temp.sees('one-a.txt'), 'the uploader can read their own unchecked file');
select pg_temp.act(3);
select ok(not pg_temp.sees('one-a.txt'), 'nobody else can');
select is((select count(*)::int from attachments), 1, 'though the record is listed');
select pg_temp.act(1);
select ok(not pg_temp.sees('one-a.txt'), 'not even the owner of the workspace');

reset role;
set local role service_role;
update attachments set check_status = 'passed', verified_at = now() where storage_path = pg_temp.path('one-a.txt');
reset role;
set local role authenticated;
select pg_temp.act(3);
select ok(pg_temp.sees('one-a.txt'), 'a checked file is readable by people who can see the project');
select pg_temp.act(4);
select ok(not pg_temp.sees('one-a.txt'), 'but not by anyone outside it, even knowing the path');

-- A checked file cannot be swapped
select pg_temp.act(2);
select is(pg_temp.drop_object('one-a.txt'), 0::bigint, 'the uploader cannot remove an object that has a record');
select throws_ok(pg_temp.upload('one-a.txt'), '42501', null, 'or upload over a recorded path');
reset role;
-- Even if the object has gone, its recorded path takes no new upload.
delete from storage.objects where name = pg_temp.path('one-a.txt');
set local role authenticated;
select pg_temp.act(2);
select throws_ok(pg_temp.upload('one-a.txt'), '42501', null, 'a recorded path stays closed when the object is missing');
reset role;
insert into storage.objects (bucket_id, name, owner_id) values ('attachments', pg_temp.path('one-a.txt'), 'f5000000-0000-4000-8000-000000000002');
set local role authenticated;
select pg_temp.act(2);
select is(pg_temp.touched(format($$delete from attachments where storage_path = '%s'$$, pg_temp.path('one-a.txt'))), 1::bigint,
  'the record can be deleted');
select is(pg_temp.drop_object('one-a.txt'), 1::bigint, 'after which the object can be removed');

-- Names and paths
select throws_ok(pg_temp.upload('bad name.txt'), '42501', null, 'object names are limited to plain characters');
select throws_ok(pg_temp.upload('deeper/file.txt'), '42501', null, 'and to the four-part path');
select throws_ok(pg_temp.record('three.txt', E'invoice‮gpj.exe'), 'P0001', 'That file name contains characters that are not allowed',
  'direction override characters are refused');
select throws_ok(pg_temp.record('three.txt', '../etc/passwd'), 'P0001', 'That file name contains characters that are not allowed',
  'path separators are refused');
insert into storage.objects (bucket_id, name, owner_id) values ('attachments', pg_temp.path('three.txt'), auth.uid()::text);
select lives_ok(pg_temp.record('three.txt', 'Réunion (final) – ខ្មែរ.txt'), 'ordinary names in any language are kept');
select pg_temp.act(1);
select lives_ok(pg_temp.upload('mine.txt'), 'someone else uploads');
select pg_temp.act(2);
select throws_ok(pg_temp.record('mine.txt'), 'P0001', 'That file was uploaded by someone else', 'a record cannot adopt it');

-- Cleanup of uploads that never got a record
select throws_ok($$select list_orphan_attachment_objects()$$, '42501', null, 'listing orphans is for the server only');
reset role;
update storage.objects set created_at = now() - interval '2 days' where name = pg_temp.path('mine.txt');
set local role service_role;
select results_eq($$select list_orphan_attachment_objects()$$, $$select pg_temp.path('mine.txt')$$, 'old objects without a record are listed');
reset role;
select is((select column_default from information_schema.columns where table_name = 'attachments' and column_name = 'check_status'),
  '''pending''::text', 'new rows default to unchecked');
select ok((select count(*) from storage_deletion_queue where path = pg_temp.path('one-a.txt')) = 1, 'a deleted record queues its object');

select * from finish();
rollback;
