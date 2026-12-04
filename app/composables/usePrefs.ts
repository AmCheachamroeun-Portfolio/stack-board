import { useAppContext } from '~/features/workspaces/queries'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import type { Database } from '#shared/types/database.types'
import type { AppContext } from '#shared/types/models'
import type { DateStyle } from '#shared/utils/dates'
import { queryKeys } from '~/features/queryKeys'

export function usePrefs() {
  const { data } = useAppContext()
  const prefs = computed(() => data.value?.preferences ?? null)
  const dateStyle = computed(() => (prefs.value?.date_format ?? 'medium') as DateStyle)
  const timeFormat = computed(() => (prefs.value?.time_format ?? '24h') as '12h' | '24h')
  const density = computed(() => prefs.value?.density ?? 'comfortable')
  const defaultView = computed(() => prefs.value?.default_view ?? 'board')
  return { prefs, dateStyle, timeFormat, density, defaultView }
}

export function useSavePrefs() {
  const db = useDb()
  const userId = useUserId()
  const client = useQueryClient()
  return useMutation({
    mutationFn: (patch: Database['public']['Tables']['user_preferences']['Update']) =>
      affected(db.from('user_preferences').update(patch).eq('user_id', userId.value!).select('user_id')),
    onMutate: (patch) => {
      client.setQueriesData<AppContext>({ queryKey: queryKeys.context.all }, (c) =>
        c && c.preferences ? { ...c, preferences: { ...c.preferences, ...patch } as AppContext['preferences'] } : c,
      )
    },
    onSettled: () => client.invalidateQueries({ queryKey: queryKeys.context.all }),
  })
}
