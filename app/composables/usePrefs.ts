import { useAppContext } from '~/features/workspaces/queries'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import type { Database } from '#shared/types/database.types'
import type { AppContext } from '#shared/types/models'
import type { DateStyle } from '#shared/utils/dates'
import { queryKeys } from '~/features/queryKeys'

const preferenceWrite = ['save-user-preferences'] as const
type PreferencePatch = Database['public']['Tables']['user_preferences']['Update']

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
  const mutation = useMutation({
    mutationKey: preferenceWrite,
    scope: { id: 'user-preferences' },
    mutationFn: ({ id, patch }: { id: string | null; patch: PreferencePatch }) => {
      if (!id || id !== userId.value) throw Object.assign(new Error('Authentication required'), { code: '42501' })
      return affected(db.from('user_preferences').update(patch).eq('user_id', id).select('user_id'))
    },
    onMutate: async ({ id, patch }) => {
      if (!id) return
      const queryKey = queryKeys.context.of(id)
      await client.cancelQueries({ queryKey })
      client.setQueryData<AppContext>(queryKey, (c) =>
        c && c.preferences ? { ...c, preferences: { ...c.preferences, ...patch } as AppContext['preferences'] } : c,
      )
    },
    onSettled: () => {
      if (client.isMutating({ mutationKey: preferenceWrite }) === 1)
        return client.invalidateQueries({ queryKey: queryKeys.context.all })
    },
  })
  return {
    ...mutation,
    mutate: (patch: PreferencePatch) => mutation.mutate({ id: userId.value ?? null, patch }),
    mutateAsync: (patch: PreferencePatch) => mutation.mutateAsync({ id: userId.value ?? null, patch }),
  }
}
