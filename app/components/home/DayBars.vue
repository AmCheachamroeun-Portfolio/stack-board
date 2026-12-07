<script setup lang="ts">
import { format, parseISO } from 'date-fns'
import { formatDuration } from '#shared/utils/time'

/** Time logged on each day of a week, as bars with the figure written out for screen readers. */
const props = defineProps<{ days: string[]; seconds: Record<string, number> }>()
const most = computed(() => Math.max(3600, ...props.days.map((d) => props.seconds[d] ?? 0)))
</script>

<template>
  <ul class="grid grid-cols-7 gap-1">
    <li
      v-for="day in days"
      :key="day"
      class="flex flex-col items-center gap-1"
      :title="formatDuration(seconds[day] ?? 0)"
    >
      <span class="flex h-12 w-full items-end overflow-hidden rounded-sm bg-active" aria-hidden="true"
        ><span class="w-full bg-primary" :style="{ height: `${((seconds[day] ?? 0) / most) * 100}%` }"
      /></span>
      <span class="text-[0.625rem] text-subtle">{{ format(parseISO(day), 'EEEEE') }}</span>
      <span class="sr-only">{{ format(parseISO(day), 'EEEE') }}: {{ formatDuration(seconds[day] ?? 0) }}</span>
    </li>
  </ul>
</template>
