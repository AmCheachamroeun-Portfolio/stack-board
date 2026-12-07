import { useQuery } from '@tanstack/vue-query'
import type { ProjectGoal } from '#shared/types/models'
import { queryKeys } from '~/features/queryKeys'

export function useProjectGoals(
  projectId: Ref<string>,
  options: Ref<{ status?: string; archived?: boolean; offset?: number; goal?: string; limit: number }>,
) {
  const db = useDb()
  return useQuery({
    queryKey: computed(() => [...queryKeys.projectGoals.of(projectId.value), options.value] as const),
    queryFn: async ({ queryKey: [, project, input], signal }) =>
      (await unwrap(
        db
          .rpc('get_project_goals', {
            p_project: project,
            p_status: input.status,
            p_archived: input.archived,
            p_offset: input.offset,
            p_limit: input.limit,
            p_goal: input.goal,
          })
          .abortSignal(signal),
      )) as unknown as ProjectGoal[],
  })
}
