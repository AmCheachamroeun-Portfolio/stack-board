-- Daily deadline notifications through pg_cron where the extension is available (it is on hosted Supabase).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('stackboard-deadlines', '15 1 * * *', 'select public.run_deadline_notifications()');
  end if;
end $$;

-- Helper functions are internal. Only those that policies, constraints and read models call are executable.
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function
  private.role_in(uuid, uuid), private.is_member(uuid), private.is_admin(uuid),
  private.user_can_view_project(uuid, uuid), private.can_view_project(uuid), private.can_edit_project(uuid),
  private.can_manage_project(uuid), private.shares_workspace(uuid), private.to_uuid(text), private.doc_is_safe(jsonb),
  private.task_card(public.tasks), private.task_summary(public.tasks, public.projects), private.can_write_avatar(text)
  to authenticated, service_role;
