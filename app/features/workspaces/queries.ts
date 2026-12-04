import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import type { Invitation, Member } from '#shared/types/models'
import { resolveContext, type RawContext } from '#shared/utils/account'
import type { Role } from '#shared/constants'
import { queryKeys } from '~/features/queryKeys'

export function useAppContext() {
  const db = useDb()
  const userId = useUserId()
  return useQuery({
    queryKey: queryKeys.context.of(userId),
    queryFn: () =>
      resolveContext(
        async () => (await unwrap(db.rpc('get_context'))) as unknown as RawContext,
        () => db.rpc('ensure_account'),
      ),
    enabled: () => !!userId.value,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: 'always',
  })
}

/** The workspace currently in view, plus the caller's role in it. */
export function useWorkspace() {
  const context = useAppContext()
  const ui = useUiStore()
  const workspace = computed(() => {
    const list = context.data.value?.workspaces ?? []
    const wanted = ui.workspaceId ?? context.data.value?.preferences?.last_workspace_id
    return list.find((w) => w.id === wanted) ?? list.find((w) => !w.archived_at) ?? list[0] ?? null
  })
  const id = computed(() => workspace.value?.id ?? null)
  const role = computed(() => workspace.value?.role ?? null)
  return { context, workspace, id, role }
}

export function useSwitchWorkspace() {
  const db = useDb()
  const ui = useUiStore()
  const userId = useUserId()
  return async (workspaceId: string) => {
    ui.workspaceId = workspaceId
    // Remembering the choice is best effort.
    if (userId.value)
      await db.from('user_preferences').update({ last_workspace_id: workspaceId }).eq('user_id', userId.value)
  }
}

export function useMembers(workspaceId: Ref<string | null>) {
  const db = useDb()
  return useQuery({
    queryKey: queryKeys.members.of(workspaceId),
    queryFn: async () =>
      (await unwrap(db.rpc('get_members', { p_workspace: workspaceId.value! }))) as unknown as Member[],
    enabled: () => !!workspaceId.value,
  })
}

export function useInvitations(workspaceId: Ref<string | null>, enabled: Ref<boolean>) {
  const db = useDb()
  return useQuery({
    queryKey: queryKeys.invitations.of(workspaceId),
    queryFn: async () =>
      (await unwrap(
        db
          .from('workspace_invitations')
          .select(
            'id, workspace_id, email, role, invited_by, expires_at, accepted_at, declined_at, revoked_at, created_at',
          )
          .eq('workspace_id', workspaceId.value!)
          .is('accepted_at', null)
          .is('revoked_at', null)
          .is('declined_at', null)
          .order('created_at', { ascending: false }),
      )) as Invitation[],
    enabled: () => !!workspaceId.value && enabled.value,
  })
}

export interface MyInvitation {
  id: string
  role: Role
  workspace: string
  invited_by: string | null
  expires_at: string
}

export function useMyInvitations() {
  const db = useDb()
  return useQuery({
    queryKey: queryKeys.myInvitations.of(),
    queryFn: async () => (await unwrap(db.rpc('my_invitations'))) as unknown as MyInvitation[],
  })
}

export function useRespondInvitation() {
  const db = useDb()
  const client = useQueryClient()
  const switchTo = useSwitchWorkspace()
  return useMutation({
    mutationFn: (input: { accept: boolean; id?: string; token?: string }) =>
      unwrap(db.rpc('respond_to_invitation', { p_accept: input.accept, p_invitation: input.id, p_token: input.token })),
    onSuccess: async (workspaceId, input) => {
      await client.invalidateQueries()
      if (input.accept) await switchTo(workspaceId)
    },
  })
}

export function useWorkspaceActions() {
  const db = useDb()
  const client = useQueryClient()
  const refresh = () =>
    Promise.all(
      [queryKeys.context.all, queryKeys.members.all, queryKeys.invitations.all].map((queryKey) =>
        client.invalidateQueries({ queryKey }),
      ),
    )
  const action = <V>(mutationFn: (vars: V) => Promise<unknown>) => useMutation({ mutationFn, onSuccess: refresh })

  return {
    create: useMutation({
      mutationFn: (v: { name: string; icon: string; color: string }) =>
        unwrap(db.rpc('create_workspace', { p_name: v.name, p_icon: v.icon, p_color: v.color })),
      onSuccess: refresh,
    }),
    update: action(
      (v: {
        id: string
        patch: {
          name?: string
          icon?: string
          color?: string
          logo_path?: string | null
          default_project_visibility?: 'workspace' | 'restricted'
        }
      }) => affected(db.from('workspaces').update(v.patch).eq('id', v.id).select('id')),
    ),
    setArchived: action((v: { id: string; archived: boolean }) =>
      check(db.rpc('set_workspace_archived', { p_workspace: v.id, p_archived: v.archived })),
    ),
    remove: action((id: string) => check(db.rpc('delete_workspace', { p_workspace: id }))),
    changeRole: action((v: { workspace: string; user: string; role: Role }) =>
      check(db.rpc('change_member_role', { p_workspace: v.workspace, p_user: v.user, p_role: v.role })),
    ),
    removeMember: action((v: { workspace: string; user: string }) =>
      check(db.rpc('remove_member', { p_workspace: v.workspace, p_user: v.user })),
    ),
    transfer: action((v: { workspace: string; user: string }) =>
      check(db.rpc('transfer_ownership', { p_workspace: v.workspace, p_user: v.user })),
    ),
    invite: useMutation({
      mutationFn: (v: { workspaceId: string; email: string; role: string }) =>
        $fetch<{ link: string; emailed: boolean; email: string }>('/api/invitations', { method: 'POST', body: v }),
      onSuccess: refresh,
    }),
    revoke: action((id: string) => check(db.rpc('revoke_invitation', { p_invitation: id }))),
  }
}
