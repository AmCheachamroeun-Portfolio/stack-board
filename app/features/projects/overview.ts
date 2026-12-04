import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import type { ProjectHealth } from '#shared/constants'
import type { Activity, Board, DevelopmentLink } from '#shared/types/models'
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

/** Timers running right now. They are not part of any total until they are stopped. */
export function useRunningTimers(projectId: Ref<string>) {
  const db = useDb()
  return useQuery({
    queryKey: queryKeys.time.running(projectId),
    queryFn: async () =>
      (await unwrap(
        db
          .from('time_entries')
          .select('id, task_id, user_id, started_at')
          .eq('project_id', projectId.value)
          .eq('source', 'timer')
          .is('ended_at', null)
          .order('started_at')
          .limit(50),
      )) as { id: string; task_id: string; user_id: string | null; started_at: string }[],
    staleTime: 30_000,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
  })
}

export const LINKS_SHOWN = 5

/** The newest GitHub links added to tasks in one project. */
export function useRecentLinks(projectId: Ref<string>, enabled: Ref<boolean>) {
  const db = useDb()
  return useQuery({
    queryKey: queryKeys.developmentLinks.of(projectId),
    queryFn: async () =>
      (await unwrap(
        db
          .from('development_links')
          .select('id, task_id, url, kind, repo_owner, repo_name, reference, title, created_at')
          .eq('project_id', projectId.value)
          .order('created_at', { ascending: false })
          .limit(LINKS_SHOWN),
      )) as Pick<
        DevelopmentLink,
        'id' | 'task_id' | 'url' | 'kind' | 'repo_owner' | 'repo_name' | 'reference' | 'title' | 'created_at'
      >[],
    enabled: () => enabled.value,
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
      // The status shows on project lists too.
      void client.invalidateQueries({ queryKey: queryKeys.projects.all })
      return client.invalidateQueries({ queryKey: queryKeys.board.of(projectId.value) })
    },
  })
}
