<script setup lang="ts">
import { useInfiniteQuery } from '@tanstack/vue-query'
import type { Json } from '#shared/types/database.types'
import type { TaskDetail } from '#shared/types/models'
import { formatDateTime } from '#shared/utils/dates'
import { t } from '#shared/utils/i18n'
import { queryKeys } from '~/features/queryKeys'

const props = defineProps<{ task: TaskDetail; canRestore: boolean; saving: boolean }>()
const emit = defineEmits<{
  restore: [value: { description: Json | null; description_text: string; expectedVersion: number }]
}>()
const open = defineModel<boolean>('open', { required: true })
const db = useDb()
const { confirm } = useConfirm()
const { dateStyle, timeFormat } = usePrefs()
const pageSize = 20
const query = useInfiniteQuery({
  queryKey: computed(() => queryKeys.descriptionHistory.of(props.task.project_id, props.task.id)),
  initialPageParam: null as number | null,
  queryFn: ({ pageParam }) => {
    const request = db
      .from('task_description_versions')
      .select('content_version, description, description_text, recorded_at, author:profiles(full_name)')
      .eq('task_id', props.task.id)
      .eq('project_id', props.task.project_id)
      .order('content_version', { ascending: false })
      .limit(pageSize)
    return unwrap(pageParam === null ? request : request.lt('content_version', pageParam))
  },
  getNextPageParam: (page) => (page.length === pageSize ? page.at(-1)?.content_version : undefined),
  retry: (count, error) => !isMissingFeature(error) && count < 2,
})
const versions = computed(() => query.data.value?.pages.flat() ?? [])
const selectedVersion = ref<number | null>(null)
const selected = computed(() => versions.value.find((version) => version.content_version === selectedVersion.value))
const canRestoreSelected = computed(
  () =>
    props.canRestore &&
    selected.value &&
    JSON.stringify(selected.value.description) !== JSON.stringify(props.task.description),
)

async function restore() {
  const version = selected.value
  if (!version || !canRestoreSelected.value || props.saving) return
  const expectedVersion = props.task.content_version
  if (
    !(await confirm({
      title: t('Restore this description?'),
      description: t('Restoring saves a new version of the task description.'),
      confirmLabel: t('Restore'),
    }))
  )
    return
  emit('restore', { description: version.description, description_text: version.description_text, expectedVersion })
}
</script>

<template>
  <UiDialog v-model:open="open" wide :title="t('Description history')">
    <ErrorState v-if="query.error.value && !query.data.value" :error="query.error.value" @retry="query.refetch()" />
    <UiSkeleton v-else-if="query.isPending.value" class="h-20" />
    <p v-else-if="!versions.length" class="text-xs text-muted">{{ t('No description versions yet.') }}</p>
    <template v-else>
      <ul class="divide-y">
        <li v-for="version in versions" :key="version.content_version">
          <button
            type="button"
            class="flex w-full flex-wrap items-center justify-between gap-x-2 rounded px-2 py-2 text-left text-xs hover:bg-hover"
            :aria-pressed="selectedVersion === version.content_version"
            :class="selectedVersion === version.content_version && 'bg-hover font-semibold'"
            @click="selectedVersion = version.content_version"
          >
            <span>{{ version.author?.full_name ?? t('Author unavailable') }}</span>
            <time class="text-subtle" :datetime="version.recorded_at">{{
              formatDateTime(version.recorded_at, dateStyle, timeFormat)
            }}</time>
          </button>
        </li>
      </ul>
      <p v-if="query.isFetchNextPageError.value" class="my-2 text-xs text-destructive" role="alert">
        {{ toMessage(query.error.value) }}
      </p>
      <UiButton
        v-if="query.hasNextPage.value"
        size="sm"
        :loading="query.isFetching.value"
        @click="query.fetchNextPage()"
      >
        {{ t('Show more versions') }}
      </UiButton>
      <div v-if="selected" class="mt-3 grid gap-3 border-t pt-3 sm:grid-cols-2">
        <section class="min-w-0 break-words">
          <h3 class="mb-1 text-xs font-semibold">{{ t('Selected version') }}</h3>
          <LazyRichEditor
            v-if="selected.description"
            :key="selected.content_version"
            :content="selected.description"
            :label="t('Selected version')"
            :editable="false"
          />
          <p v-else class="text-xs text-subtle">{{ t('No description.') }}</p>
        </section>
        <section class="min-w-0 break-words">
          <h3 class="mb-1 text-xs font-semibold">{{ t('Current description') }}</h3>
          <LazyRichEditor
            v-if="task.description"
            :key="task.content_version"
            :content="task.description"
            :label="t('Current description')"
            :editable="false"
          />
          <p v-else class="text-xs text-subtle">{{ t('No description.') }}</p>
        </section>
      </div>
    </template>
    <template #footer>
      <UiButton v-if="canRestoreSelected" :loading="saving" variant="primary" @click="restore">{{
        t('Restore')
      }}</UiButton>
      <UiButton variant="ghost" @click="open = false">{{ t('Close') }}</UiButton>
    </template>
  </UiDialog>
</template>
