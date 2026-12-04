import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import type { AvailabilityKind, Workload } from '#shared/types/workload'
import { queryKeys } from '~/features/queryKeys'
import { announceCapacity } from './realtime'

export function useWorkload(
  workspaceId: Ref<string | undefined>,
  from: Ref<string>,
  to: Ref<string>,
  projectId: Ref<string | null>,
) {
  const db = useDb()
  return useQuery({
    queryKey: queryKeys.workload.of(workspaceId, from, to, projectId),
    queryFn: async () => {
      const result = await unwrap(
        db.rpc('get_workload', {
          p_workspace: workspaceId.value!,
          p_from: from.value,
          p_to: to.value,
          p_project: projectId.value ?? undefined,
        }),
      )
      if (!result) throw Object.assign(new Error('missing'), { code: 'PGRST116' })
      return result as unknown as Workload
    },
    enabled: () => !!workspaceId.value,
    // Tasks change on other pages, so coming back here always reads again.
    staleTime: 15_000,
    refetchOnMount: 'always',
    // Keeps the page steady while the period changes, without ever showing another workspace or project.
    placeholderData: (previous, query) =>
      query?.queryKey[1] === workspaceId.value && query?.queryKey[4] === projectId.value ? previous : undefined,
  })
}

export function useCapacityActions(workspaceId: Ref<string>) {
  const db = useDb()
  const client = useQueryClient()
  const settled = {
    onSuccess: () => announceCapacity(workspaceId.value),
    onSettled: () => client.invalidateQueries({ queryKey: queryKeys.workload.all }),
  }

  return {
    setDefault: useMutation({
      mutationFn: (v: { hours: number; days: number[] }) =>
        check(
          db.rpc('set_workspace_capacity', {
            p_workspace: workspaceId.value,
            p_weekly_hours: v.hours,
            p_working_days: v.days,
          }),
        ),
      ...settled,
    }),
    /** Leaving both values out puts the person back on the workspace default. */
    setMember: useMutation({
      mutationFn: (v: { userId: string; hours: number | null; days: number[] | null }) =>
        check(
          db.rpc('set_member_capacity', {
            p_workspace: workspaceId.value,
            p_user: v.userId,
            p_weekly_hours: v.hours ?? undefined,
            p_working_days: v.days ?? undefined,
          }),
        ),
      ...settled,
    }),
    setAllocation: useMutation({
      mutationFn: (v: { projectId: string; userId: string; percent: number | null }) =>
        check(
          db.rpc('set_project_allocation', {
            p_project: v.projectId,
            p_user: v.userId,
            p_percent: v.percent ?? undefined,
          }),
        ),
      ...settled,
    }),
    addException: useMutation({
      mutationFn: (v: { userId: string; from: string; to: string; hours: number; kind?: AvailabilityKind }) =>
        check(
          db.from('availability_exceptions').insert({
            workspace_id: workspaceId.value,
            user_id: v.userId,
            start_date: v.from,
            end_date: v.to,
            hours_per_day: v.kind === 'leave' ? 0 : v.hours,
            // Left out where the database has no kinds yet.
            kind: v.kind,
          }),
        ),
      ...settled,
    }),
    addHoliday: useMutation({
      mutationFn: (v: { day: string; name: string }) =>
        check(db.from('workspace_holidays').insert({ workspace_id: workspaceId.value, ...v })),
      ...settled,
    }),
    removeHoliday: useMutation({
      mutationFn: (id: string) => affected(db.from('workspace_holidays').delete().eq('id', id).select('id')),
      ...settled,
    }),
    removeException: useMutation({
      mutationFn: (id: string) => affected(db.from('availability_exceptions').delete().eq('id', id).select('id')),
      ...settled,
    }),
  }
}
