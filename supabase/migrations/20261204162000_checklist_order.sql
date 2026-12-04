create function public.move_checklist_item(p_task uuid, p_item uuid, p_direction integer)
returns void language plpgsql security definer set search_path = '' as $$
declare
  pid uuid;
  items uuid[];
  item_index integer;
  next_index integer;
begin
  if p_direction is null or p_direction not in (-1, 1) then
    raise exception 'Choose a direction.';
  end if;

  -- The task lock serializes reorders and prevents moving an item after its task changes projects.
  select t.project_id into pid from public.tasks t
  where t.id = p_task and private.can_edit_project(t.project_id)
  for update;
  perform private.require(pid is not null);

  select array_agg(i.id order by i.position, i.id) into items
  from public.checklist_items i
  where i.task_id = p_task and i.project_id = pid;

  item_index := array_position(items, p_item);
  if item_index is null then raise exception 'That checklist item could not be found.'; end if;
  next_index := item_index + p_direction;
  if next_index < 1 or next_index > cardinality(items) then return; end if;
  items[item_index] := items[next_index];
  items[next_index] := p_item;

  update public.checklist_items i set position = e.position
  from unnest(items) with ordinality e(id, position)
  where i.task_id = p_task and i.project_id = pid and i.id = e.id
    and i.position is distinct from e.position::double precision;
end $$;

revoke execute on function public.move_checklist_item(uuid, uuid, integer) from public, anon;
grant execute on function public.move_checklist_item(uuid, uuid, integer) to authenticated;
