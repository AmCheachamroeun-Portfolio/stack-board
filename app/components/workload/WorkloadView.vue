<script setup lang="ts">
import { Gauge, SlidersHorizontal } from '@lucide/vue'
import { addDays, startOfISOWeek } from 'date-fns'
import { CATEGORY_LABELS, PRIORITIES, type ColumnCategory, type Priority } from '#shared/constants'
import { toDateKey } from '#shared/utils/dates'
import { taskKey } from '#shared/utils/tasks'
import {
  buildWorkload,
  daysBetween,
  hoursText,
  MAX_DAY_COLUMNS,
  MAX_PERIOD_DAYS,
  noFilters,
  remainingHours,
} from '#shared/utils/workload'
import { useWorkload } from '~/features/workload/queries'
import { useWorkspace } from '~/features/workspaces/queries'

const SHOWN = 50
const props = defineProps<{
  /** The project in view, or null for the whole workspace. */
  project: string | null
  /** Given on a project's own page, where the project cannot be changed. */
  workspaceId?: string
}>()
const emit = defineEmits<{ 'update:project': [id: string | null] }>()
const route = useRoute()
const { workspace } = useWorkspace()
const ws = computed(() => props.workspaceId ?? workspace.value?.id)
const projectId = computed(() => props.project)
const fixed = computed(() => !!props.workspaceId)

const today = toDateKey(new Date())
const PERIODS = { week: 7, fortnight: 14, month: 28, quarter: 84 } as const
const period = ref<keyof typeof PERIODS | 'custom'>('fortnight')
const monday = startOfISOWeek(new Date())
const custom = reactive({ from: toDateKey(monday), to: toDateKey(addDays(monday, 13)) })
const customError = computed(() => {
  if (period.value !== 'custom') return ''
  if (!custom.from || !custom.to) return 'Choose both dates.'
  if (custom.to < custom.from) return 'The end is before the start.'
  if (daysBetween(custom.from, custom.to) >= MAX_PERIOD_DAYS) return 'Choose six months or less.'
  return ''
})
// While a custom period is incomplete, the last usable one stays on screen.
const range = ref({ from: toDateKey(monday), to: toDateKey(addDays(monday, 13)) })
watchEffect(() => {
  if (period.value !== 'custom')
    range.value = { from: toDateKey(monday), to: toDateKey(addDays(monday, PERIODS[period.value] - 1)) }
  else if (!customError.value) range.value = { from: custom.from, to: custom.to }
})
const from = computed(() => range.value.from)
const to = computed(() => range.value.to)
const length = computed(() => daysBetween(from.value, to.value) + 1)
const chosenMode = ref<'day' | 'week' | null>(null)
const mode = computed<'day' | 'week'>(() => {
  if (length.value > MAX_DAY_COLUMNS) return 'week'
  return chosenMode.value ?? (length.value <= 14 ? 'day' : 'week')
})

const filters = reactive(noFilters())
watch([ws, projectId], ([nextWs], [previousWs]) => {
  Object.assign(filters, noFilters())
  if (!fixed.value && previousWs && nextWs !== previousWs) emit('update:project', null)
})

const query = useWorkload(ws, from, to, projectId)
const data = computed(() => query.data.value)
const missing = computed(() => (query.error.value as { code?: string } | null)?.code === 'PGRST202')
const view = computed(() =>
  data.value
    ? buildWorkload(data.value, {
        from: from.value,
        to: to.value,
        today,
        mode: mode.value,
        project: !!projectId.value,
        filters,
      })
    : null,
)
const filtering = computed(() => !!(filters.category || filters.priority || filters.milestone))

const summary = computed(() => {
  if (!view.value) return []
  const { members, unassigned } = view.value
  const capacity = members.reduce((s, m) => s + m.capacity, 0)
  const planned = members.reduce((s, m) => s + m.planned, 0)
  const unestimated = new Set(unassigned.tasks.filter((t) => t.estimate_hours === null).map((t) => t.id))
  for (const m of members) for (const i of m.items) if (i.remaining === null) unestimated.add(i.task.id)
  return [
    { label: 'Available', value: hoursText(capacity) },
    { label: 'Planned', value: hoursText(planned) },
    {
      label: capacity - planned < -0.005 ? 'Over, all together' : 'Free',
      value: hoursText(Math.abs(capacity - planned)),
    },
    { label: 'People over capacity', value: String(members.filter((m) => m.status === 'over').length) },
    { label: 'Open tasks without estimate', value: String(unestimated.size) },
  ]
})

const expanded = ref(new Set<string>())
function toggle(id: string) {
  const next = new Set(expanded.value)
  if (!next.delete(id)) next.add(id)
  expanded.value = next
}
const showUnassigned = ref(false)
const settings = ref<{ person: string | null } | null>(null)
const adjustable = computed(() => !!data.value && (data.value.can_configure || data.value.can_allocate))

// On a project page the task opens beside the plan; elsewhere it opens on its project's board.
const link = (project: string, task: string) =>
  fixed.value ? { query: { ...route.query, task } } : { path: `/p/${project}/board`, query: { task } }
const keyOf = (project: string, number: number) =>
  taskKey(data.value?.projects.find((p) => p.id === project)?.key ?? '', number)
</script>

<template>
  <div class="h-full min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
    <div class="mx-auto flex max-w-5xl flex-col gap-3 pb-8">
      <div class="flex flex-wrap items-center gap-2" role="group" aria-label="Workload filters">
        <UiSelect v-model="period" class="w-36" aria-label="Period">
          <option value="week">This week</option>
          <option value="fortnight">Next 2 weeks</option>
          <option value="month">Next 4 weeks</option>
          <option value="quarter">Next 12 weeks</option>
          <option value="custom">Custom dates</option>
        </UiSelect>
        <template v-if="period === 'custom'">
          <UiInput v-model="custom.from" type="date" class="w-36" aria-label="From" />
          <UiInput v-model="custom.to" type="date" class="w-36" aria-label="To" />
        </template>
        <UiSelect
          :model-value="mode"
          class="w-28"
          aria-label="Columns"
          :disabled="length > MAX_DAY_COLUMNS"
          @update:model-value="chosenMode = $event as 'day' | 'week'"
        >
          <option value="day">By day</option>
          <option value="week">By week</option>
        </UiSelect>
        <UiSelect
          v-if="!fixed"
          :model-value="project ?? ''"
          class="w-44"
          aria-label="Project"
          @update:model-value="emit('update:project', String($event) || null)"
        >
          <option value="">All projects</option>
          <option v-for="p in data?.projects" :key="p.id" :value="p.id">{{ p.name }}</option>
        </UiSelect>
        <UiSelect
          :model-value="filters.member ?? ''"
          class="w-40"
          aria-label="Person"
          @update:model-value="filters.member = String($event) || null"
        >
          <option value="">Everyone</option>
          <option v-for="m in data?.members" :key="m.user_id" :value="m.user_id">{{ m.full_name }}</option>
        </UiSelect>
        <UiSelect
          :model-value="filters.category ?? ''"
          class="w-36"
          aria-label="Task status"
          @update:model-value="filters.category = (String($event) || null) as ColumnCategory | null"
        >
          <option value="">Any status</option>
          <option value="backlog">{{ CATEGORY_LABELS.backlog }}</option>
          <option value="unstarted">{{ CATEGORY_LABELS.unstarted }}</option>
          <option value="started">{{ CATEGORY_LABELS.started }}</option>
        </UiSelect>
        <UiSelect
          :model-value="filters.priority ?? ''"
          class="w-32"
          aria-label="Priority"
          @update:model-value="filters.priority = (String($event) || null) as Priority | null"
        >
          <option value="">Any priority</option>
          <option v-for="p in PRIORITIES" :key="p.value" :value="p.value">{{ p.label }}</option>
        </UiSelect>
        <UiSelect
          v-if="data?.milestones.length"
          :model-value="filters.milestone ?? ''"
          class="w-40"
          aria-label="Milestone"
          @update:model-value="filters.milestone = String($event) || null"
        >
          <option value="">Any milestone</option>
          <option value="none">No milestone</option>
          <option v-for="m in data.milestones" :key="m.id" :value="m.id">{{ m.name }}</option>
        </UiSelect>
        <UiButton v-if="adjustable" size="sm" class="ml-auto" @click="settings = { person: null }"
          ><SlidersHorizontal />Capacity settings</UiButton
        >
      </div>
      <p v-if="customError" class="text-xs text-destructive" role="alert">{{ customError }}</p>

      <EmptyState
        v-if="missing"
        :icon="Gauge"
        title="Workload is not available yet"
        description="This database needs the capacity update before workload can be planned."
      />
      <ErrorState v-else-if="query.error.value && !data" :error="query.error.value" @retry="query.refetch()" />
      <div v-else-if="!data || !view" class="flex flex-col gap-2" role="status" aria-label="Loading workload">
        <UiSkeleton class="h-16" /><UiSkeleton class="h-32" /><UiSkeleton class="h-32" />
      </div>
      <template v-else>
        <dl class="grid grid-cols-2 gap-2 sm:grid-cols-5" aria-label="Summary">
          <div v-for="s in summary" :key="s.label" class="rounded-xl bg-surface px-3 py-2 shadow-card">
            <dt class="text-[0.6875rem] text-muted">{{ s.label }}</dt>
            <dd class="text-base font-semibold tabular-nums">{{ s.value }}</dd>
          </div>
        </dl>
        <details class="rounded-xl bg-surface px-3 py-2 text-xs text-muted shadow-card">
          <summary class="cursor-pointer font-medium text-foreground">How these hours are worked out</summary>
          <ul class="mt-2 list-disc space-y-0.5 pl-4">
            <li>Capacity and remaining work are counted from today. Past days in the period are not planned.</li>
            <li>Remaining effort is a task's estimate less the time already logged on it.</li>
            <li>A task with several assignees is split equally between them.</li>
            <li>
              Each share is spread over the person's available days up to the due date. Overdue work is counted as due
              now.
            </li>
            <li>Work without a due date or an estimate cannot be placed, and is counted separately.</li>
            <li v-if="project">
              A project share limits capacity here. Work in other projects is not counted on this view.
            </li>
          </ul>
        </details>
        <p v-if="!data.can_configure" class="text-xs text-subtle">Only work in projects you can see is counted.</p>
        <p v-if="filtering" class="text-xs text-warning" role="status">
          Filters hide some work, so each person is compared on the tasks shown only.
        </p>
        <p v-if="!view.columns.length" class="rounded-xl bg-surface p-3 text-xs text-muted shadow-card">
          This period is over. Planning looks forward from today; completed tasks and logged time are still shown under
          Details.
        </p>
        <MemberLoadCard
          v-for="m in view.members"
          :key="m.member.user_id"
          :load="m"
          :projects="data.projects"
          :project="!!project"
          :mode="mode"
          :open="expanded.has(m.member.user_id)"
          :adjustable="adjustable"
          :link="link"
          @toggle="toggle(m.member.user_id)"
          @adjust="settings = { person: m.member.user_id }"
        />
        <section
          v-if="view.unassigned.tasks.length"
          class="rounded-xl bg-surface p-3 shadow-card sm:p-4"
          aria-labelledby="unassigned-heading"
        >
          <header class="flex flex-wrap items-center gap-2">
            <h3 id="unassigned-heading" class="font-semibold">Unassigned work</h3>
            <p class="text-xs text-muted tabular-nums">
              {{ view.unassigned.tasks.length }} open · {{ hoursText(view.unassigned.remaining) }} remaining ·
              {{ view.unassigned.unestimated }} without estimate · {{ view.unassigned.overdue }} overdue
            </p>
            <UiButton
              variant="ghost"
              size="sm"
              class="ml-auto"
              :aria-expanded="showUnassigned"
              @click="showUnassigned = !showUnassigned"
              >{{ showUnassigned ? 'Hide tasks' : 'Show tasks' }}</UiButton
            >
          </header>
          <ul v-if="showUnassigned" class="mt-2 flex flex-col divide-y">
            <li
              v-for="t in view.unassigned.tasks.slice(0, SHOWN)"
              :key="t.id"
              class="flex flex-wrap gap-x-2 py-1.5 text-xs"
            >
              <NuxtLink :to="link(t.project_id, t.id)" class="min-w-0 flex-1 basis-48 wrap-anywhere hover:underline"
                ><span class="text-subtle tabular-nums">{{ keyOf(t.project_id, t.number) }}</span>
                {{ t.title }}</NuxtLink
              >
              <span class="font-medium tabular-nums">{{
                remainingHours(t) === null ? 'No estimate' : hoursText(remainingHours(t)!)
              }}</span>
            </li>
          </ul>
          <p v-if="showUnassigned && view.unassigned.tasks.length > SHOWN" class="mt-1 text-xs text-subtle">
            Showing {{ SHOWN }} of {{ view.unassigned.tasks.length }}.
          </p>
        </section>
      </template>
    </div>
    <LazyCapacityDialog
      v-if="settings && data && ws"
      :data="data"
      :workspace-id="ws"
      :project-id="project"
      :person="settings.person"
      @close="settings = null"
    />
  </div>
</template>
