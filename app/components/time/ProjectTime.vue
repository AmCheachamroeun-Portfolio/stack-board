<script setup lang="ts">
import { format, subDays } from 'date-fns'
import { toDateKey } from '#shared/utils/dates'
import { taskKey } from '#shared/utils/tasks'
import { againstEstimate, formatDuration, weekDays } from '#shared/utils/time'
import { useProjectContext } from '~/features/projects/context'
import { useProjectTime } from '~/features/time/queries'

const { projectId, board } = useProjectContext()
const period = ref<'week' | 'month' | 'all'>('week')
const from = computed(() => {
  if (period.value === 'all') return null
  return period.value === 'week' ? weekDays(toDateKey(new Date()))[0]! : toDateKey(subDays(new Date(), 29))
})
const query = useProjectTime(projectId, from)
const data = computed(() => query.data.value)
const missing = computed(() => (query.error.value as { code?: string } | null)?.code === 'PGRST202')
const people = computed(
  () =>
    data.value?.people.map((p) => ({
      id: p.user_id ?? 'former',
      label: p.full_name ?? 'Former member',
      value: p.seconds,
      text: formatDuration(p.seconds),
    })) ?? [],
)
const estimate = computed(() =>
  data.value ? againstEstimate(data.value.estimated_hours, data.value.spent_on_estimated) : null,
)
const since = computed(() => (from.value ? `since ${format(new Date(`${from.value}T00:00`), 'd MMM')}` : 'in total'))
</script>

<template>
  <section v-if="!missing" aria-labelledby="project-time-heading">
    <div class="mb-3 flex flex-wrap items-center gap-3">
      <h2 id="project-time-heading" class="font-semibold">Tracked time</h2>
      <UiSelect v-model="period" class="ml-auto w-36" aria-label="Period">
        <option value="week">This week</option>
        <option value="month">Last 30 days</option>
        <option value="all">All time</option>
      </UiSelect>
    </div>
    <p v-if="query.error.value" class="text-xs text-destructive" role="alert">
      Tracked time could not be loaded.
      <button type="button" class="underline" @click="query.refetch()">Retry</button>
    </p>
    <UiSkeleton v-else-if="!data" class="h-28" />
    <template v-else>
      <p class="text-xs text-muted">
        <span class="text-xl font-semibold tracking-tight text-foreground tabular-nums">{{
          formatDuration(data.total_seconds)
        }}</span>
        {{ since }}. Running timers are added when they stop.
      </p>
      <p v-if="estimate" class="mt-1 text-xs text-muted">
        Tasks with an estimate: {{ formatDuration(data.spent_on_estimated) }} spent of
        {{ formatDuration(estimate.estimate) }} estimated<template v-if="estimate.over"
          >, <span class="text-destructive">{{ formatDuration(estimate.over) }} over</span></template
        ><template v-else>, {{ formatDuration(estimate.remaining) }} left</template>.
      </p>
      <div v-if="data.tasks.length" class="mt-3 grid gap-4 lg:grid-cols-2">
        <div>
          <h3 class="mb-2 text-xs font-semibold">By person</h3>
          <BarList label="Tracked time per person" :rows="people" />
        </div>
        <div class="min-w-0">
          <h3 class="mb-1 text-xs font-semibold">By task</h3>
          <table class="w-full table-fixed text-xs">
            <thead class="text-left text-subtle">
              <tr>
                <th class="py-1 font-medium">Task</th>
                <th class="w-16 py-1 text-right font-medium">Time</th>
                <th class="w-20 py-1 text-right font-medium">Estimate</th>
              </tr>
            </thead>
            <tbody class="divide-y border-t">
              <tr v-for="t in data.tasks.slice(0, 10)" :key="t.task_id">
                <td class="truncate py-1">
                  <NuxtLink :to="{ query: { task: t.task_id } }" class="hover:underline"
                    ><span class="text-subtle tabular-nums">{{ taskKey(board.project.key, t.number) }}</span>
                    {{ t.title }}</NuxtLink
                  >
                </td>
                <td class="py-1 text-right tabular-nums">{{ formatDuration(t.seconds) }}</td>
                <td
                  class="py-1 text-right tabular-nums"
                  :class="againstEstimate(t.estimate_hours, t.total_seconds)?.over ? 'text-destructive' : 'text-muted'"
                >
                  {{ t.estimate_hours ? `${t.estimate_hours}h` : '–' }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <p v-else class="mt-2 text-xs text-subtle">No time was tracked {{ since }}.</p>
    </template>
  </section>
</template>
