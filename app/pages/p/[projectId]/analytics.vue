<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { format, parseISO } from 'date-fns'
import { ChartNoAxesColumn } from '@lucide/vue'
import { PRIORITIES, type Priority } from '#shared/constants'
import type { Analytics, BurndownPoint } from '#shared/types/models'
import { burndownSeries } from '#shared/utils/burndown'
import { percent } from '#shared/utils/tasks'
import { useProjectContext } from '~/features/projects/context'
import { queryKeys } from '~/features/queryKeys'

const { projectId, board } = useProjectContext()
const db = useDb()
// Keyed under the board so realtime invalidation refreshes figures too.
const stamp = computed(() =>
  board.value.tasks.reduce(
    (latest, t) => (t.updated_at > latest ? t.updated_at : latest),
    String(board.value.tasks.length),
  ),
)
const query = useQuery({
  queryKey: queryKeys.analytics.of(projectId, stamp),
  queryFn: async () => (await unwrap(db.rpc('get_analytics', { p_project: projectId.value }))) as unknown as Analytics,
  placeholderData: (previous) => previous,
})
const data = computed(() => query.data.value)

const sprintChoices = computed(() =>
  board.value.sprints
    .filter((s) => s.status !== 'planned')
    .sort((a, b) => (b.started_at ?? '').localeCompare(a.started_at ?? '')),
)
const picked = ref('')
const sprint = computed(
  () =>
    sprintChoices.value.find((s) => s.id === picked.value) ??
    sprintChoices.value.find((s) => s.status === 'active') ??
    sprintChoices.value[0],
)
const history = useQuery({
  queryKey: queryKeys.burndown.of(
    computed(() => sprint.value?.id),
    stamp,
  ),
  queryFn: async () =>
    (await unwrap(db.rpc('get_burndown', { p_sprint: sprint.value!.id }))) as unknown as BurndownPoint[],
  enabled: () => !!sprint.value,
  placeholderData: (previous) => previous,
})
const burndown = computed(() =>
  history.data.value ? burndownSeries(history.data.value, sprint.value?.end_date ?? null) : null,
)

const figures = computed(() =>
  data.value
    ? [
        { label: 'Tasks', value: data.value.total },
        { label: 'Completed', value: data.value.completed },
        { label: 'Completion', value: `${percent(data.value.completed, data.value.total)}%` },
        { label: 'Overdue', value: data.value.overdue },
      ]
    : [],
)
const byStatus = computed(() => data.value?.by_status.map((s) => ({ id: s.name, label: s.name, value: s.count })) ?? [])
const byPriority = computed(() =>
  PRIORITIES.map((p) => ({ id: p.value, label: p.label, value: data.value?.by_priority[p.value] ?? 0 })),
)
const workload = computed(
  () =>
    data.value?.workload.map((w) => ({
      id: w.user_id,
      label: w.full_name,
      value: w.open,
      detail: board.value.project.sprints_enabled ? `${w.points} pts` : undefined,
    })) ?? [],
)
const weeks = computed(() => data.value?.trend.map((t) => format(parseISO(t.week), 'd MMM')) ?? [])
const card = 'rounded-xl bg-surface p-4 shadow-card'
</script>

<template>
  <div class="h-full overflow-y-auto p-3 sm:p-4">
    <ErrorState v-if="query.error.value && !data" :error="query.error.value" @retry="query.refetch()" />
    <div
      v-else-if="!data"
      class="mx-auto grid max-w-5xl gap-3 lg:grid-cols-2"
      role="status"
      aria-label="Loading analytics"
    >
      <UiSkeleton v-for="n in 4" :key="n" class="h-56" />
    </div>
    <EmptyState
      v-else-if="!data.total"
      :icon="ChartNoAxesColumn"
      title="Nothing to measure yet"
      description="Figures appear as soon as this project has tasks."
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
          <h2 class="mb-3 font-semibold">By status</h2>
          <BarList label="Tasks by status" :rows="byStatus" />
        </section>
        <section :class="card">
          <h2 class="mb-3 font-semibold">By priority</h2>
          <BarList label="Tasks by priority" :rows="byPriority"
            ><template #icon="{ row }"><PriorityIcon :priority="row.id as Priority" /></template
          ></BarList>
        </section>
        <section :class="card">
          <div class="mb-3 flex items-center gap-2">
            <h2 class="font-semibold">Open work per person</h2>
            <NuxtLink :to="`/p/${projectId}/workload`" class="ml-auto text-xs text-primary hover:underline"
              >Plan capacity</NuxtLink
            >
          </div>
          <BarList v-if="workload.length" label="Open tasks per assignee" :rows="workload" />
          <p v-else class="text-xs text-subtle">No open task has an assignee.</p>
        </section>
        <section :class="card">
          <h2 class="mb-2 font-semibold">Last 8 weeks</h2>
          <LazyLineChart
            unit="Week of"
            summary="Tasks created and completed per week over the last eight weeks"
            :labels="weeks"
            :series="[
              { name: 'Completed', token: 'viz-1', values: data.trend.map((t) => t.completed) },
              { name: 'Created', token: 'viz-2', values: data.trend.map((t) => t.created) },
            ]"
          />
        </section>
      </div>
      <ProjectTime :class="card" />
      <section v-if="board.project.sprints_enabled" :class="card">
        <div class="mb-2 flex flex-wrap items-center gap-3">
          <h2 class="font-semibold">Sprint burndown</h2>
          <UiSelect
            v-if="sprint"
            :model-value="sprint.id"
            class="ml-auto w-48"
            aria-label="Sprint"
            @update:model-value="picked = String($event)"
            ><option v-for="s in sprintChoices" :key="s.id" :value="s.id">{{ s.name }}</option></UiSelect
          >
        </div>
        <p v-if="!sprint" class="text-xs text-subtle">
          Burndown is drawn from recorded history once a sprint has started.
        </p>
        <LazyLineChart
          v-else-if="burndown"
          unit="Day"
          :summary="`Remaining ${burndown.unit} in ${sprint.name}`"
          :labels="burndown.labels"
          :series="[
            { name: `Remaining ${burndown.unit}`, token: 'viz-1', values: burndown.remaining },
            { name: 'Even pace', token: 'viz-ref', dashed: true, values: burndown.ideal },
          ]"
        />
        <UiSkeleton v-else-if="history.isLoading.value" class="h-52" />
        <p v-else class="text-xs text-subtle">No history was recorded for this sprint.</p>
      </section>
    </div>
  </div>
</template>
