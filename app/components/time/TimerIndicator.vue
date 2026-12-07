<script setup lang="ts">
import { Square, Timer, TriangleAlert } from '@lucide/vue'
import { t } from '#shared/utils/i18n'
import { taskKey } from '#shared/utils/tasks'
import { formatClock, formatDuration, LONG_TIMER } from '#shared/utils/time'
import { useElapsed, useTimerActions } from '~/features/time/queries'

/**
 * `row` names the task (sidebar), `compact` is just the clock (mobile header) and `stacked` fits the
 * collapsed sidebar.
 */
withDefaults(defineProps<{ variant?: 'row' | 'compact' | 'stacked' }>(), { variant: 'row' })
const { timer, seconds } = useElapsed()
const controls = useTimerActions()
const long = computed(() => seconds.value >= LONG_TIMER)
const key = computed(() =>
  timer.value?.project_key ? taskKey(timer.value.project_key, timer.value.task_number!) : null,
)
</script>

<template>
  <div
    v-if="timer"
    class="flex items-center gap-1.5 rounded-lg bg-primary-soft text-xs"
    :class="variant === 'stacked' ? 'flex-col py-1.5 text-[0.625rem]' : 'py-1 pr-1 pl-2'"
    role="group"
    :aria-label="t('Running timer')"
    :title="long ? t('This timer has been running for over {time}.', { time: formatDuration(LONG_TIMER) }) : undefined"
  >
    <TriangleAlert v-if="long" class="size-3.5 shrink-0 text-warning" :aria-label="t('Running unusually long')" />
    <Timer v-else-if="variant !== 'compact'" class="size-3.5 shrink-0 text-primary" aria-hidden="true" />
    <template v-if="variant === 'row'">
      <NuxtLink
        v-if="key"
        :to="`/t/${timer.task_id}`"
        class="min-w-0 flex-1 truncate hover:underline"
        :title="timer.task_title ?? undefined"
        >{{ key }} {{ timer.task_title }}</NuxtLink
      >
      <span v-else class="min-w-0 flex-1 truncate text-muted">{{ t('A task you can no longer open') }}</span>
    </template>
    <span class="font-medium tabular-nums" role="timer">
      <NuxtLink
        v-if="variant !== 'row' && key"
        :to="`/t/${timer.task_id}`"
        :aria-label="t('Open {name}', { name: key })"
        >{{ formatClock(seconds) }}</NuxtLink
      >
      <template v-else>{{ formatClock(seconds) }}</template>
    </span>
    <UiButton
      variant="ghost"
      size="icon-sm"
      :aria-label="key ? t('Stop timer on {name}', { name: key }) : t('Stop timer')"
      :disabled="controls.stop.isPending.value"
      @click="controls.stop.mutate(timer.id)"
      ><Square class="fill-current"
    /></UiButton>
  </div>
</template>
