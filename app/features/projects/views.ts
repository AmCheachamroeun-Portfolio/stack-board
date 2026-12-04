import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import type { Json } from '#shared/types/database.types'
import { readView, type ViewSettings } from '#shared/utils/views'
import { queryKeys } from '~/features/queryKeys'

/** A person's saved filter, sort and grouping presets. Fetched only once they open the menu. */
export function useSavedViews(projectId: Ref<string>, wanted: Ref<boolean>) {
  const db = useDb()
  const client = useQueryClient()
  const key = () => queryKeys.views.of(projectId.value)
  const refresh = () => client.invalidateQueries({ queryKey: key() })
  return {
    query: useQuery({
      queryKey: queryKeys.views.of(projectId),
      queryFn: async () =>
        (
          await unwrap(
            db.from('saved_views').select('id, name, settings').eq('project_id', projectId.value).order('name'),
          )
        ).map((row) => ({ id: row.id, name: row.name, settings: readView(row.settings) })),
      enabled: wanted,
      staleTime: 5 * 60_000,
    }),
    save: useMutation({
      mutationFn: (v: { name: string; settings: ViewSettings }) =>
        check(
          db
            .from('saved_views')
            .insert({ project_id: projectId.value, name: v.name, settings: v.settings as unknown as Json }),
        ),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: string) => affected(db.from('saved_views').delete().eq('id', id).select('id')),
      onSettled: refresh,
    }),
  }
}
