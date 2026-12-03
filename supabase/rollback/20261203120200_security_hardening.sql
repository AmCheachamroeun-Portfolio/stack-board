-- Manual rollback of 20261203120200. NOT a migration: nothing runs this automatically.
-- Run it only on purpose, in the SQL editor, after taking a backup. Reopens the picture-path weakness: prefer fixing forward.
-- Afterwards record it:  pnpm exec supabase migration repair --status reverted 20261203120200 --remote
begin;

alter table public.profiles drop constraint profiles_avatar_in_own_folder;
alter table public.workspaces drop constraint workspaces_logo_in_own_folder;

create or replace function private.queue_picture_cleanup() returns trigger
language plpgsql security definer set search_path = '' as $$
declare path text := coalesce(to_jsonb(old) ->> 'logo_path', to_jsonb(old) ->> 'avatar_path');
begin
  if path is not null then
    insert into public.storage_deletion_queue (bucket, path) values ('avatars', path);
  end if;
  return null;
end $$;

commit;
