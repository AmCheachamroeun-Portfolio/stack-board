import { useQuery } from '@tanstack/vue-query'
import type { HomeData, TaskSummary } from '#shared/types/models'
import { useWorkspace } from '~/features/workspaces/queries'
import { queryKeys } from '~/features/queryKeys'

export function useHome() {
  const db = useDb()
  const { id } = useWorkspace()
  return useQuery({
    queryKey: queryKeys.home.of(id),
    queryFn: async () => (await unwrap(db.rpc('get_home', { p_workspace: id.value! }))) as unknown as HomeData,
    enabled: () => !!id.value,
    staleTime: 30_000,
  })
}

export function useMyTasks() {
  const db = useDb()
  const { id } = useWorkspace()
  return useQuery({
    queryKey: queryKeys.home.mine(id),
    queryFn: async () => (await unwrap(db.rpc('get_my_tasks', { p_workspace: id.value! }))) as unknown as TaskSummary[],
    enabled: () => !!id.value,
    staleTime: 30_000,
  })
}
