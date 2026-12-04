<script setup lang="ts">
import { ChevronLeft, ChevronRight, Clock } from '@lucide/vue'
import { format, parseISO } from 'date-fns'
import { toDateKey } from '#shared/utils/dates'
import { taskKey } from '#shared/utils/tasks'
import { formatDuration, totalByDay, weekDays } from '#shared/utils/time'
import { useElapsed, useMyTime } from '~/features/time/queries'
import { useWorkspace } from '~/features/workspaces/queries'

useHead({ title: 'Time' })
const today = toDateKey(new Date())
const shift = ref(0)
const days = computed(() => weekDays(today, shift.value))
const query = useMyTime(
  computed(() => days.value[0]!),
  computed(() => days.value[6]!),
)
const { role } = useWorkspace()
const { timer, seconds } = useElapsed()
const entries = computed(() => query.data.value ?? [])
const totals = computed(() => totalByDay(entries.value))
// The running clock counts towards the day it was started on.
const runningDay = computed(() => entries.value.find((e) => e.id === timer.value?.id)?.work_date)
const dayTotal = (day: string) => (totals.value[day] ?? 0) + (runningDay.value === day ? seconds.value : 0)
const weekTotal = computed(() => days.value.reduce((sum, day) => sum + dayTotal(day), 0))
const peak = computed(() => Math.max(...days.value.map(dayTotal), 1))
const groups = computed(() =>
  [...days.value]
    .reverse()
    .map((day) => ({ day, entries: entries.value.filter((e) => e.work_date === day) }))
    .filter((g) => g.entries.length),
)
const label = (day: string, pattern = 'EEE d MMM') => format(parseISO(day), pattern)
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <PageHeader>
      <h1 class="font-semibold">Time</h1>
      <template #actions>
        <UiButton variant="ghost" size="icon" aria-label="Previous week" @click="shift--"><ChevronLeft /></UiButton>
        <UiButton size="sm" :disabled="shift === 0" @click="shift = 0">This week</UiButton>
        <UiButton variant="ghost" size="icon" aria-label="Next week" :disabled="shift >= 0" @click="shift++"
          ><ChevronRight
        /></UiButton>
      </template>
    </PageHeader>
    <div class="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
      <ErrorState v-if="query.error.value && !query.data.value" :error="query.error.value" @retry="query.refetch()" />
      <div
        v-else-if="!query.data.value"
        class="mx-auto flex max-w-3xl flex-col gap-2"
        role="status"
        aria-label="Loading"
      >
        <UiSkeleton class="h-28" /><UiSkeleton class="h-9" /><UiSkeleton class="h-9" />
      </div>
      <div v-else class="mx-auto flex max-w-3xl flex-col gap-3 pb-8">
        <section class="rounded-xl bg-surface p-4 shadow-card" aria-labelledby="week-heading">
          <div class="flex flex-wrap items-baseline gap-x-6 gap-y-1">
            <h2 id="week-heading" class="font-semibold">
              {{ label(days[0]!, 'd MMM') }} – {{ label(days[6]!, 'd MMM yyyy') }}
            </h2>
            <p class="text-xs text-muted">
              Week <span class="font-semibold text-foreground tabular-nums">{{ formatDuration(weekTotal) }}</span>
            </p>
            <p v-if="shift === 0" class="text-xs text-muted">
              Today
              <span class="font-semibold text-foreground tabular-nums">{{ formatDuration(dayTotal(today)) }}</span>
            </p>
          </div>
          <ul class="mt-3 grid grid-cols-7 gap-1.5" aria-label="Time per day">
            <li v-for="day in days" :key="day" class="flex flex-col items-center gap-1 text-[0.6875rem]">
              <span class="flex h-16 w-full items-end justify-center" aria-hidden="true"
                ><span
                  class="w-full max-w-8 rounded-t-sm bg-(--viz-1)"
                  :style="{ height: `${(dayTotal(day) / peak) * 100}%` }"
              /></span>
              <span :class="day === today ? 'font-semibold' : 'text-muted'">{{ label(day, 'EEE') }}</span>
              <span class="text-subtle tabular-nums">{{ dayTotal(day) ? formatDuration(dayTotal(day)) : '–' }}</span>
            </li>
          </ul>
        </section>
        <div v-if="!groups.length" class="rounded-xl bg-surface shadow-card">
          <EmptyState
            :icon="Clock"
            title="No time tracked this week"
            description="Open a task and start its timer, or log time you have already spent."
          />
        </div>
        <section v-for="group in groups" :key="group.day" :aria-label="label(group.day, 'EEEE d MMMM')">
          <h2 class="mb-1 flex justify-between px-1 text-xs font-semibold">
            <span>{{ label(group.day, 'EEEE d MMMM') }}</span>
            <span class="tabular-nums">{{ formatDuration(dayTotal(group.day)) }}</span>
          </h2>
          <ul class="divide-y rounded-xl bg-surface px-3 py-1 shadow-card">
            <TimeEntryRow
              v-for="entry in group.entries"
              :key="entry.id"
              :entry="entry"
              :name="`time on ${taskKey(entry.project_key, entry.task_number)}`"
              :can-edit="role !== 'viewer'"
              :can-delete="role !== 'viewer'"
            >
              <NuxtLink :to="`/t/${entry.task_id}`" class="block truncate hover:underline">
                <span class="text-xs text-subtle tabular-nums">{{
                  taskKey(entry.project_key, entry.task_number)
                }}</span>
                {{ entry.task_title }}
              </NuxtLink>
              <p class="truncate text-[0.6875rem] text-subtle">{{ entry.project_name }}</p>
            </TimeEntryRow>
          </ul>
        </section>
      </div>
    </div>
  </div>
</template>
