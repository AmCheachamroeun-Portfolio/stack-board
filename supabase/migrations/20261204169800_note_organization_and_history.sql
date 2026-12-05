alter table public.project_notes
  add column category text not null default '' check (char_length(category) <= 60),
  add column is_pinned boolean not null default false,
  add column archived_at timestamptz,
  add column updated_by uuid references public.profiles(id) on delete set null;
alter table public.project_notes alter column updated_by set default auth.uid();
grant insert (category), update (category, is_pinned, archived_at) on public.project_notes to authenticated;
create index project_notes_active_order_idx on public.project_notes (project_id, is_pinned desc, updated_at desc, id desc)
  where archived_at is null;

create table public.project_note_versions (
  note_id uuid not null references public.project_notes(id) on delete cascade,
  revision integer not null,
  title text not null,
  category text not null,
  body jsonb,
  body_text text not null,
  recorded_at timestamptz not null,
  editor_id uuid references public.profiles(id) on delete set null,
  primary key (note_id, revision)
);
alter table public.project_note_versions enable row level security;
revoke all on public.project_note_versions from public, anon, authenticated;
grant select on public.project_note_versions to authenticated;
grant all on public.project_note_versions to service_role;
create policy project_note_versions_read on public.project_note_versions for select to authenticated using (
  exists (select 1 from public.project_notes n where n.id = note_id and private.can_view_project(n.project_id))
);

create or replace function private.revise_project_note() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.category := btrim(new.category);
  if new.title is distinct from old.title or new.body is distinct from old.body
      or new.body_text is distinct from old.body_text or new.category is distinct from old.category then
    insert into public.project_note_versions (note_id, revision, title, category, body, body_text, recorded_at, editor_id)
    values (old.id, old.revision, old.title, old.category, old.body, old.body_text, old.updated_at, old.updated_by);
    new.revision := old.revision + 1;
    new.updated_at := now();
    new.updated_by := auth.uid();
  end if;
  -- Use server time for archive changes, including any direct client update.
  if old.archived_at is not null and new.archived_at is not null then
    new.archived_at := old.archived_at;
  elsif old.archived_at is null and new.archived_at is not null then
    new.archived_at := now();
  end if;
  return new;
end $$;

create function public.restore_project_note_revision(p_note uuid, p_revision integer, p_expected integer)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  update public.project_notes n
  set title = v.title, category = v.category, body = v.body, body_text = v.body_text
  from public.project_note_versions v
  where n.id = p_note and v.note_id = n.id and v.revision = p_revision
    and n.revision = p_expected and n.archived_at is null;
  if not found then raise exception 'The note changed or is no longer editable. Your draft is still here.'; end if;
end $$;

revoke execute on function public.restore_project_note_revision(uuid, integer, integer) from public, anon;
grant execute on function public.restore_project_note_revision(uuid, integer, integer) to authenticated;

create or replace function public.search_workspace_items(p_workspace uuid, p_query text)
returns table (kind text, id uuid, project_id uuid, title text, project_name text)
language sql stable security invoker set search_path = '' as $$
  with needle as (
    select '%' || replace(replace(replace(term, '\', '\\'), '%', '\%'), '_', '\_') || '%' as pattern,
      plainto_tsquery('simple', term) as words
    from (select left(btrim(p_query), 80) as term) input where char_length(term) >= 2
  ), projects as (
    select p.id, p.name, p.sprints_enabled from public.projects p where p.workspace_id = p_workspace and p.archived_at is null
  )
  (select 'note', n.id, n.project_id, n.title, p.name
   from public.project_notes n join projects p on p.id = n.project_id cross join needle q
   where n.archived_at is null and (n.title ilike q.pattern or n.search_document @@ q.words)
   order by ts_rank(n.search_document, q.words) desc, n.updated_at desc, n.id limit 6)
  union all
  (select 'milestone', m.id, m.project_id, m.name, p.name
   from public.milestones m join projects p on p.id = m.project_id cross join needle q
   where m.archived_at is null and m.name ilike q.pattern
   order by m.name, m.id limit 6)
  union all
  (select 'sprint', s.id, s.project_id, s.name, p.name
   from public.sprints s join projects p on p.id = s.project_id cross join needle q
   where p.sprints_enabled and s.name ilike q.pattern
   order by s.name, s.id limit 6);
$$;

