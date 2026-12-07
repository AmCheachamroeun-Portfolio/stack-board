<script setup lang="ts">
import { format, parseISO, subDays } from 'date-fns'
import { toDateKey } from '#shared/utils/dates'
import { t } from '#shared/utils/i18n'
import { taskKey } from '#shared/utils/tasks'
import { againstEstimate, formatDuration, weekDays } from '#shared/utils/time'
import { useProjectContext } from '~/features/projects/context'
import { useProjectTime } from '~/features/time/queries'

const { projectId, board } = useProjectContext()
const period = ref<'week' | 'month' | 'all'>('week')
const today = useToday()
const from = computed(() => {
  if (period.value === 'all') return null
  return period.value === 'week' ? weekDays(today.value)[0]! : toDateKey(subDays(parseISO(today.value), 29))
})
const showAll = ref(false)
const tasks = computed(() => (showAll.value ? data.value?.tasks : data.value?.tasks.slice(0, 10)) ?? [])
const query = useProjectTime(projectId, from)
const data = computed(() => query.data.value)
const missing = computed(() => (query.error.value as { code?: string } | null)?.code === 'PGRST202')
const people = computed(
  () =>
    data.value?.people.map((p) => ({
      id: p.user_id ?? 'former',
      label: p.full_name ?? t('Former member'),
      value: p.seconds,
      text: formatDuration(p.seconds),
    })) ?? [],
)
const estimate = computed(() =>
  data.value ? againstEstimate(data.value.estimated_hours, data.value.spent_on_estimated) : null,
)
const since = computed(() =>
  from.value ? t('since {date}', { date: format(new Date(`${from.value}T00:00`), 'd MMM') }) : t('in total'),
)
</script>

<template>
  <section v-if="!missing" aria-labelledby="project-time-heading">
    <div class="mb-3 flex flex-wrap items-center gap-3">
      <h2 id="project-time-heading" class="font-semibold">{{ t('Tracked time') }}</h2>
      <UiSelect v-model="period" class="ml-auto w-36" :aria-label="t('Period')">
        <option value="week">{{ t('This week') }}</option>
        <option value="month">{{ t('Last 30 days') }}</option>
        <option value="all">{{ t('All time') }}</option>
      </UiSelect>
    </div>
    <p v-if="query.error.value" class="text-xs text-destructive" role="alert">
      {{ t('Tracked time could not be loaded.') }}
      <button type="button" class="underline" @click="query.refetch()">{{ t('Retry') }}</button>
    </p>
    <UiSkeleton v-else-if="!data" class="h-28" />
    <template v-else>
      <p class="text-xs text-muted">
        <span class="text-xl font-semibold tracking-tight text-foreground tabular-nums">{{
          formatDuration(data.total_seconds)
        }}</span>
        {{ t('{period}. Running timers are added when they stop.', { period: since }) }}
      </p>
      <p v-if="estimate" class="mt-1 text-xs text-muted">
        {{
          t('Tasks with an estimate: {spent} spent of {estimate} estimated', {
            spent: formatDuration(data.spent_on_estimated),
            estimate: formatDuration(estimate.estimate),
          })
        }}<template v-if="estimate.over"
          >,
          <span class="text-destructive">{{
            t('{time} over', { time: formatDuration(estimate.over) })
          }}</span></template
        ><template v-else>, {{ t('{time} left', { time: formatDuration(estimate.remaining) }) }}</template
        >.
      </p>
      <div v-if="data.tasks.length" class="mt-3 grid gap-4 lg:grid-cols-2">
        <div>
          <h3 class="mb-2 text-xs font-semibold">{{ t('By person') }}</h3>
          <BarList :label="t('Tracked time per person')" :rows="people" />
        </div>
        <div class="min-w-0">
          <h3 class="mb-1 text-xs font-semibold">{{ t('By task') }}</h3>
          <table class="w-full table-fixed text-xs">
            <thead class="text-left text-subtle">
              <tr>
                <th class="py-1 font-medium">{{ t('Task') }}</th>
                <th class="w-16 py-1 text-right font-medium">{{ t('Time') }}</th>
                <th class="w-20 py-1 text-right font-medium">{{ t('Estimate') }}</th>
              </tr>
            </thead>
            <tbody class="divide-y border-t">
              <tr v-for="item in tasks" :key="item.task_id">
                <td class="truncate py-1">
                  <NuxtLink :to="{ query: { task: item.task_id } }" class="hover:underline"
                    ><span class="text-subtle tabular-nums">{{ taskKey(board.project.key, item.number) }}</span>
                    {{ item.title }}</NuxtLink
                  >
                </td>
                <td class="py-1 text-right tabular-nums">{{ formatDuration(item.seconds) }}</td>
                <td
                  class="py-1 text-right tabular-nums"
                  :class="
                    againstEstimate(item.estimate_hours, item.total_seconds)?.over ? 'text-destructive' : 'text-muted'
                  "
                >
                  {{ item.estimate_hours ? t('{count}h', { count: item.estimate_hours }) : '–' }}
                </td>
              </tr>
            </tbody>
          </table>
          <button
            v-if="data.tasks.length > 10"
            type="button"
            class="mt-1 rounded-md text-xs text-muted underline hover:text-foreground"
            :aria-expanded="showAll"
            @click="showAll = !showAll"
          >
            {{ showAll ? t('Show fewer') : t('Show {count} more', { count: data.tasks.length - 10 }) }}
          </button>
          <p
            v-if="showAll && data.task_count && data.task_count > data.tasks.length"
            class="mt-1 text-[0.6875rem] text-subtle"
          >
            {{
              t('Showing the {shown} of {total} tasks with the most time.', {
                shown: data.tasks.length,
                total: data.task_count,
              })
            }}
          </p>
        </div>
      </div>
      <p v-else class="mt-2 text-xs text-subtle">{{ t('No time was tracked {period}.', { period: since }) }}</p>
    </template>
  </section>
</template>
