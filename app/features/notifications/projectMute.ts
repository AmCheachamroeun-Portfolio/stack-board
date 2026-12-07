import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useIntervalFn } from '@vueuse/core'
import { t } from '#shared/utils/i18n'
import { queryKeys } from '~/features/queryKeys'
import type { MenuItem } from '~/utils/menu'

export function useProjectMuteMenu(projectId: Ref<string>, visible: Ref<boolean>) {
  const db = useDb()
  const client = useQueryClient()
  const actor = useUserId()
  const query = useQuery({
    queryKey: computed(() => queryKeys.projectMute.of(actor.value, projectId.value)),
    enabled: () => visible.value && !!actor.value,
    queryFn: async ({ signal }) => {
      const { data, error } = await db
        .from('project_notification_mutes')
        .select('expires_at')
        .eq('user_id', actor.value!)
        .eq('project_id', projectId.value)
        .abortSignal(signal)
        .maybeSingle()
      if (error) throw error
      return data
    },
  })
  const now = ref(Date.now())
  const expiry = computed(() => query.data.value?.expires_at)
  const { pause, resume } = useIntervalFn(
    () => {
      now.value = Date.now()
      if (!expiry.value || Date.parse(expiry.value) <= now.value) pause()
    },
    60_000,
    { immediate: false },
  )
  watch(
    expiry,
    (value) => {
      now.value = Date.now()
      if (value && Date.parse(value) > now.value) resume()
      else pause()
    },
    { immediate: true },
  )
  const muted = computed(() => {
    const row = query.data.value
    return !!row && (row.expires_at === null || Date.parse(row.expires_at) > now.value)
  })
  const change = useMutation({
    mutationFn: (value: { user: string; project: string; hours: number | null }) =>
      check(db.rpc('set_project_notification_mute', { p_project: value.project, p_hours: value.hours })),
    onSuccess: (_data, value) =>
      client.invalidateQueries({ queryKey: queryKeys.projectMute.of(value.user, value.project) }),
  })
  const set = (hours: number | null) => {
    if (actor.value && !change.isPending.value) change.mutate({ user: actor.value, project: projectId.value, hours })
  }
  return computed<MenuItem[]>(() => {
    if (query.isError.value && !isMissingFeature(query.error.value))
      return [{ label: t('Retry notification preferences'), onSelect: () => void query.refetch() }]
    if (!query.isSuccess.value) return []
    return [
      {
        label: muted.value ? t('Project notifications muted') : t('Mute project notifications'),
        disabled: change.isPending.value,
        children: [
          ...(muted.value ? [{ label: t('Unmute notifications'), onSelect: () => set(0) }] : []),
          { label: t('For 24 hours'), onSelect: () => set(24) },
          { label: t('For 7 days'), onSelect: () => set(168) },
          { label: t('Until unmuted'), onSelect: () => set(null) },
        ],
      },
    ]
  })
}
