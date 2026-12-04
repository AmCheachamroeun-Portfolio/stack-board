<script setup lang="ts">
import { Square, Timer } from '@lucide/vue'
import { taskKey } from '#shared/utils/tasks'
import { formatClock } from '#shared/utils/time'
import { useElapsed, useTimerActions } from '~/features/time/queries'

/**
 * `row` names the task (sidebar), `compact` is just the clock (mobile header) and `stacked` fits the
 * collapsed sidebar.
 */
withDefaults(defineProps<{ variant?: 'row' | 'compact' | 'stacked' }>(), { variant: 'row' })
const { timer, seconds } = useElapsed()
const controls = useTimerActions()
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
    aria-label="Running timer"
  >
    <Timer v-if="variant !== 'compact'" class="size-3.5 shrink-0 text-primary" aria-hidden="true" />
    <template v-if="variant === 'row'">
      <NuxtLink
        v-if="key"
        :to="`/t/${timer.task_id}`"
        class="min-w-0 flex-1 truncate hover:underline"
        :title="timer.task_title ?? undefined"
        >{{ key }} {{ timer.task_title }}</NuxtLink
      >
      <span v-else class="min-w-0 flex-1 truncate text-muted">A task you can no longer open</span>
    </template>
    <span class="font-medium tabular-nums" role="timer">
      <NuxtLink v-if="variant !== 'row' && key" :to="`/t/${timer.task_id}`" :aria-label="`Open ${key}`">{{
        formatClock(seconds)
      }}</NuxtLink>
      <template v-else>{{ formatClock(seconds) }}</template>
    </span>
    <UiButton
      variant="ghost"
      size="icon-sm"
      :aria-label="`Stop timer${key ? ` on ${key}` : ''}`"
      :disabled="controls.stop.isPending.value"
      @click="controls.stop.mutate(timer.id)"
      ><Square class="fill-current"
    /></UiButton>
  </div>
</template>
