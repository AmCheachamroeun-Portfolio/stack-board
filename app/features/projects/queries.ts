import { useWorkspace } from '~/features/workspaces/queries'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import type { z } from 'zod'
import type { ProjectSummary } from '#shared/types/models'
import type { projectSchema } from '#shared/schemas'
import type { Database } from '#shared/types/database.types'
import { queryKeys } from '~/features/queryKeys'

export function useProjects() {
  const db = useDb()
  const { id } = useWorkspace()
  return useQuery({
    queryKey: queryKeys.projects.of(id),
    queryFn: async () =>
      (await unwrap(db.rpc('list_projects', { p_workspace: id.value! }))) as unknown as ProjectSummary[],
    enabled: () => !!id.value,
  })
}

type ProjectPatch = Database['public']['Tables']['projects']['Update']

export function useProjectActions() {
  const db = useDb()
  const client = useQueryClient()
  const userId = useUserId()
  const refresh = () =>
    Promise.all(
      [queryKeys.projects.all, queryKeys.board.all, queryKeys.home.all].map((queryKey) =>
        client.invalidateQueries({ queryKey }),
      ),
    )

  return {
    create: useMutation({
      mutationFn: (
        v: z.output<typeof projectSchema> & { workspaceId: string; template?: string; customTemplate?: string },
      ) => {
        // A saved template already belongs to one workspace, so it is not passed again.
        if (v.customTemplate)
          return unwrap(
            db.rpc('create_project_from_custom_template', {
              p_template: v.customTemplate,
              p_name: v.name,
              p_key: v.key,
              p_description: v.description,
              p_icon: v.icon,
              p_color: v.color,
              p_visibility: v.visibility,
              p_start_date: v.startDate ?? undefined,
              p_due_date: v.dueDate ?? undefined,
            }),
          )
        const args = {
          p_workspace: v.workspaceId,
          p_name: v.name,
          p_key: v.key,
          p_description: v.description,
          p_icon: v.icon,
          p_color: v.color,
          p_visibility: v.visibility,
          p_start_date: v.startDate ?? undefined,
          p_due_date: v.dueDate ?? undefined,
        }
        // A template decides for itself whether the project uses sprints.
        return unwrap(
          v.template
            ? db.rpc('create_project_from_template', { ...args, p_template: v.template })
            : db.rpc('create_project', { ...args, p_sprints: v.sprints }),
        )
      },
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: (v: { id: string; patch: ProjectPatch }) =>
        affected(db.from('projects').update(v.patch).eq('id', v.id).select('id')),
      onSuccess: refresh,
    }),
    duplicate: useMutation({
      mutationFn: (v: { id: string; name: string; key: string }) =>
        unwrap(db.rpc('duplicate_project', { p_project: v.id, p_name: v.name, p_key: v.key })),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: string) => affected(db.from('projects').delete().eq('id', id).select('id')),
      onSuccess: (_data, id) => {
        client.removeQueries({ queryKey: queryKeys.board.of(id) })
        return refresh()
      },
    }),
    favorite: useMutation({
      mutationFn: (v: { id: string; value: boolean }) =>
        check(
          v.value
            ? db.from('project_favorites').insert({ user_id: userId.value!, project_id: v.id })
            : db.from('project_favorites').delete().eq('user_id', userId.value!).eq('project_id', v.id),
        ),
      onMutate: (v) => {
        client.setQueriesData<ProjectSummary[]>({ queryKey: queryKeys.projects.all }, (list) =>
          list?.map((p) => (p.id === v.id ? { ...p, is_favorite: v.value } : p)),
        )
      },
      onSettled: () => client.invalidateQueries({ queryKey: queryKeys.projects.all }),
    }),
    setMember: useMutation({
      mutationFn: (v: { projectId: string; workspaceId: string; userId: string; member: boolean }) =>
        check(
          v.member
            ? db
                .from('project_members')
                .insert({ project_id: v.projectId, workspace_id: v.workspaceId, user_id: v.userId })
            : db.from('project_members').delete().eq('project_id', v.projectId).eq('user_id', v.userId),
        ),
      onSuccess: refresh,
    }),
  }
}
