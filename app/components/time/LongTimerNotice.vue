<script setup lang="ts">
import { Square, TriangleAlert, Trash2 } from '@lucide/vue'
import { t } from '#shared/utils/i18n'
import { formatDuration, LONG_TIMER } from '#shared/utils/time'
import { useElapsed, useTimeEntryActions, useTimerActions } from '~/features/time/queries'

/** Asks about a clock that has run so long it was probably forgotten. Nothing is changed without a choice. */
const props = defineProps<{ taskId?: string }>()
const { timer, seconds } = useElapsed()
const controls = useTimerActions()
const entries = useTimeEntryActions()
const { confirm } = useConfirm()
const shown = computed(
  () => !!timer.value && seconds.value >= LONG_TIMER && (!props.taskId || timer.value.task_id === props.taskId),
)
const busy = computed(() => controls.stop.isPending.value || entries.remove.isPending.value)

async function discard() {
  const entry = timer.value?.id
  if (!entry) return
  if (
    await confirm({
      title: t('Discard this timer?'),
      description: t('The running time is removed and not counted anywhere. This cannot be undone.'),
      confirmLabel: t('Discard'),
      destructive: true,
    })
  )
    entries.remove.mutate(entry)
}
</script>

<template>
  <div v-if="shown" class="flex flex-wrap items-center gap-2 rounded-lg border bg-sunken p-2.5 text-xs" role="status">
    <TriangleAlert class="size-4 shrink-0 text-warning" aria-hidden="true" />
    <p class="min-w-48 flex-1">
      {{
        t('This timer has been running for {time}. If it was left on, stop it and correct the time, or discard it.', {
          time: formatDuration(seconds),
        })
      }}
    </p>
    <span class="ml-auto flex gap-1.5">
      <UiButton size="sm" :disabled="busy" @click="controls.stop.mutate(timer!.id)"
        ><Square class="fill-current" />{{ t('Stop timer') }}</UiButton
      >
      <UiButton size="sm" variant="ghost" :disabled="busy" @click="discard"><Trash2 />{{ t('Discard') }}</UiButton>
    </span>
  </div>
</template>
