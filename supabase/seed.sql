-- Local development seed only (`supabase db reset`). Fictional people, example.com addresses.
-- Every account uses the password: stackboard-dev
create extension if not exists pgcrypto with schema extensions;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', u.id::uuid, 'authenticated', 'authenticated', u.email,
  extensions.crypt('stackboard-dev', extensions.gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', u.name), now(), now(), '', '', '', ''
from (values
  ('a0000000-0000-4000-8000-000000000001', 'maya@example.com', 'Maya Chen'),
  ('a0000000-0000-4000-8000-000000000002', 'dara@example.com', 'Dara Kim'),
  ('a0000000-0000-4000-8000-000000000003', 'sam@example.com', 'Sam Okafor'),
  ('a0000000-0000-4000-8000-000000000004', 'lena@example.com', 'Lena Ortiz')
) as u(id, email, name);

insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), id, id::text, 'email', jsonb_build_object('sub', id::text, 'email', email), now(), now(), now()
from auth.users where email like '%@example.com';

do $$
declare
  maya uuid := 'a0000000-0000-4000-8000-000000000001';
  dara uuid := 'a0000000-0000-4000-8000-000000000002';
  sam  uuid := 'a0000000-0000-4000-8000-000000000003';
  lena uuid := 'a0000000-0000-4000-8000-000000000004';
  ws uuid; app uuid; web uuid; hiring uuid; sprint uuid; t public.tasks; r record; lbl_design uuid; lbl_api uuid;
begin
  update public.profiles set onboarded_at = now() where id in (maya, dara, sam, lena);
  perform set_config('request.jwt.claims', json_build_object('sub', maya)::text, true);
  ws := public.create_workspace('Riverside Labs', 'layers', 'viridian');
  insert into public.workspace_members (workspace_id, user_id, role) values (ws, dara, 'admin'), (ws, sam, 'member'), (ws, lena, 'viewer');
  update public.user_preferences set last_workspace_id = ws where user_id in (maya, dara, sam, lena);

  app := public.create_project(ws, 'Field Notes App', 'FIELD', 'Offline-friendly note capture for survey teams.', 'smartphone', 'viridian', 'workspace', current_date - 20, current_date + 40, true);
  web := public.create_project(ws, 'Website Refresh', 'WEB', 'New marketing site and documentation.', 'globe', 'sky', 'workspace', current_date - 5, current_date + 25, false);
  hiring := public.create_project(ws, 'Hiring Plan', 'HIRE', 'Interview loops for the platform team.', 'users', 'amber', 'restricted', null, null, false);

  insert into public.labels (project_id, name, color) values (app, 'Design', 'violet') returning id into lbl_design;
  insert into public.labels (project_id, name, color) values (app, 'API', 'sky') returning id into lbl_api;
  insert into public.sprints (project_id, name, goal, start_date, end_date)
    values (app, 'Sprint 1', 'Capture and sync a note end to end', current_date - 8, current_date + 6) returning id into sprint;

  for r in select * from (values
    ('Define offline sync conflict rules', 'Done', 'high', 'story', -4, 5, maya, true),
    ('Set up note editor screen', 'Done', 'medium', 'task', -2, 3, sam, true),
    ('Persist drafts locally', 'In Review', 'high', 'feature', 1, 5, sam, true),
    ('Sync queue retries on reconnect', 'In Progress', 'urgent', 'feature', -1, 8, dara, true),
    ('Photo attachments from camera', 'In Progress', 'medium', 'story', 3, 5, maya, true),
    ('Crash when note title is empty', 'To Do', 'urgent', 'bug', 0, 2, sam, true),
    ('Map pin picker', 'To Do', 'medium', 'task', 6, 3, null::uuid, true),
    ('Export survey as PDF', 'Backlog', 'low', 'feature', null::int, 8, null, false),
    ('Team activity digest', 'Backlog', 'none', 'improvement', null, 3, null, false),
    ('Offline maps research', 'Backlog', 'low', 'task', null, null, dara, false)
  ) as v(title, col, priority, type, due, points, assignee, in_sprint) loop
    t := public.create_task(app, r.title, (select id from public.board_columns where project_id = app and name = r.col),
      r.priority::public.task_priority, r.type::public.task_type, current_date + r.due,
      case when r.in_sprint then sprint end, null, case when r.assignee is null then '{}'::uuid[] else array[r.assignee] end);
    update public.tasks set story_points = r.points where id = t.id;
  end loop;

  insert into public.task_labels (task_id, label_id, project_id)
    select id, lbl_api, app from public.tasks where project_id = app and number in (1, 3, 4);
  insert into public.task_labels (task_id, label_id, project_id)
    select id, lbl_design, app from public.tasks where project_id = app and number in (2, 5, 7);
  select * into t from public.tasks where project_id = app and number = 4;
  update public.tasks set description = '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Queued changes should retry with backoff when the device comes back online."}]},{"type":"bulletList","content":[{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Preserve ordering per note"}]}]},{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Surface permanent failures to the user"}]}]}]}]}',
    description_text = 'Queued changes should retry with backoff when the device comes back online. Preserve ordering per note. Surface permanent failures to the user.'
    where id = t.id;
  insert into public.checklist_items (task_id, project_id, content, is_done, position) values
    (t.id, app, 'Backoff schedule', true, 1), (t.id, app, 'Ordering guarantees', false, 2), (t.id, app, 'Failure banner', false, 3);
  insert into public.task_dependencies (blocking_task_id, blocked_task_id, project_id)
    select t.id, id, app from public.tasks where project_id = app and number = 5;
  perform set_config('request.jwt.claims', json_build_object('sub', dara)::text, true);
  insert into public.comments (task_id, project_id, author_id, body, body_text) values (t.id, app, dara,
    jsonb_build_object('type', 'doc', 'content', jsonb_build_array(jsonb_build_object('type', 'paragraph', 'content', jsonb_build_array(
      jsonb_build_object('type', 'mention', 'attrs', jsonb_build_object('id', maya, 'label', 'Maya Chen')),
      jsonb_build_object('type', 'text', 'text', ' can you check the backoff numbers?'))))),
    '@Maya Chen can you check the backoff numbers?');
  perform set_config('request.jwt.claims', json_build_object('sub', maya)::text, true);
  perform public.start_sprint(sprint);

  for r in select * from (values ('Audit current pages', 'Done', 'low'), ('Draft new information architecture', 'In Review', 'medium'),
    ('Homepage hero and navigation', 'In Progress', 'high'), ('Docs search', 'To Do', 'medium'), ('Pricing page copy', 'Backlog', 'none')
  ) as v(title, col, priority) loop
    perform public.create_task(web, r.title, (select id from public.board_columns where project_id = web and name = r.col),
      r.priority::public.task_priority, 'task', current_date + 9, null, null, array[sam]);
  end loop;
  perform public.create_task(hiring, 'Write interview rubric', null, 'medium', 'task', current_date + 12, null, null, array[maya]);

  -- Spread the sprint history over the past week so local burndown charts have a shape.
  update public.sprints set started_at = now() - interval '8 days' where id = sprint;
  update public.sprint_events set created_at = now() - interval '8 days' where sprint_id = sprint and done_points = 0 and done_count = 0;
  update public.sprint_events e set created_at = now() - ((1 + e.id % 6) || ' days')::interval where sprint_id = sprint and (done_points <> 0 or done_count <> 0);
  update public.tasks set completed_at = now() - ((number * 2) || ' days')::interval where project_id = app and completed_at is not null;
end $$;
