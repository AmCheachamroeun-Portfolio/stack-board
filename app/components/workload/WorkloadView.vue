<script setup lang="ts">
import { Gauge, SlidersHorizontal, TriangleAlert } from '@lucide/vue'
import { addDays, endOfMonth, parseISO, startOfISOWeek, startOfMonth } from 'date-fns'
import { CATEGORY_LABELS, PRIORITIES, type ColumnCategory, type Priority } from '#shared/constants'
import { toDateKey } from '#shared/utils/dates'
import { formatNumber, t, msg, tp } from '#shared/utils/i18n'
import { taskKey } from '#shared/utils/tasks'
import {
  buildWorkload,
  byPressure,
  daysBetween,
  hoursText,
  isUnderAllocated,
  MAX_DAY_COLUMNS,
  MAX_PERIOD_DAYS,
  noFilters,
  remainingHours,
} from '#shared/utils/workload'
import { useWorkload } from '~/features/workload/queries'
import { useWorkloadRealtime } from '~/features/workload/realtime'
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

const today = useToday()
const PERIODS = { week: 7, fortnight: 14, month: 28, quarter: 84 } as const
const period = ref<keyof typeof PERIODS | 'custom'>('fortnight')
const monday = computed(() => startOfISOWeek(parseISO(today.value)))
const custom = reactive({ from: toDateKey(monday.value), to: toDateKey(addDays(monday.value, 13)) })
const customError = computed(() => {
  if (period.value !== 'custom') return ''
  if (!custom.from || !custom.to) return t('Choose both dates.')
  if (custom.to < custom.from) return t('The end is before the start.')
  if (daysBetween(custom.from, custom.to) >= MAX_PERIOD_DAYS) return t('Choose six months or less.')
  return ''
})
// While a custom period is incomplete, the last usable one stays on screen.
const range = ref({ ...custom })
watchEffect(() => {
  if (period.value !== 'custom')
    range.value = { from: toDateKey(monday.value), to: toDateKey(addDays(monday.value, PERIODS[period.value] - 1)) }
  else if (!customError.value) range.value = { from: custom.from, to: custom.to }
})
const tab = ref<'plan' | 'availability'>('plan')
const TABS = [
  ['plan', msg('Plan')],
  ['availability', msg('Availability')],
] as const
const month = ref(toDateKey(startOfMonth(new Date())))
// The availability table reads exactly its month; the plan reads the chosen period.
const from = computed(() => (tab.value === 'plan' ? range.value.from : toDateKey(startOfMonth(parseISO(month.value)))))
const to = computed(() => (tab.value === 'plan' ? range.value.to : toDateKey(endOfMonth(parseISO(month.value)))))
const length = computed(() => daysBetween(range.value.from, range.value.to) + 1)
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
        today: today.value,
        mode: mode.value,
        project: !!projectId.value,
        filters,
      })
    : null,
)
const filtering = computed(() => !!(filters.category || filters.priority || filters.milestone))
useWorkloadRealtime({ workspaceId: ws, data, followTasks: !props.workspaceId })
// A milestone that was archived, deleted or left behind with its project must not keep filtering unseen.
watch(data, (next) => {
  const chosen = filters.milestone
  if (next && chosen && chosen !== 'none' && !next.milestones.some((m) => m.id === chosen)) filters.milestone = null
})
const milestoneLabel = (m: { name: string; project_id?: string }) => {
  const key = !projectId.value && data.value?.projects.find((p) => p.id === m.project_id)?.key
  return key ? `${key} · ${m.name}` : m.name
}
// Small screens keep the period in view and fold the other filters away.
const moreFilters = ref(false)
const narrowed = computed(
  () =>
    [props.project && !fixed.value, filters.member, filters.category, filters.priority, filters.milestone].filter(
      Boolean,
    ).length,
)

const ordered = computed(() => byPressure(view.value?.members ?? []))
const overloaded = computed(() => ordered.value.filter((m) => m.status === 'over'))
// Only said of a period that can still be planned, and of the whole of someone's work.
const spare = computed(() =>
  view.value?.columns.length && !filtering.value ? ordered.value.filter(isUnderAllocated) : [],
)
const nothingToPlan = computed(
  () => !!view.value && !view.value.unassigned.tasks.length && view.value.members.every((m) => !m.open),
)

const summary = computed(() => {
  if (!view.value) return []
  const { members, unestimated } = view.value
  const capacity = members.reduce((s, m) => s + m.capacity, 0)
  const planned = members.reduce((s, m) => s + m.planned, 0)
  return [
    { label: t('Available'), value: hoursText(capacity) },
    { label: t('Planned'), value: hoursText(planned) },
    {
      label: capacity - planned < -0.005 ? t('Over, all together') : t('Free'),
      value: hoursText(Math.abs(capacity - planned)),
    },
    { label: t('People over capacity'), value: formatNumber(overloaded.value.length) },
    { label: t('Open tasks without estimate'), value: formatNumber(unestimated.length) },
  ]
})

const expanded = ref(new Set<string>())
function toggle(id: string) {
  const next = new Set(expanded.value)
  if (!next.delete(id)) next.add(id)
  expanded.value = next
}
const showUnassigned = ref(false)
const showUnestimated = ref(false)
const names = (ids: string[]) =>
  ids.map((id) => data.value?.members.find((m) => m.user_id === id)?.full_name ?? t('Someone else')).join(', ') ||
  t('Unassigned')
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
      <div
        class="flex max-w-full gap-1 self-start overflow-x-auto rounded-lg bg-active p-0.5 whitespace-nowrap"
        role="group"
        :aria-label="t('Workload view')"
      >
        <button
          v-for="[value, label] in TABS"
          :key="value"
          type="button"
          class="rounded-md px-2.5 py-1 text-xs font-medium text-muted aria-pressed:bg-elevated aria-pressed:text-foreground aria-pressed:shadow-card"
          :aria-pressed="tab === value"
          @click="tab = value"
        >
          {{ t(label) }}
        </button>
      </div>
      <div class="flex flex-wrap items-center gap-2" role="group" :aria-label="t('Workload filters')">
        <template v-if="tab === 'plan'">
          <UiSelect v-model="period" class="w-36" :aria-label="t('Period')">
            <option value="week">{{ t('This week') }}</option>
            <option value="fortnight">{{ t('Next 2 weeks') }}</option>
            <option value="month">{{ t('Next 4 weeks') }}</option>
            <option value="quarter">{{ t('Next 12 weeks') }}</option>
            <option value="custom">{{ t('Custom dates') }}</option>
          </UiSelect>
          <template v-if="period === 'custom'">
            <UiInput v-model="custom.from" type="date" class="w-36" :aria-label="t('From')" />
            <UiInput v-model="custom.to" type="date" class="w-36" :aria-label="t('To')" />
          </template>
        </template>
        <UiButton
          variant="ghost"
          size="sm"
          class="sm:hidden"
          :aria-expanded="moreFilters"
          @click="moreFilters = !moreFilters"
          ><SlidersHorizontal />{{ t('Filters') }}<template v-if="narrowed"> ({{ narrowed }})</template></UiButton
        >
        <div :class="moreFilters ? 'contents' : 'contents max-sm:hidden'">
          <UiSelect
            v-if="tab === 'plan'"
            :model-value="mode"
            class="w-28"
            :aria-label="t('Columns')"
            :disabled="length > MAX_DAY_COLUMNS"
            @update:model-value="chosenMode = $event as 'day' | 'week'"
          >
            <option value="day">{{ t('By day') }}</option>
            <option value="week">{{ t('By week') }}</option>
          </UiSelect>
          <UiSelect
            v-if="!fixed"
            :model-value="project ?? ''"
            class="w-44"
            :aria-label="t('Project')"
            @update:model-value="emit('update:project', String($event) || null)"
          >
            <option value="">{{ t('All projects') }}</option>
            <option v-for="p in data?.projects" :key="p.id" :value="p.id">{{ p.name }}</option>
          </UiSelect>
          <UiSelect
            :model-value="filters.member ?? ''"
            class="w-40"
            :aria-label="t('Person')"
            @update:model-value="filters.member = String($event) || null"
          >
            <option value="">{{ t('Everyone') }}</option>
            <option v-for="m in data?.members" :key="m.user_id" :value="m.user_id">{{ m.full_name }}</option>
          </UiSelect>
          <template v-if="tab === 'plan'">
            <UiSelect
              :model-value="filters.category ?? ''"
              class="w-36"
              :aria-label="t('Task status')"
              @update:model-value="filters.category = (String($event) || null) as ColumnCategory | null"
            >
              <option value="">{{ t('Any status') }}</option>
              <option value="backlog">{{ t(CATEGORY_LABELS.backlog) }}</option>
              <option value="unstarted">{{ t(CATEGORY_LABELS.unstarted) }}</option>
              <option value="started">{{ t(CATEGORY_LABELS.started) }}</option>
            </UiSelect>
            <UiSelect
              :model-value="filters.priority ?? ''"
              class="w-32"
              :aria-label="t('Priority')"
              @update:model-value="filters.priority = (String($event) || null) as Priority | null"
            >
              <option value="">{{ t('Any priority') }}</option>
              <option v-for="p in PRIORITIES" :key="p.value" :value="p.value">{{ t(p.label) }}</option>
            </UiSelect>
            <UiSelect
              v-if="data?.milestones.length"
              :model-value="filters.milestone ?? ''"
              class="w-40"
              :aria-label="t('Milestone')"
              @update:model-value="filters.milestone = String($event) || null"
            >
              <option value="">{{ t('Any milestone') }}</option>
              <option value="none">{{ t('No milestone') }}</option>
              <option v-for="m in data.milestones" :key="m.id" :value="m.id">{{ milestoneLabel(m) }}</option>
            </UiSelect>
          </template>
        </div>
        <UiButton v-if="adjustable" size="sm" class="ml-auto" @click="settings = { person: null }"
          ><SlidersHorizontal />{{ t('Capacity settings') }}</UiButton
        >
      </div>
      <p v-if="tab === 'plan' && customError" class="text-xs text-destructive" role="alert">{{ customError }}</p>

      <EmptyState
        v-if="missing"
        :icon="Gauge"
        :title="t('Workload is not available yet')"
        :description="t('This database needs the capacity update before workload can be planned.')"
      />
      <ErrorState v-else-if="query.error.value && !data" :error="query.error.value" @retry="query.refetch()" />
      <div v-else-if="!data || !view" class="flex flex-col gap-2" role="status" :aria-label="t('Loading workload')">
        <UiSkeleton class="h-16" /><UiSkeleton class="h-32" /><UiSkeleton class="h-32" />
      </div>
      <AvailabilityView
        v-else-if="tab === 'availability' && ws"
        v-model:month="month"
        :data="data"
        :workspace-id="ws"
        :person="filters.member"
      />
      <template v-else>
        <p
          v-if="overloaded.length"
          class="flex items-start gap-2 rounded-xl border border-destructive bg-surface px-3 py-2 text-xs"
          role="status"
        >
          <TriangleAlert class="mt-0.5 size-3.5 shrink-0 text-destructive" aria-hidden="true" />
          <span
            ><span class="font-semibold text-destructive">{{
              tp(overloaded.length, '{count} person is over capacity:', '{count} people are over capacity:')
            }}</span>
            {{
              t('{names}. They are listed first.', { names: overloaded.map((m) => m.member.full_name).join(', ') })
            }}</span
          >
        </p>
        <p v-if="spare.length" class="rounded-xl bg-surface px-3 py-2 text-xs text-muted shadow-card">
          <span class="font-semibold text-foreground">{{ t('Room for more work:') }}</span>
          {{ spare.map((m) => m.member.full_name).join(', ') }}
        </p>
        <dl class="grid grid-cols-2 gap-2 sm:grid-cols-5" :aria-label="t('Summary')">
          <div v-for="s in summary" :key="s.label" class="rounded-xl bg-surface px-3 py-2 shadow-card">
            <dt class="text-[0.6875rem] text-muted">{{ s.label }}</dt>
            <dd class="text-base font-semibold tabular-nums">{{ s.value }}</dd>
          </div>
        </dl>
        <details class="rounded-xl bg-surface px-3 py-2 text-xs text-muted shadow-card">
          <summary class="cursor-pointer font-medium text-foreground">
            {{ t('How these hours are worked out') }}
          </summary>
          <ul class="mt-2 list-disc space-y-0.5 pl-4">
            <li>
              {{ t('Capacity and remaining work are counted from today. Past days in the period are not planned.') }}
            </li>
            <li>{{ t("Remaining effort is a task's estimate less the time already logged on it.") }}</li>
            <li>{{ t('A task with several assignees is split equally between them.') }}</li>
            <li>
              {{
                t(
                  "Each share is spread over the person's available days up to the due date. Overdue work is counted as due now.",
                )
              }}
            </li>
            <li>{{ t('Work without a due date or an estimate cannot be placed, and is counted separately.') }}</li>
            <li v-if="project">
              {{ t('A project share limits capacity here. Work in other projects is not counted on this view.') }}
            </li>
          </ul>
        </details>
        <p v-if="view.effort.tasks" class="text-xs text-muted tabular-nums" :aria-label="t('Logged against estimates')">
          <TransText
            :source="msg('On open tasks with an estimate: {logged} logged of {estimated} estimated across {tasks}')"
          >
            <template #logged>
              <span class="font-medium text-foreground">{{ hoursText(view.effort.logged) }}</span>
            </template>
            <template #estimated>
              <span class="font-medium text-foreground">{{ hoursText(view.effort.estimated) }}</span>
            </template>
            <template #tasks>{{ tp(view.effort.tasks, '{count} task', '{count} tasks') }}</template> </TransText
          ><template v-if="view.effort.past">, {{ t('{count} already past it', { count: view.effort.past }) }}</template
          >.
        </p>
        <p v-if="!data.can_configure" class="text-xs text-subtle">
          {{ t('Only work in projects you can see is counted.') }}
        </p>
        <p v-if="filtering" class="text-xs text-warning" role="status">
          {{ t('Filters hide some work, so each person is compared on the tasks shown only.') }}
        </p>
        <p v-if="!view.columns.length" class="rounded-xl bg-surface p-3 text-xs text-muted shadow-card">
          {{
            t(
              'This period is over. Planning looks forward from today; completed tasks and logged time are still shown under Details.',
            )
          }}
        </p>
        <EmptyState
          v-if="nothingToPlan"
          :icon="Gauge"
          :title="t('No open work to plan')"
          :description="
            filtering || filters.member
              ? t('Nothing matches the filters chosen.')
              : t('Assign tasks and give them estimates and due dates to see who has room.')
          "
        />
        <MemberLoadCard
          v-for="m in ordered"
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
          v-if="view.unestimated.length"
          class="rounded-xl bg-surface p-3 shadow-card sm:p-4"
          aria-labelledby="unestimated-heading"
        >
          <header class="flex flex-wrap items-center gap-2">
            <h3 id="unestimated-heading" class="font-semibold">{{ t('Without an estimate') }}</h3>
            <p class="text-xs text-muted tabular-nums">
              {{ t('{count} open · not counted in any hours above', { count: view.unestimated.length }) }}
            </p>
            <UiButton
              variant="ghost"
              size="sm"
              class="ml-auto"
              :aria-expanded="showUnestimated"
              @click="showUnestimated = !showUnestimated"
              >{{ showUnestimated ? t('Hide list') : t('Show list') }}</UiButton
            >
          </header>
          <ul v-if="showUnestimated" class="mt-2 flex flex-col divide-y">
            <li
              v-for="item in view.unestimated.slice(0, SHOWN)"
              :key="item.id"
              class="flex flex-wrap gap-x-2 py-1.5 text-xs"
            >
              <NuxtLink
                :to="link(item.project_id, item.id)"
                class="min-w-0 flex-1 basis-48 wrap-anywhere hover:underline"
                ><span class="text-subtle tabular-nums">{{ keyOf(item.project_id, item.number) }}</span>
                {{ item.title }}</NuxtLink
              >
              <span v-if="item.tracked_seconds" class="text-subtle tabular-nums">{{
                t('{hours} logged', { hours: hoursText(item.tracked_seconds / 3600) })
              }}</span>
              <span class="text-subtle">{{ names(item.assignee_ids) }}</span>
            </li>
          </ul>
          <p v-if="showUnestimated && view.unestimated.length > SHOWN" class="mt-1 text-xs text-subtle">
            {{ t('Showing {shown} of {total}.', { shown: SHOWN, total: view.unestimated.length }) }}
          </p>
        </section>
        <section
          v-if="view.unassigned.tasks.length"
          class="rounded-xl bg-surface p-3 shadow-card sm:p-4"
          aria-labelledby="unassigned-heading"
        >
          <header class="flex flex-wrap items-center gap-2">
            <h3 id="unassigned-heading" class="font-semibold">{{ t('Unassigned work') }}</h3>
            <p class="text-xs text-muted tabular-nums">
              {{
                t('{open} open · {hours} remaining · {unestimated} without estimate · {overdue} overdue', {
                  open: view.unassigned.tasks.length,
                  hours: hoursText(view.unassigned.remaining),
                  unestimated: view.unassigned.unestimated,
                  overdue: view.unassigned.overdue,
                })
              }}
            </p>
            <UiButton
              variant="ghost"
              size="sm"
              class="ml-auto"
              :aria-expanded="showUnassigned"
              @click="showUnassigned = !showUnassigned"
              >{{ showUnassigned ? t('Hide tasks') : t('Show tasks') }}</UiButton
            >
          </header>
          <ul v-if="showUnassigned" class="mt-2 flex flex-col divide-y">
            <li
              v-for="item in view.unassigned.tasks.slice(0, SHOWN)"
              :key="item.id"
              class="flex flex-wrap gap-x-2 py-1.5 text-xs"
            >
              <NuxtLink
                :to="link(item.project_id, item.id)"
                class="min-w-0 flex-1 basis-48 wrap-anywhere hover:underline"
                ><span class="text-subtle tabular-nums">{{ keyOf(item.project_id, item.number) }}</span>
                {{ item.title }}</NuxtLink
              >
              <span class="font-medium tabular-nums">{{
                remainingHours(item) === null ? t('No estimate') : hoursText(remainingHours(item)!)
              }}</span>
            </li>
          </ul>
          <p v-if="showUnassigned && view.unassigned.tasks.length > SHOWN" class="mt-1 text-xs text-subtle">
            {{ t('Showing {shown} of {total}.', { shown: SHOWN, total: view.unassigned.tasks.length }) }}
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
