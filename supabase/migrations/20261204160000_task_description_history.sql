create table public.task_description_versions (
  task_id uuid not null references public.tasks(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  content_version integer not null,
  description jsonb check (private.doc_is_safe(description)),
  description_text text not null check (char_length(description_text) <= 50000),
  author_id uuid references public.profiles(id) on delete set null,
  recorded_at timestamptz not null default now(),
  primary key (task_id, content_version)
);
create index task_description_versions_project_idx on public.task_description_versions(project_id);
create index task_description_versions_author_idx on public.task_description_versions(author_id);

alter table public.task_description_versions enable row level security;
revoke all on public.task_description_versions from public, anon, authenticated;
grant select on public.task_description_versions to authenticated;
create policy task_description_versions_read on public.task_description_versions for select to authenticated
  using (
    private.can_view_project(project_id)
    and exists (
      select 1 from public.tasks t
      where t.id = task_description_versions.task_id and t.project_id = task_description_versions.project_id
    )
  );

-- The history and the saved description commit together. Existing descriptions get a baseline
-- without guessing the author or the date on which the description was written.
create function private.record_task_description() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if old.project_id = new.project_id and not exists (
      select 1 from public.task_description_versions v
      where v.task_id = old.id and v.project_id = old.project_id
    ) then
      insert into public.task_description_versions
        (task_id, project_id, content_version, description, description_text)
      values (old.id, old.project_id, old.content_version, old.description, old.description_text)
      on conflict do nothing;
    end if;
  elsif new.description is null then
    return null;
  end if;

  insert into public.task_description_versions
    (task_id, project_id, content_version, description, description_text, author_id)
  values (new.id, new.project_id, new.content_version, new.description, new.description_text,
    (select p.id from public.profiles p where p.id = auth.uid()));

  -- Keep the newest 100 snapshots per task across all projects.
  delete from public.task_description_versions v
  where v.task_id = new.id and v.content_version < (
    select h.content_version from public.task_description_versions h
    where h.task_id = new.id order by h.content_version desc offset 99 limit 1
  );
  return null;
end $$;

revoke execute on function private.record_task_description() from public, anon, authenticated;

create trigger task_description_created after insert on public.tasks
  for each row execute function private.record_task_description();
create trigger task_description_updated after update of description on public.tasks
  for each row when (old.description is distinct from new.description)
  execute function private.record_task_description();
