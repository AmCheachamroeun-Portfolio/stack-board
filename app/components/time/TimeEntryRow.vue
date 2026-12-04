<script setup lang="ts">
import { Pencil, Timer, Trash2 } from '@lucide/vue'
import { formatDate } from '#shared/utils/dates'
import { t } from '#shared/utils/i18n'
import { formatDuration } from '#shared/utils/time'
import { useTimeEntryActions, type EntryInput } from '~/features/time/queries'

const props = defineProps<{
  entry: {
    id: string
    work_date: string
    duration_seconds: number | null
    description: string
    source: string
  }
  canEdit: boolean
  canDelete: boolean
  /** What the entry is called in button names, so a screen reader can tell rows apart. */
  name: string
}>()
const actions = useTimeEntryActions()
const { confirm } = useConfirm()
const editing = ref(false)
const running = computed(() => props.entry.duration_seconds === null)

async function save(value: EntryInput) {
  try {
    await actions.update.mutateAsync({ id: props.entry.id, ...value })
    editing.value = false
  } catch {
    // The toast explains; the form keeps what was typed.
  }
}
async function remove() {
  if (
    await confirm({
      title: t('Delete time entry?'),
      description: t('{duration} on {date} is removed from every total.', {
        duration: formatDuration(props.entry.duration_seconds ?? 0),
        date: formatDate(props.entry.work_date),
      }),
      confirmLabel: t('Delete'),
      destructive: true,
    })
  )
    actions.remove.mutate(props.entry.id)
}
</script>

<template>
  <li class="py-1">
    <TimeEntryForm
      v-if="editing && !running"
      :label="t('Edit time entry')"
      :initial="{
        work_date: entry.work_date,
        duration_seconds: entry.duration_seconds!,
        description: entry.description,
      }"
      :saving="actions.update.isPending.value"
      @save="save"
      @cancel="editing = false"
    />
    <div v-else class="flex items-center gap-2">
      <div class="min-w-0 flex-1">
        <slot />
        <p v-if="entry.description" class="truncate text-xs text-muted">{{ entry.description }}</p>
      </div>
      <span v-if="running" class="flex items-center gap-1 text-xs font-medium text-primary"
        ><Timer class="size-3.5" aria-hidden="true" />{{ t('Running') }}</span
      >
      <!-- A timer stopped within its first second still ran, so it reads "<1m" rather than nothing. -->
      <span v-else class="text-xs font-medium tabular-nums">{{ formatDuration(entry.duration_seconds || 1) }}</span>
      <UiButton
        v-if="canEdit && !running"
        variant="ghost"
        size="icon-sm"
        :aria-label="t('Edit {name}', { name })"
        @click="editing = true"
        ><Pencil
      /></UiButton>
      <UiButton
        v-if="canDelete && !running"
        variant="ghost"
        size="icon-sm"
        :aria-label="t('Delete {name}', { name })"
        @click="remove"
        ><Trash2
      /></UiButton>
    </div>
  </li>
</template>
