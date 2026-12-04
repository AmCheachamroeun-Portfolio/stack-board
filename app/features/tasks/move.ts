import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import type { MoveOptions, MoveReport } from '#shared/types/bulk'
import { queryKeys, writeKey } from '~/features/queryKeys'

export interface MoveRequest {
  ids: string[]
  projectId: string
  /** Left out to match each task to a column of the same kind. */
  columnId?: string
  options: MoveOptions
}

/** The columns of a project that tasks might be moved to. */
export function useDestinationColumns(projectId: Ref<string>) {
  const db = useDb()
  return useQuery({
    queryKey: queryKeys.destinationColumns.of(projectId),
    queryFn: () =>
      unwrap(db.from('board_columns').select('id, name').eq('project_id', projectId.value).order('position')),
    enabled: () => !!projectId.value,
    staleTime: 30_000,
  })
}

/** What a move would leave behind. The database does the move and takes it back, so nothing changes. */
export function useMovePreview(request: Ref<MoveRequest | null>) {
  const db = useDb()
  return useQuery({
    queryKey: queryKeys.movePreview.of(request),
    queryFn: async () => {
      const v = request.value!
      return (await unwrap(
        db.rpc('preview_task_move', {
          p_tasks: v.ids,
          p_project: v.projectId,
          p_column: v.columnId,
          p_options: v.options,
        }),
      )) as unknown as MoveReport
    },
    enabled: () => !!request.value,
    // Always asked again: the tasks may have changed since the last look.
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
    retry: false,
  })
}

export function useMoveTasks(sourceId: Ref<string>) {
  const db = useDb()
  const client = useQueryClient()
  const { announce, announceChange } = useProjectChannel()
  return useMutation({
    mutationKey: writeKey(sourceId.value),
    scope: { id: `board:${sourceId.value}` },
    mutationFn: async (v: MoveRequest) =>
      (await unwrap(
        db.rpc('move_tasks_to_project', {
          p_tasks: v.ids,
          p_project: v.projectId,
          p_column: v.columnId,
          p_options: v.options,
        }),
      )) as unknown as MoveReport,
    // Peers on the old board cannot learn this from the database: the rows no longer match their filter.
    onSuccess: () => {
      announce(sourceId.value)
      announceChange(sourceId.value, 'fields')
      announceChange(sourceId.value, 'approvals')
    },
    onSettled: (_d, _e, v) =>
      Promise.all(
        [
          queryKeys.board.of(sourceId.value),
          queryKeys.board.of(v.projectId),
          queryKeys.fields.of(sourceId.value),
          queryKeys.fields.of(v.projectId),
          queryKeys.dependencies.of(sourceId.value),
          queryKeys.dependencies.of(v.projectId),
          queryKeys.archived.of(sourceId.value),
          queryKeys.archived.of(v.projectId),
          queryKeys.projects.all,
          queryKeys.home.all,
          queryKeys.task.all,
          queryKeys.approvals.all,
          queryKeys.reminders.all,
          queryKeys.recentTasks.all,
          queryKeys.timeline.all,
          queryKeys.weeklySummary.all,
          queryKeys.workload.all,
          queryKeys.time.all,
          queryKeys.notifications.all,
          queryKeys.unread.all,
        ].map((queryKey) => client.invalidateQueries({ queryKey })),
      ),
  })
}
