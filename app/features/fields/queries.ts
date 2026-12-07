import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import type { CustomField, FieldKind, FieldOption, FieldValue, ProjectFields } from '#shared/types/fields'
import { NO_FIELDS } from '#shared/utils/fields'
import { queryKeys } from '~/features/queryKeys'

/** Definitions and values of one project's custom fields, shared by every view of it. */
export function useProjectFields(projectId: Ref<string>) {
  const db = useDb()
  const query = useQuery({
    queryKey: queryKeys.fields.of(projectId),
    queryFn: async () =>
      (await unwrap(db.rpc('get_project_fields', { p_project: projectId.value }))) as unknown as ProjectFields,
    enabled: () => !!projectId.value,
    staleTime: 30_000,
  })
  return {
    query,
    fields: computed(() => query.data.value ?? NO_FIELDS),
    missing: computed(() => isMissingFeature(query.error.value)),
  }
}

/** The board's field payload covers active tasks; an archived task asks only for its own saved values. */
export function useArchivedFieldValues(projectId: Ref<string>, taskId: Ref<string | null>) {
  const db = useDb()
  return useQuery({
    queryKey: computed(() => [...queryKeys.fields.of(projectId.value), taskId.value] as const),
    queryFn: async () => {
      const rows = await unwrap(
        db
          .from('task_field_values')
          .select('field_id, value')
          .eq('project_id', projectId.value)
          .eq('task_id', taskId.value!),
      )
      return Object.fromEntries(rows.map((row) => [row.field_id, row.value as FieldValue]))
    },
    enabled: () => !!taskId.value,
  })
}

export interface FieldInput {
  name: string
  options: FieldOption[]
  show_on_card: boolean
}

export function useFieldActions(projectId: Ref<string>) {
  const db = useDb()
  const client = useQueryClient()
  const { announceChange } = useProjectChannel()
  const key = () => queryKeys.fields.of(projectId.value)
  // One after another, so that quick edits arrive in the order they were made.
  const scope = { id: `fields:${projectId.value}` }

  const change = <V>(mutationFn: (variables: V) => Promise<unknown>) =>
    useMutation({
      scope,
      mutationFn,
      onSuccess: () => announceChange(projectId.value, 'fields'),
      onSettled: () => client.invalidateQueries({ queryKey: key() }),
    })

  const setValue = useMutation({
    scope,
    mutationFn: (v: { taskId: string; fieldId: string; value: FieldValue | null }) =>
      check(db.rpc('set_task_fields', { p_task: v.taskId, p_values: { [v.fieldId]: v.value } })),
    onMutate: async (v) => {
      await client.cancelQueries({ queryKey: key() })
      const before = client.getQueryData<ProjectFields>(key())?.values[v.taskId]?.[v.fieldId]
      write(v.taskId, v.fieldId, v.value ?? undefined)
      return { before }
    },
    // Only this field goes back: other edits made meanwhile stay.
    onError: (_e, v, context) => write(v.taskId, v.fieldId, context?.before),
    onSuccess: (_d, v) => {
      announceChange(projectId.value, 'fields')
      void client.invalidateQueries({ queryKey: queryKeys.task.of(v.taskId) })
    },
    onSettled: () => client.invalidateQueries({ queryKey: key() }),
  })

  function write(taskId: string, fieldId: string, value: FieldValue | undefined) {
    client.setQueryData<ProjectFields>(key(), (data) => {
      if (!data) return data
      const entry =
        value === undefined
          ? Object.fromEntries(Object.entries(data.values[taskId] ?? {}).filter(([id]) => id !== fieldId))
          : { ...data.values[taskId], [fieldId]: value }
      return { ...data, values: { ...data.values, [taskId]: entry } }
    })
  }

  return {
    setValue,
    create: change((v: FieldInput & { kind: FieldKind }) =>
      check(db.from('custom_fields').insert({ ...v, project_id: projectId.value })),
    ),
    update: change((v: Partial<FieldInput> & Pick<CustomField, 'id'>) => {
      const { id, ...patch } = v
      return affected(db.from('custom_fields').update(patch).eq('id', id).select('id'))
    }),
    remove: change((id: string) => affected(db.from('custom_fields').delete().eq('id', id).select('id'))),
    reorder: change((ids: string[]) =>
      check(db.rpc('reorder_custom_fields', { p_project: projectId.value, p_ids: ids })),
    ),
  }
}
