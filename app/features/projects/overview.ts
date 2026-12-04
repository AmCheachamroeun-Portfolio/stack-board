import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import type { ProjectHealth } from '#shared/constants'
import type { Activity, Board } from '#shared/types/models'
import { queryKeys } from '~/features/queryKeys'

export const ACTIVITY_SHOWN = 15

/** The newest entries for one project. The board's own timestamps decide when to look again. */
export function useProjectActivity(projectId: Ref<string>, board: Ref<Board>) {
  const db = useDb()
  const stamp = computed(() =>
    board.value.tasks.reduce(
      (latest, t) => (t.updated_at > latest ? t.updated_at : latest),
      `${board.value.project.updated_at}/${board.value.tasks.length}`,
    ),
  )
  return useQuery({
    queryKey: queryKeys.activity.of(projectId, stamp),
    queryFn: async () =>
      (await unwrap(
        db
          .from('activity_logs')
          .select('id, action, meta, actor_id, task_id, created_at')
          .eq('project_id', projectId.value)
          .order('created_at', { ascending: false })
          .limit(ACTIVITY_SHOWN),
      )) as Pick<Activity, 'id' | 'action' | 'meta' | 'actor_id' | 'task_id' | 'created_at'>[],
    placeholderData: (previous) => previous,
  })
}

export function useSetHealth(projectId: Ref<string>) {
  const db = useDb()
  const client = useQueryClient()
  const { announce } = useProjectChannel()
  return useMutation({
    mutationFn: (v: { health: ProjectHealth | null; note: string }) =>
      affected(
        db.from('projects').update({ health: v.health, health_note: v.note }).eq('id', projectId.value).select('id'),
      ),
    onSuccess: () => {
      announce(projectId.value)
      return client.invalidateQueries({ queryKey: queryKeys.board.of(projectId.value) })
    },
  })
}
