import { useMutation } from '@tanstack/vue-query'
import { useBoardCache } from './board'
import { queryKeys } from '~/features/queryKeys'

export interface LinkInput {
  url: string
  title: string | null
}

/** Writes to a task's development links. The links themselves arrive with the task. */
export function useDevelopmentLinks(projectId: Ref<string>, taskId: Ref<string>) {
  const db = useDb()
  const { client } = useBoardCache()
  const { announce } = useProjectChannel()
  // Other people with this task open are told to read it again; no extra subscription is needed.
  const settle = () => {
    void client.invalidateQueries({ queryKey: queryKeys.developmentLinks.of(projectId.value) })
    return client.invalidateQueries({ queryKey: queryKeys.task.of(taskId.value) })
  }
  const shared = { onSuccess: () => announce(projectId.value, [taskId.value]), onSettled: settle }

  return {
    add: useMutation({
      mutationFn: (v: LinkInput) =>
        check(db.from('development_links').insert({ task_id: taskId.value, project_id: projectId.value, ...v })),
      ...shared,
    }),
    update: useMutation({
      mutationFn: (v: LinkInput & { id: string }) =>
        affected(db.from('development_links').update({ url: v.url, title: v.title }).eq('id', v.id).select('id')),
      ...shared,
    }),
    remove: useMutation({
      mutationFn: (id: string) => affected(db.from('development_links').delete().eq('id', id).select('id')),
      ...shared,
    }),
  }
}
