import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import type { Database } from '#shared/types/database.types'
import type { TaskTemplate } from '#shared/types/models'
import { queryKeys } from '~/features/queryKeys'

export type TemplateFields = Omit<
  Database['public']['Tables']['task_templates']['Insert'],
  'workspace_id' | 'project_id'
>

/** The database has not had the task-templates migration yet. */
const isMissing = (error: unknown) => ['PGRST205', '42P01'].includes((error as { code?: string } | null)?.code ?? '')

/** Templates offered in one project: its own and the workspace's. Read only while something shows them. */
export function useTaskTemplates(projectId: Ref<string>, workspaceId: Ref<string>, enabled?: Ref<boolean>) {
  const db = useDb()
  const query = useQuery({
    queryKey: queryKeys.templates.of(workspaceId),
    queryFn: async () =>
      (await unwrap(
        db.from('task_templates').select('*').eq('workspace_id', workspaceId.value).order('name'),
      )) as TaskTemplate[],
    enabled: () => enabled?.value ?? true,
    retry: (count, error) => !isMissing(error) && count < 2,
  })
  // The workspace's list is cached once; each project takes its share of it.
  const all = computed(() => (query.data.value ?? []).filter((t) => !t.project_id || t.project_id === projectId.value))
  const active = computed(() => all.value.filter((t) => !t.archived_at))
  const missing = computed(() => isMissing(query.error.value))
  return { query, all, active, missing }
}

export function useTemplateActions(workspaceId: Ref<string>) {
  const db = useDb()
  const client = useQueryClient()
  const settle = () => client.invalidateQueries({ queryKey: queryKeys.templates.of(workspaceId.value) })

  return {
    create: useMutation({
      mutationFn: (v: TemplateFields & { project_id: string | null }) =>
        check(db.from('task_templates').insert({ ...v, workspace_id: workspaceId.value })),
      onSettled: settle,
    }),
    update: useMutation({
      mutationFn: (v: Database['public']['Tables']['task_templates']['Update'] & { id: string }) => {
        const { id, ...patch } = v
        return affected(db.from('task_templates').update(patch).eq('id', id).select('id'))
      },
      onSettled: settle,
    }),
    remove: useMutation({
      mutationFn: (id: string) => affected(db.from('task_templates').delete().eq('id', id).select('id')),
      onSettled: settle,
    }),
    saveFromTask: useMutation({
      mutationFn: (v: { taskId: string; name: string; workspaceWide: boolean }) =>
        unwrap(
          db.rpc('save_task_as_template', {
            p_task: v.taskId,
            p_name: v.name,
            p_workspace_wide: v.workspaceWide,
          }),
        ),
      onSettled: settle,
    }),
  }
}
