create table public.project_notes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  body jsonb check (private.doc_is_safe(body)),
  body_text text not null default '' check (char_length(body_text) <= 50000),
  search_document tsvector generated always as (
    setweight(to_tsvector('simple', title), 'A') || setweight(to_tsvector('simple', body_text), 'B')
  ) stored,
  author_id uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revision integer not null default 1
);

create index project_notes_project_order_idx on public.project_notes(project_id, updated_at desc, id desc);
create index project_notes_author_idx on public.project_notes(author_id);
create index project_notes_search_idx on public.project_notes using gin(search_document);

alter table public.project_notes enable row level security;
revoke all on public.project_notes from public, anon, authenticated;
grant select on public.project_notes to authenticated;
grant insert (project_id, title, body, body_text) on public.project_notes to authenticated;
grant update (title, body, body_text) on public.project_notes to authenticated;

create policy project_notes_read on public.project_notes for select to authenticated
  using (private.can_view_project(project_id));
create policy project_notes_add on public.project_notes for insert to authenticated
  with check (author_id = auth.uid() and private.can_edit_project(project_id));
create policy project_notes_edit on public.project_notes for update to authenticated
  using (private.can_edit_project(project_id))
  with check (private.can_edit_project(project_id));

create function private.revise_project_note() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.title is distinct from old.title or new.body is distinct from old.body
      or new.body_text is distinct from old.body_text then
    new.revision := old.revision + 1;
    new.updated_at := now();
  end if;
  return new;
end $$;

revoke execute on function private.revise_project_note() from public, anon, authenticated;
create trigger project_notes_revision before update on public.project_notes
  for each row execute function private.revise_project_note();
