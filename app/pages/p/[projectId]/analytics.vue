<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { format, parseISO } from 'date-fns'
import { ChartNoAxesColumn } from '@lucide/vue'
import { PRIORITIES, TASK_TYPES, type Priority, type TaskType } from '#shared/constants'
import type { Analytics, BurndownPoint } from '#shared/types/models'
import { burndownSeries } from '#shared/utils/burndown'
import { t } from '#shared/utils/i18n'
import { percent } from '#shared/utils/tasks'
import { useProjectContext } from '~/features/projects/context'
import { queryKeys } from '~/features/queryKeys'

const { projectId, board } = useProjectContext()
const db = useDb()
const query = useQuery({
  queryKey: queryKeys.analytics.of(projectId),
  queryFn: async () => (await unwrap(db.rpc('get_analytics', { p_project: projectId.value }))) as unknown as Analytics,
})
const data = computed(() => query.data.value)

const sprintChoices = computed(() =>
  board.value.sprints
    .filter((s) => s.status !== 'planned')
    .sort((a, b) => (b.started_at ?? '').localeCompare(a.started_at ?? '')),
)
const sprintChart = ref<'down' | 'up'>('down')
const velocityUnit = ref<'points' | 'tasks'>('points')
const velocity = computed(() =>
  sprintChoices.value
    .filter(
      (sprint) =>
        sprint.status === 'completed' &&
        (velocityUnit.value === 'points' ? sprint.completed_points !== null : sprint.completed_count !== null),
    )
    .sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''))
    .slice(0, 12)
    .reverse(),
)
const byType = computed(() => {
  const counts = new Map<TaskType, number>()
  for (const task of board.value.tasks) counts.set(task.type, (counts.get(task.type) ?? 0) + 1)
  return TASK_TYPES.map((item) => ({ id: item.value, label: t(item.label), value: counts.get(item.value) ?? 0 }))
})
const picked = ref('')
const sprint = computed(
  () =>
    sprintChoices.value.find((s) => s.id === picked.value) ??
    sprintChoices.value.find((s) => s.status === 'active') ??
    sprintChoices.value[0],
)
const history = useQuery({
  queryKey: queryKeys.burndown.of(
    projectId,
    computed(() => sprint.value?.id),
  ),
  queryFn: async () =>
    (await unwrap(db.rpc('get_burndown', { p_sprint: sprint.value!.id }))) as unknown as BurndownPoint[],
  enabled: () => !!sprint.value,
})
const burndown = computed(() =>
  history.data.value ? burndownSeries(history.data.value, sprint.value?.end_date ?? null) : null,
)

const figures = computed(() =>
  data.value
    ? [
        { label: t('Tasks'), value: data.value.total },
        { label: t('Completed'), value: data.value.completed },
        { label: t('Completion'), value: `${percent(data.value.completed, data.value.total)}%` },
        { label: t('Overdue'), value: data.value.overdue },
      ]
    : [],
)
const byStatus = computed(() => data.value?.by_status.map((s) => ({ id: s.name, label: s.name, value: s.count })) ?? [])
const byPriority = computed(() =>
  PRIORITIES.map((p) => ({ id: p.value, label: t(p.label), value: data.value?.by_priority[p.value] ?? 0 })),
)
const workload = computed(
  () =>
    data.value?.workload.map((w) => ({
      id: w.user_id,
      label: w.full_name,
      value: w.open,
      detail: board.value.project.sprints_enabled ? t('{count} pts', { count: w.points }) : undefined,
    })) ?? [],
)
const weeks = computed(() => data.value?.trend.map((week) => format(parseISO(week.week), 'd MMM')) ?? [])
const card = 'rounded-xl bg-surface p-4 shadow-card'
</script>

<template>
  <div class="h-full overflow-y-auto p-3 sm:p-4">
    <ErrorState v-if="query.error.value && !data" :error="query.error.value" @retry="query.refetch()" />
    <div
      v-else-if="!data"
      class="mx-auto grid max-w-5xl gap-3 lg:grid-cols-2"
      role="status"
      :aria-label="t('Loading analytics')"
    >
      <UiSkeleton v-for="n in 4" :key="n" class="h-56" />
    </div>
    <EmptyState
      v-else-if="!data.total"
      :icon="ChartNoAxesColumn"
      :title="t('Nothing to measure yet')"
      :description="t('Figures appear as soon as this project has tasks.')"
    />
    <div v-else class="mx-auto flex max-w-5xl flex-col gap-3">
      <dl class="flex flex-wrap gap-x-10 gap-y-2 px-1 py-1">
        <div v-for="figure in figures" :key="figure.label">
          <dt class="text-xs text-muted">{{ figure.label }}</dt>
          <dd class="text-xl font-semibold tracking-tight">{{ figure.value }}</dd>
        </div>
      </dl>
      <div class="grid gap-3 lg:grid-cols-2">
        <section :class="card">
          <h2 class="mb-3 font-semibold">{{ t('By status') }}</h2>
          <BarList :label="t('Tasks by status')" :rows="byStatus" />
        </section>
        <section :class="card">
          <h2 class="mb-3 font-semibold">{{ t('By priority') }}</h2>
          <BarList :label="t('Tasks by priority')" :rows="byPriority"
            ><template #icon="{ row }"><PriorityIcon :priority="row.id as Priority" /></template
          ></BarList>
        </section>
        <section :class="card">
          <div class="mb-3 flex items-center gap-2">
            <h2 class="font-semibold">{{ t('Open work per person') }}</h2>
            <NuxtLink :to="`/p/${projectId}/workload`" class="ml-auto text-xs text-primary hover:underline">{{
              t('Plan capacity')
            }}</NuxtLink>
          </div>
          <BarList v-if="workload.length" :label="t('Open tasks per assignee')" :rows="workload" />
          <p v-else class="text-xs text-subtle">{{ t('No open task has an assignee.') }}</p>
        </section>
        <section :class="card">
          <h2 class="mb-2 font-semibold">{{ t('Last 8 weeks') }}</h2>
          <LazyLineChart
            :unit="t('Week of')"
            :summary="t('Tasks created and completed per week over the last eight weeks')"
            :labels="weeks"
            :series="[
              { name: t('Completed'), token: 'viz-1', values: data.trend.map((week) => week.completed) },
              { name: t('Created'), token: 'viz-2', values: data.trend.map((week) => week.created) },
            ]"
          />
        </section>
      </div>
      <section :class="card">
        <h2 class="mb-3 font-semibold">{{ t('By task type') }}</h2>
        <BarList :label="t('Tasks by type')" :rows="byType">
          <template #icon="{ row }"><TypeIcon :type="row.id as TaskType" /></template>
        </BarList>
      </section>
      <ProjectTime :class="card" />
      <section v-if="board.project.sprints_enabled" :class="card">
        <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 class="font-semibold">{{ t('Sprint velocity') }}</h2>
          <UiSelect v-model="velocityUnit" class="w-36" :aria-label="t('Velocity unit')">
            <option value="points">{{ t('Story points') }}</option>
            <option value="tasks">{{ t('Tasks') }}</option>
          </UiSelect>
        </div>
        <LazyLineChart
          v-if="velocity.length"
          :unit="t('Sprint')"
          :summary="
            velocityUnit === 'points' ? t('Story points completed per sprint') : t('Tasks completed per sprint')
          "
          :labels="velocity.map((item) => item.name)"
          :series="[
            {
              name: velocityUnit === 'points' ? t('Points done') : t('Tasks done'),
              token: 'viz-1',
              values: velocity.map((item) =>
                velocityUnit === 'points' ? item.completed_points : item.completed_count,
              ),
            },
          ]"
        />
        <p v-else class="text-xs text-subtle">{{ t('No completed sprint totals are available.') }}</p>
      </section>
      <section v-if="board.project.sprints_enabled" :class="card">
        <div class="mb-2 flex flex-wrap items-center gap-3">
          <h2 class="font-semibold">{{ sprintChart === 'down' ? t('Sprint burndown') : t('Sprint burnup') }}</h2>
          <UiSelect v-if="sprint" v-model="sprintChart" :aria-label="t('Sprint chart')">
            <option value="down">{{ t('Sprint burndown') }}</option>
            <option value="up">{{ t('Sprint burnup') }}</option>
          </UiSelect>
          <UiSelect
            v-if="sprint"
            :model-value="sprint.id"
            class="ml-auto w-48"
            :aria-label="t('Sprint')"
            @update:model-value="picked = String($event)"
            ><option v-for="s in sprintChoices" :key="s.id" :value="s.id">{{ s.name }}</option></UiSelect
          >
        </div>
        <p v-if="!sprint" class="text-xs text-subtle">
          {{ t('Burndown is drawn from recorded history once a sprint has started.') }}
        </p>
        <LazyLineChart
          v-else-if="burndown && sprintChart === 'down'"
          :unit="t('Day')"
          :summary="
            burndown.unit === 'points'
              ? t('Remaining points in {name}', { name: sprint.name })
              : t('Remaining tasks in {name}', { name: sprint.name })
          "
          :labels="burndown.labels"
          :series="[
            {
              name: burndown.unit === 'points' ? t('Remaining points') : t('Remaining tasks'),
              token: 'viz-1',
              values: burndown.remaining,
            },
            { name: t('Even pace'), token: 'viz-ref', dashed: true, values: burndown.ideal },
          ]"
        />
        <LazyLineChart
          v-else-if="burndown?.scope.some((value) => value !== null)"
          :unit="t('Day')"
          :summary="t('Completed work and scope in {name}', { name: sprint.name })"
          :labels="burndown.labels"
          :series="[
            {
              name: burndown.unit === 'points' ? t('Points done') : t('Tasks done'),
              token: 'viz-1',
              values: burndown.completed,
            },
            {
              name: burndown.unit === 'points' ? t('Points in scope') : t('Tasks in scope'),
              token: 'viz-ref',
              values: burndown.scope,
            },
          ]"
        />
        <ErrorState v-else-if="history.error.value" :error="history.error.value" @retry="history.refetch()" />
        <UiSkeleton v-else-if="history.isLoading.value" class="h-52" />
        <p v-else class="text-xs text-subtle">{{ t('No history was recorded for this sprint.') }}</p>
      </section>
    </div>
  </div>
</template>
