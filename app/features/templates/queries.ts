import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import type { ProjectTemplate, SaveTemplateInput } from '#shared/types/templates'
import { queryKeys } from '~/features/queryKeys'

/** The workspace's own project templates. `missing` is set while the database has no place for them yet. */
export function useProjectTemplates(workspaceId: Ref<string | null>, enabled: Ref<boolean> = ref(true)) {
  const db = useDb()
  const query = useQuery({
    queryKey: queryKeys.projectTemplates.of(workspaceId),
    queryFn: async () =>
      (await unwrap(
        db
          .from('project_templates')
          .select('id, name, description, summary, created_by, created_at, defaults:snapshot->project')
          .eq('workspace_id', workspaceId.value!)
          .order('name'),
      )) as unknown as ProjectTemplate[],
    enabled: () => !!workspaceId.value && enabled.value,
    staleTime: 60_000,
  })
  const missing = computed(() => isMissingFeature(query.error.value))
  return { query, missing }
}

export function useTemplateActions() {
  const db = useDb()
  const client = useQueryClient()
  const refresh = () => client.invalidateQueries({ queryKey: queryKeys.projectTemplates.all })
  return {
    save: useMutation({
      mutationFn: (v: SaveTemplateInput) =>
        unwrap(
          db.rpc('save_project_as_template', {
            p_project: v.projectId,
            p_name: v.name,
            p_description: v.description,
            p_include_tasks: v.includeTasks,
            p_include_descriptions: v.includeDescriptions,
          }),
        ),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: (v: { id: string; name: string; description: string }) =>
        affected(
          db
            .from('project_templates')
            .update({ name: v.name, description: v.description })
            .eq('id', v.id)
            .select('id'),
        ),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: string) => affected(db.from('project_templates').delete().eq('id', id).select('id')),
      onSuccess: refresh,
    }),
  }
}
