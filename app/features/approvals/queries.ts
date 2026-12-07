import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import type { Approval, MyApprovals } from '#shared/types/approvals'
import { queryKeys } from '~/features/queryKeys'

export function useTaskApprovals(taskId: Ref<string>) {
  const db = useDb()
  return useQuery({
    queryKey: computed(() => queryKeys.approvals.task(taskId.value)),
    queryFn: async () =>
      (await unwrap(db.rpc('get_task_approvals', { p_task: taskId.value }))) as unknown as Approval[],
    staleTime: 15_000,
  })
}

export function useMyApprovals(workspaceId: Ref<string | null | undefined>) {
  const db = useDb()
  return useQuery({
    queryKey: computed(() => queryKeys.approvals.mine(workspaceId.value)),
    queryFn: async () =>
      (await unwrap(db.rpc('get_my_approvals', { p_workspace: workspaceId.value! }))) as unknown as MyApprovals,
    enabled: () => !!workspaceId.value,
  })
}

export function usePendingProjectApprovals(projectId: Ref<string>) {
  const db = useDb()
  return useQuery({
    queryKey: computed(() => queryKeys.approvals.project(projectId.value)),
    queryFn: async () =>
      unwrap(
        db
          .from('task_approvals')
          .select('task_id, tasks!inner(id, title, number)')
          .eq('project_id', projectId.value)
          .eq('status', 'pending')
          .is('tasks.archived_at', null)
          .order('created_at')
          .order('id')
          .limit(5),
      ),
    retry: (failureCount, error) => !isMissingFeature(error) && failureCount < 2,
  })
}

export function useApprovalActions(task: Ref<{ id: string; project_id: string }>) {
  const db = useDb()
  const client = useQueryClient()
  const { announceChange } = useProjectChannel()
  const scope = { id: `approvals:${task.value.id}` }

  const change = <V>(mutationFn: (variables: V) => Promise<unknown>) =>
    useMutation({
      scope,
      mutationFn,
      onSuccess: () => announceChange(task.value.project_id, 'approvals', task.value.id),
      // Read again even after a refusal: the request may have been settled by someone else in the meantime.
      onSettled: () =>
        Promise.all(
          [
            queryKeys.approvals.task(task.value.id),
            queryKeys.approvals.project(task.value.project_id),
            queryKeys.approvals.mineAll,
            queryKeys.task.of(task.value.id),
          ].map((queryKey) => client.invalidateQueries({ queryKey })),
        ),
    })

  return {
    request: change((v: { approvers: string[]; note: string }) =>
      unwrap(db.rpc('request_approval', { p_task: task.value.id, p_approvers: v.approvers, p_note: v.note })),
    ),
    decide: change((v: { id: string; approve: boolean; comment: string }) =>
      unwrap(db.rpc('decide_approval', { p_approval: v.id, p_approve: v.approve, p_comment: v.comment })),
    ),
    cancel: change((id: string) => check(db.rpc('cancel_approval', { p_approval: id }))),
  }
}
