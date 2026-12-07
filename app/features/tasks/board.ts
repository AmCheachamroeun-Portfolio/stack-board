import { useQuery, useQueryClient, type QueryClient } from '@tanstack/vue-query'
import type { Board, TaskCard, TaskDetail } from '#shared/types/models'
import { createPendingWrites } from '#shared/utils/pendingWrites'
import { projectReportKeys, queryKeys } from '~/features/queryKeys'

/** Task edits made in this tab that the server has not answered yet. */
export const pendingWrites = createPendingWrites()

/** The single source of task data for every project view. */
export function useBoard(projectId: Ref<string>) {
  const db = useDb()
  return useQuery({
    queryKey: queryKeys.board.of(projectId),
    queryFn: async () => {
      const board = (await unwrap(db.rpc('get_board', { p_project: projectId.value }))) as unknown as Board | null
      if (!board) throw Object.assign(new Error('missing'), { code: 'PGRST116' })
      // A reload that lands while cards are still being saved must not move them back.
      return { ...board, tasks: board.tasks.map(pendingWrites.receive) }
    },
    enabled: () => !!projectId.value,
    staleTime: 30_000,
    refetchOnWindowFocus: 'always',
  })
}

export function useTaskDetail(taskId: Ref<string | null>) {
  const db = useDb()
  return useQuery({
    queryKey: queryKeys.task.of(taskId),
    queryFn: async () => {
      const task = (await unwrap(db.rpc('get_task', { p_task: taskId.value! }))) as unknown as TaskDetail | null
      if (!task) throw Object.assign(new Error('missing'), { code: 'PGRST116' })
      return task
    },
    enabled: () => !!taskId.value,
    staleTime: 15_000,
  })
}

/** Which task waits for which, across a project. Only the timeline draws these. */
export function useDependencies(projectId: Ref<string>) {
  const db = useDb()
  return useQuery({
    queryKey: queryKeys.dependencies.of(projectId),
    queryFn: () =>
      unwrap(
        db.from('task_dependencies').select('blocking_task_id, blocked_task_id').eq('project_id', projectId.value),
      ),
    staleTime: 30_000,
  })
}

export function patchTasks(client: QueryClient, projectId: string, ids: string[], patch: (task: TaskCard) => TaskCard) {
  client.setQueryData<Board>(
    queryKeys.board.of(projectId),
    (board) => board && { ...board, tasks: board.tasks.map((task) => (ids.includes(task.id) ? patch(task) : task)) },
  )
}

/** For changes that can touch many cards (columns, sprints, project settings). Single cards go through useBoardSync. */
export function useBoardCache() {
  const client = useQueryClient()
  return {
    client,
    invalidate: (projectId: string, taskId?: string) =>
      Promise.all([
        client.invalidateQueries({ queryKey: queryKeys.board.of(projectId) }),
        ...projectReportKeys(projectId).map((queryKey) => client.invalidateQueries({ queryKey })),
        client.invalidateQueries({ queryKey: taskId ? queryKeys.task.of(taskId) : queryKeys.task.all }),
      ]),
  }
}
