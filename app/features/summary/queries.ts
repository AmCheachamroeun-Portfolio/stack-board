import { useQuery, useQueryClient } from '@tanstack/vue-query'
import type { RecentTask, WeeklySummary } from '#shared/types/summary'
import { queryKeys } from '~/features/queryKeys'

/** The tasks the person opened last. The database drops any they can no longer see. */
export function useRecentTasks(workspaceId: Ref<string | null>, limit = 8, show = ref(true)) {
  const db = useDb()
  return useQuery({
    queryKey: queryKeys.recentTasks.of(workspaceId),
    queryFn: async () =>
      (await unwrap(
        db.rpc('get_recent_tasks', { p_workspace: workspaceId.value!, p_limit: limit }),
      )) as unknown as RecentTask[],
    enabled: () => !!workspaceId.value && show.value,
    staleTime: 15_000,
    refetchOnMount: 'always',
  })
}

/** Notes that a task was opened. A convenience: failing must never get in the way of reading the task. */
export function useRecordTaskView() {
  const db = useDb()
  const client = useQueryClient()
  let unavailable = false
  return async (taskId: string) => {
    if (unavailable) return
    const { error } = await db.rpc('record_task_view', { p_task: taskId })
    if (error) unavailable = isMissingFeature(error)
    else {
      void client.invalidateQueries({ queryKey: queryKeys.recentTasks.all })
      void client.invalidateQueries({ queryKey: queryKeys.home.personal('recent') })
    }
  }
}

export function useWeeklySummary(workspaceId: Ref<string | null>, from: Ref<string>, to: Ref<string>) {
  const db = useDb()
  return useQuery({
    queryKey: queryKeys.weeklySummary.of(workspaceId, from),
    queryFn: async () =>
      (await unwrap(
        db.rpc('get_weekly_summary', {
          p_workspace: workspaceId.value!,
          p_from: from.value,
          p_to: to.value,
          p_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }),
      )) as unknown as WeeklySummary,
    enabled: () => !!workspaceId.value,
    staleTime: 30_000,
    refetchOnMount: 'always',
  })
}
