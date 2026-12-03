-- Account recovery.
-- The sign-up trigger creates a profile, preferences and a personal workspace. Accounts that already existed in
-- auth.users when the trigger was installed never got them, and the app failed on the missing profile.
-- This adds an idempotent repair, lets a signed-in person run it for themselves only, and repairs existing accounts.
-- It only inserts rows that are missing; nothing is overwritten or removed.

create function private.ensure_account(p_user uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  account record;
  display text;
  ws uuid;
  repaired integer := 0;
  n integer;
begin
  -- Two tabs signing in at once must not both create a personal workspace.
  perform pg_advisory_xact_lock(hashtextextended('stackboard:account:' || p_user::text, 0));

  select u.id, u.email, u.raw_user_meta_data into account from auth.users u where u.id = p_user;
  if not found then
    return false;
  end if;
  display := left(coalesce(nullif(btrim(account.raw_user_meta_data ->> 'full_name'), ''),
    nullif(btrim(account.raw_user_meta_data ->> 'name'), ''), nullif(split_part(coalesce(account.email, ''), '@', 1), ''),
    'New user'), 80);

  insert into public.profiles (id, email, full_name) values (p_user, lower(coalesce(account.email, '')), display)
    on conflict (id) do nothing;
  get diagnostics n = row_count; repaired := repaired + n;

  insert into public.notification_preferences (user_id) values (p_user) on conflict (user_id) do nothing;
  get diagnostics n = row_count; repaired := repaired + n;

  select m.workspace_id into ws from public.workspace_members m
    join public.workspaces w on w.id = m.workspace_id
    where m.user_id = p_user
    order by (w.archived_at is null) desc, w.is_personal desc, m.created_at
    limit 1;
  if ws is null then
    insert into public.workspaces (name, slug, is_personal, created_by)
      values (left(split_part(display, ' ', 1), 40) || '’s workspace', private.slugify(display), true, p_user)
      returning id into ws;
    insert into public.workspace_members (workspace_id, user_id, role) values (ws, p_user, 'owner');
    repaired := repaired + 1;
  end if;

  insert into public.user_preferences (user_id, last_workspace_id) values (p_user, ws) on conflict (user_id) do nothing;
  get diagnostics n = row_count; repaired := repaired + n;

  return repaired > 0;
end $$;
-- Takes an arbitrary user id, so only database owners may call it.
revoke execute on function private.ensure_account(uuid) from public, anon, authenticated;

-- What the app calls: repairs the caller's own account, never anyone else's.
create function public.ensure_account() returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  return private.ensure_account(private.require_user());
end $$;
revoke execute on function public.ensure_account() from public, anon;
grant execute on function public.ensure_account() to authenticated, service_role;

-- Repair accounts that are already incomplete. Soft-deleted auth users are left alone.
do $$
declare r record;
begin
  for r in
    select u.id from auth.users u
    where (to_jsonb(u) ->> 'deleted_at') is null and (
      not exists (select 1 from public.profiles p where p.id = u.id)
      or not exists (select 1 from public.notification_preferences n where n.user_id = u.id)
      or not exists (select 1 from public.user_preferences p where p.user_id = u.id)
      or not exists (select 1 from public.workspace_members m where m.user_id = u.id)
    )
  loop
    perform private.ensure_account(r.id);
  end loop;
end $$;
