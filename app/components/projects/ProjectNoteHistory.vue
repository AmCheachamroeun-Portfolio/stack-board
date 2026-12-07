<script setup lang="ts">
import { useInfiniteQuery } from '@tanstack/vue-query'
import { formatDateTime } from '#shared/utils/dates'
import { t } from '#shared/utils/i18n'
import { queryKeys } from '~/features/queryKeys'

const props = defineProps<{ noteId: string; revision: number; canRestore: boolean; busy: boolean }>()
const emit = defineEmits<{ restore: [revision: number, expected: number]; close: [] }>()
const db = useDb()
const { confirm } = useConfirm()
const { dateStyle, timeFormat } = usePrefs()
const chosen = ref<number>()
const pageSize = 15
const query = useInfiniteQuery({
  queryKey: computed(() => queryKeys.noteHistory.of(props.noteId)),
  initialPageParam: null as number | null,
  queryFn: ({ pageParam, signal }) => {
    const request = db
      .from('project_note_versions')
      .select('revision, title, category, body, recorded_at, editor:profiles(full_name)')
      .eq('note_id', props.noteId)
      .order('revision', { ascending: false })
      .limit(pageSize)
      .abortSignal(signal)
    return unwrap(pageParam === null ? request : request.lt('revision', pageParam))
  },
  getNextPageParam: (last) => (last.length === pageSize ? last.at(-1)?.revision : undefined),
})
const items = computed(() => query.data.value?.pages.flat() ?? [])
const selected = computed(() => items.value.find((item) => item.revision === chosen.value))
async function restore() {
  const version = selected.value?.revision
  const expected = props.revision
  if (version === undefined || !props.canRestore || props.busy) return
  if (
    await confirm({
      title: t('Restore this note version?'),
      description: t('The current version will remain in the history.'),
      confirmLabel: t('Restore'),
    })
  )
    emit('restore', version, expected)
}
</script>

<template>
  <UiDialog
    :open="true"
    wide
    :title="t('Note history')"
    @update:open="
      (value) => {
        if (!value) emit('close')
      }
    "
  >
    <ErrorState v-if="query.error.value && !items.length" :error="query.error.value" @retry="query.refetch()" />
    <UiSkeleton v-else-if="query.isPending.value" class="h-12" />
    <p v-else-if="!items.length" class="text-sm text-muted">{{ t('No saved note versions yet.') }}</p>
    <template v-else>
      <ul class="divide-y">
        <li v-for="version in items" :key="version.revision">
          <button
            type="button"
            class="flex w-full flex-wrap justify-between gap-2 rounded-md px-2 py-1.5 text-left hover:bg-hover"
            :class="chosen === version.revision && 'bg-active'"
            :aria-pressed="chosen === version.revision"
            @click="chosen = version.revision"
          >
            <span class="break-words">{{ version.title }}</span>
            <span class="text-xs text-subtle">
              {{ version.editor?.full_name ?? t('Author unavailable') }} ·
              {{ formatDateTime(version.recorded_at, dateStyle, timeFormat) }}
            </span>
          </button>
        </li>
      </ul>
      <p v-if="query.isFetchNextPageError.value" class="text-xs text-destructive" role="alert">
        {{ toMessage(query.error.value) }}
      </p>
      <UiButton
        v-if="query.hasNextPage.value"
        size="sm"
        :loading="query.isFetchingNextPage.value"
        @click="query.fetchNextPage()"
      >
        {{ t('Show more versions') }}
      </UiButton>
      <div v-if="selected" class="mt-2 space-y-1 border-t pt-2">
        <h3 class="break-words font-medium">{{ selected.title }}</h3>
        <p v-if="selected.category" class="text-xs text-subtle">{{ selected.category }}</p>
        <LazyRichEditor
          v-if="selected.body"
          :key="selected.revision"
          :content="selected.body"
          :editable="false"
          :label="t('Selected version')"
        />
      </div>
    </template>
    <template #footer>
      <UiButton v-if="selected && canRestore" variant="primary" :loading="busy" @click="restore">{{
        t('Restore')
      }}</UiButton>
      <UiButton variant="ghost" @click="emit('close')">{{ t('Close') }}</UiButton>
    </template>
  </UiDialog>
</template>
