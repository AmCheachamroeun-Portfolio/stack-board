import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { queryKeys } from '~/features/queryKeys'

export const ARCHIVE_LIMIT = 100

/** Archived tasks are off every board, so this is the way back to them. */
export function useArchivedTasks(projectId: Ref<string>) {
  const db = useDb()
  const client = useQueryClient()
  const { announce } = useProjectChannel()
  const query = useQuery({
    queryKey: queryKeys.archived.of(projectId),
    queryFn: () =>
      unwrap(
        db
          .from('tasks')
          .select('id, number, title, archived_at')
          .eq('project_id', projectId.value)
          .not('archived_at', 'is', null)
          .order('archived_at', { ascending: false })
          .limit(ARCHIVE_LIMIT),
      ),
    staleTime: 0,
  })
  const restore = useMutation({
    mutationFn: (id: string) => affected(db.from('tasks').update({ archived_at: null }).eq('id', id).select('id')),
    onSuccess: (_data, id) => announce(projectId.value, [id]),
    onSettled: () =>
      Promise.all(
        [queryKeys.archived.of(projectId.value), queryKeys.board.of(projectId.value), queryKeys.task.all].map(
          (queryKey) => client.invalidateQueries({ queryKey }),
        ),
      ),
  })
  return { query, restore }
}
