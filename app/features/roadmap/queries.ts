import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import type { Roadmap, RoadmapQuery, RoadmapTask } from '#shared/types/roadmap'
import { t } from '#shared/utils/i18n'
import type { Dated } from '#shared/utils/timeline'
import { queryKeys } from '~/features/queryKeys'

/**
 * Dated tasks across every project the person may see. There is no single channel covering a workspace, so it
 * is read again on return to the window and once a minute while open.
 */
export function useRoadmap(workspaceId: Ref<string | null>, query: Ref<RoadmapQuery>) {
  const db = useDb()
  return useQuery({
    queryKey: queryKeys.timeline.of(workspaceId, query),
    queryFn: async () => {
      const q = query.value
      return (await unwrap(
        db.rpc('get_workspace_timeline', {
          p_workspace: workspaceId.value!,
          p_from: q.from,
          p_to: q.to,
          p_projects: q.projects.length ? q.projects : undefined,
          p_assignee: q.assignee || undefined,
          p_priority: q.priority || undefined,
          p_category: q.category || undefined,
          p_milestone: q.milestone || undefined,
          p_include_completed: q.completed,
        }),
      )) as unknown as Roadmap
    },
    enabled: () => !!workspaceId.value,
    placeholderData: (previous, query) => (query?.queryKey[1] === workspaceId.value ? previous : undefined),
    staleTime: 15_000,
    refetchInterval: 60_000,
    refetchOnMount: 'always',
  })
}

export function useReschedule() {
  const db = useDb()
  const client = useQueryClient()
  return useMutation({
    // Dates are written one at a time, in the order they were chosen.
    scope: { id: 'roadmap-dates' },
    mutationFn: async (v: { task: RoadmapTask; patch: Partial<Dated> }) => {
      const rows = await unwrap(
        db
          .from('tasks')
          .update(v.patch)
          .eq('id', v.task.id)
          .eq('project_id', v.task.project_id)
          .eq('version', v.task.version)
          .select('id'),
      )
      if (!rows.length)
        throw Object.assign(new Error(t('That task changed or can no longer be edited. The roadmap was reloaded.')), {
          code: 'P0001',
        })
    },
    onMutate: async (v) => {
      await client.cancelQueries({ queryKey: queryKeys.timeline.all })
      const before = client.getQueriesData<Roadmap>({ queryKey: queryKeys.timeline.all })
      client.setQueriesData<Roadmap>({ queryKey: queryKeys.timeline.all }, (data) =>
        data ? { ...data, tasks: data.tasks.map((x) => (x.id === v.task.id ? { ...x, ...v.patch } : x)) } : data,
      )
      return { before }
    },
    onError: (_error, v, context) => {
      for (const [key, data] of context?.before ?? []) {
        const previous = data?.tasks.find((task) => task.id === v.task.id)
        if (!previous) continue
        client.setQueryData<Roadmap>(
          key,
          (current) =>
            current && {
              ...current,
              tasks: current.tasks.map((task) =>
                task.id === previous.id && task.version === previous.version
                  ? { ...task, start_date: previous.start_date, due_date: previous.due_date }
                  : task,
              ),
            },
        )
      }
    },
    onSettled: (_d, _e, v) =>
      Promise.all(
        [
          queryKeys.timeline.all,
          queryKeys.board.of(v.task.project_id),
          queryKeys.task.of(v.task.id),
          queryKeys.home.all,
          queryKeys.workload.all,
        ].map((queryKey) => client.invalidateQueries({ queryKey })),
      ),
  })
}
