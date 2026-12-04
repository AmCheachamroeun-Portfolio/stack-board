import { useMutation, useQueryClient } from '@tanstack/vue-query'
import type { TaskDetail } from '#shared/types/models'
import { queryKeys } from '~/features/queryKeys'

/** Following and unfollowing, always as yourself. The followers arrive with the task. */
export function useFollowTask(projectId: Ref<string>, taskId: Ref<string>) {
  const db = useDb()
  const userId = useUserId()
  const client = useQueryClient()
  const { announce } = useProjectChannel()

  return useMutation({
    // Two quick presses are applied in order.
    scope: { id: `follow:${taskId.value}` },
    mutationFn: (v: { taskId: string; follow: boolean }) =>
      check(
        v.follow
          ? db.from('task_watchers').insert({ task_id: v.taskId, project_id: projectId.value })
          : db.from('task_watchers').delete().eq('task_id', v.taskId).eq('user_id', userId.value!),
      ),
    onMutate: async (v) => {
      await client.cancelQueries({ queryKey: queryKeys.task.of(v.taskId) })
      client.setQueryData<TaskDetail>(queryKeys.task.of(v.taskId), (task) => {
        if (!task?.followers) return task
        const others = task.followers.filter((id) => id !== userId.value)
        return { ...task, followers: v.follow ? [...others, userId.value!] : others }
      })
    },
    onSuccess: (_d, v) => announce(projectId.value, [v.taskId]),
    // The server's list replaces the guess, whether the write worked or not.
    onSettled: (_d, _e, v) => client.invalidateQueries({ queryKey: queryKeys.task.of(v.taskId) }),
  })
}
