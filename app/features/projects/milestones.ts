import { useMutation } from '@tanstack/vue-query'
import type { Database } from '#shared/types/database.types'
import { useBoardCache } from '~/features/tasks/board'

type Insert = Database['public']['Tables']['milestones']['Insert']
type Update = Database['public']['Tables']['milestones']['Update']
export type MilestoneFields = Required<Pick<Insert, 'name' | 'description' | 'target_date' | 'owner_id'>>

/**
 * Milestones arrive with the board, so every change refreshes the board. Progress is counted from the
 * tasks already there, never fetched or stored.
 */
export function useMilestoneActions(projectId: Ref<string>) {
  const db = useDb()
  const { invalidate } = useBoardCache()
  const { announce } = useProjectChannel()
  const settled = { onSuccess: () => announce(projectId.value), onSettled: () => invalidate(projectId.value) }

  return {
    create: useMutation({
      mutationFn: (v: MilestoneFields) => check(db.from('milestones').insert({ ...v, project_id: projectId.value })),
      ...settled,
    }),
    update: useMutation({
      mutationFn: (v: { id: string; patch: Update }) =>
        affected(db.from('milestones').update(v.patch).eq('id', v.id).select('id')),
      ...settled,
    }),
    remove: useMutation({
      mutationFn: (id: string) => affected(db.from('milestones').delete().eq('id', id).select('id')),
      ...settled,
    }),
    /** Puts tasks under a milestone and takes others out. */
    assign: useMutation({
      mutationFn: async (v: { milestoneId: string; add: string[]; remove: string[] }) => {
        // The ids travel in the address, so a very large selection is sent in parts.
        const set = async (ids: string[], milestone: string | null) => {
          for (let i = 0; i < ids.length; i += 100)
            await affected(
              db
                .from('tasks')
                .update({ milestone_id: milestone })
                .in('id', ids.slice(i, i + 100))
                .select('id'),
            )
        }
        await set(v.remove, null)
        await set(v.add, v.milestoneId)
      },
      ...settled,
    }),
  }
}
