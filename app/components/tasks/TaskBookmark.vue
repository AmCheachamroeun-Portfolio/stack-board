<script setup lang="ts">
import { Bookmark } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { t } from '#shared/utils/i18n'
import { queryKeys } from '~/features/queryKeys'

const props = defineProps<{ taskId: string }>()
const db = useDb()
const actor = useUserId()
const client = useQueryClient()
const key = computed(() => queryKeys.taskBookmark.of(actor.value, props.taskId))
const state = useQuery({
  queryKey: key,
  enabled: () => !!actor.value,
  retry: false,
  queryFn: async ({ signal }) => {
    const rows = await unwrap(
      db
        .from('task_bookmarks')
        .select('task_id')
        .eq('user_id', actor.value!)
        .eq('task_id', props.taskId)
        .abortSignal(signal),
    )
    return rows.length > 0
  },
})
const change = useMutation({
  mutationFn: (value: { id: string; user: string; enabled: boolean }) =>
    check(db.rpc('set_task_bookmark', { p_task: value.id, p_enabled: value.enabled })),
  onSuccess: (_data, value) => {
    client.setQueryData(queryKeys.taskBookmark.of(value.user, value.id), value.enabled)
    return client.invalidateQueries({ queryKey: queryKeys.home.personal('bookmarks') })
  },
})
function toggle() {
  const user = actor.value
  if (user && state.isSuccess.value && !change.isPending.value)
    change.mutate({ id: props.taskId, user, enabled: !state.data.value })
}
</script>

<template>
  <UiButton
    v-if="!isMissingFeature(state.error.value)"
    variant="ghost"
    size="icon"
    :aria-label="t('Bookmark task')"
    :aria-pressed="state.data.value === true"
    :disabled="state.isPending.value || change.isPending.value"
    :title="state.data.value ? t('Remove bookmark') : t('Bookmark task')"
    @click="state.isError.value ? state.refetch() : toggle()"
  >
    <Bookmark :class="state.data.value && 'fill-current text-primary'" />
  </UiButton>
</template>
