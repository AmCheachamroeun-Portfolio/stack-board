begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(2);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select is(
  (select jsonb_array_length(search_workspace(id, 'conflict rules')->'tasks') from workspaces where name = 'Riverside Labs'),
  1, 'workspace search includes matching tasks in active projects'
);
update projects set archived_at = now() where key = 'FIELD';
select is(
  (select jsonb_array_length(search_workspace(id, 'conflict rules')->'tasks') from workspaces where name = 'Riverside Labs'),
  0, 'workspace search excludes tasks when their project is archived'
);

select * from finish();
rollback;
