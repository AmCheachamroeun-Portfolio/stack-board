-- avatar_path and logo_path are editable by their owner, but when the row is deleted the server removes the
-- file they name using its secret key. Without a check, a person could name someone else's picture and have it
-- deleted for them. Pictures may now only name files in the row's own folder, and only those are removed.

create or replace function private.queue_picture_cleanup() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  path text := coalesce(to_jsonb(old) ->> 'logo_path', to_jsonb(old) ->> 'avatar_path');
  folder text := case tg_table_name when 'profiles' then 'users/' else 'workspaces/' end || (to_jsonb(old) ->> 'id') || '/';
begin
  if starts_with(path, folder) then
    insert into public.storage_deletion_queue (bucket, path) values ('avatars', path);
  end if;
  return null;
end $$;

-- NOT VALID: applies to every new write without rejecting or rewriting any row that already exists.
alter table public.profiles add constraint profiles_avatar_in_own_folder
  check (avatar_path is null or starts_with(avatar_path, 'users/' || id::text || '/')) not valid;
alter table public.workspaces add constraint workspaces_logo_in_own_folder
  check (logo_path is null or starts_with(logo_path, 'workspaces/' || id::text || '/')) not valid;
