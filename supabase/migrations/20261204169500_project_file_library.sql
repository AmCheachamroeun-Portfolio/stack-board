create index attachments_project_library_idx
  on public.attachments (project_id, created_at desc, id desc) where check_status = 'passed';

create function public.get_project_files(
  p_project uuid, p_query text default '', p_type text default '', p_sort text default 'newest',
  p_offset integer default 0
) returns table (
  id uuid, task_id uuid, task_number integer, task_title text, uploader_name text,
  file_name text, mime_type text, size_bytes bigint, created_at timestamptz, storage_path text
) language sql stable security invoker set search_path = '' as $$
  select a.id, a.task_id, t.number, t.title, u.full_name, a.file_name,
    a.mime_type, a.size_bytes, a.created_at, a.storage_path
  from public.attachments a
  join public.tasks t on t.id = a.task_id and t.project_id = a.project_id
  left join public.profiles u on u.id = a.uploader_id
  where a.project_id = p_project and a.check_status = 'passed' and t.archived_at is null
    and (coalesce(p_type, '') = '' or a.mime_type = p_type)
    and (coalesce(btrim(p_query), '') = ''
      or strpos(lower(a.file_name), lower(left(btrim(p_query), 120))) > 0)
  order by
    case when p_sort = 'name' then lower(a.file_name) end,
    case when p_sort = 'size' then a.size_bytes end desc,
    case when p_sort = 'oldest' then a.created_at end,
    a.created_at desc, a.id desc
  offset greatest(coalesce(p_offset, 0), 0) limit 51;
$$;

revoke execute on function public.get_project_files(uuid, text, text, text, integer) from public, anon;
grant execute on function public.get_project_files(uuid, text, text, text, integer) to authenticated;
