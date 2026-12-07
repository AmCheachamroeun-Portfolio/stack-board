<script setup lang="ts">
import { CalendarRange, ChevronLeft, ChevronRight, ListFilter } from '@lucide/vue'
import { useLocalStorage } from '@vueuse/core'
import { CATEGORY_LABELS, PRIORITIES } from '#shared/constants'
import type { RoadmapQuery } from '#shared/types/roadmap'
import { msg, t, tp } from '#shared/utils/i18n'
import { fromDay, ROADMAP, roadmapWindow, shortDate, toDay, type Zoom } from '#shared/utils/timeline'
import { useRoadmap } from '~/features/roadmap/queries'
import { useWorkspace } from '~/features/workspaces/queries'
import type { MenuItem } from '~/utils/menu'

useHead({ title: () => t('Roadmap') })
const { id } = useWorkspace()
const todayKey = useToday()
const today = computed(() => toDay(todayKey.value))
const anchor = ref(today.value)
const stored = useLocalStorage<Zoom>('sb-roadmap-zoom', 'week')
const zoom = computed(() => (stored.value in ROADMAP ? stored.value : 'week'))
const range = computed(() => roadmapWindow(anchor.value, zoom.value))
const ZOOMS: [Zoom, string][] = [
  ['day', msg('Day')],
  ['week', msg('Week')],
  ['month', msg('Month')],
]

type Filters = Omit<RoadmapQuery, 'from' | 'to'>
const none = (): Filters => ({
  projects: [],
  assignee: '',
  priority: '',
  category: '',
  milestone: '',
  completed: true,
})
const filters = ref(none())
// Nothing chosen in one workspace means anything in another.
watch(id, () => (filters.value = none()))
const filtering = computed(() => {
  const f = filters.value
  return !!(f.projects.length || f.assignee || f.priority || f.category || f.milestone || !f.completed)
})

const query = computed<RoadmapQuery>(() => ({
  from: fromDay(range.value.from),
  to: fromDay(range.value.to),
  ...filters.value,
}))
const roadmap = useRoadmap(id, query)
const data = computed(() => roadmap.data.value)

function toggleProject(project: string) {
  const list = filters.value.projects
  const projects = list.includes(project) ? list.filter((p) => p !== project) : [...list, project]
  const milestone = data.value?.milestones.find((m) => m.id === filters.value.milestone)
  filters.value = {
    ...filters.value,
    projects,
    milestone: milestone && projects.length && !projects.includes(milestone.project_id) ? '' : filters.value.milestone,
  }
}
const projectMenu = computed<MenuItem[]>(() => [
  {
    label: t('All projects'),
    checked: !filters.value.projects.length,
    onSelect: () => (filters.value = { ...filters.value, projects: [] }),
  },
  { separator: true },
  ...(data.value?.projects ?? []).map((p) => ({
    label: p.name,
    color: p.color,
    checked: filters.value.projects.includes(p.id),
    onSelect: () => toggleProject(p.id),
  })),
])
const milestoneGroups = computed(() =>
  (data.value?.projects ?? [])
    .filter((p) => !filters.value.projects.length || filters.value.projects.includes(p.id))
    .map((p) => ({ project: p, milestones: data.value!.milestones.filter((m) => m.project_id === p.id) }))
    .filter((g) => g.milestones.length),
)

const chart = useTemplateRef('chart')
const step = (by: -1 | 1) => (anchor.value += by * ROADMAP[zoom.value].step)
function goToday() {
  // Already there: the chart only needs to scroll back.
  if (anchor.value === today.value) chart.value?.show()
  else anchor.value = today.value
}
function jump(value: string | number | null | undefined) {
  const text = String(value ?? '')
  if (/^(19|20)\d\d-\d\d-\d\d$/.test(text) && !Number.isNaN(toDay(text))) anchor.value = toDay(text)
}
const period = computed(() => `${shortDate(range.value.from)} – ${shortDate(range.value.to)}`)
const empty = computed(
  () => !!data.value && !data.value.tasks.length && !data.value.milestones.some((m) => m.target_date),
)
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <PageHeader>
      <h1 class="truncate font-semibold">{{ t('Roadmap') }}</h1>
      <span class="truncate text-xs text-subtle max-sm:hidden">{{ t('Every project you can see') }}</span>
    </PageHeader>
    <div class="flex min-h-0 flex-1 flex-col gap-2 p-3 sm:p-4">
      <EmptyState
        v-if="isMissingFeature(roadmap.error.value)"
        :icon="CalendarRange"
        :title="t('Not available yet')"
        :description="t('This needs a database update that has not been applied.')"
      />
      <template v-else>
        <div class="flex flex-wrap items-center gap-2 text-xs">
          <div
            class="flex max-w-full overflow-x-auto rounded-lg bg-active p-0.5 whitespace-nowrap"
            role="group"
            :aria-label="t('Zoom')"
          >
            <button
              v-for="[value, label] in ZOOMS"
              :key="value"
              type="button"
              class="rounded-md px-2.5 py-1 font-medium text-muted hover:text-foreground aria-pressed:bg-elevated aria-pressed:text-foreground aria-pressed:shadow-card"
              :aria-pressed="zoom === value"
              @click="stored = value"
            >
              {{ t(label) }}
            </button>
          </div>
          <div class="flex items-center gap-1">
            <UiButton variant="ghost" size="icon-sm" :aria-label="t('Earlier')" @click="step(-1)"
              ><ChevronLeft
            /></UiButton>
            <UiButton variant="ghost" size="sm" @click="goToday">{{ t('Today') }}</UiButton>
            <UiButton variant="ghost" size="icon-sm" :aria-label="t('Later')" @click="step(1)"
              ><ChevronRight
            /></UiButton>
          </div>
          <UiInput
            type="date"
            class="w-38"
            :model-value="fromDay(anchor)"
            :aria-label="t('Go to date')"
            @update:model-value="jump"
          />
          <span class="text-subtle tabular-nums max-lg:hidden">{{ period }}</span>
        </div>
        <div class="flex flex-wrap items-center gap-2 text-xs" role="group" :aria-label="t('Filters')">
          <ActionMenu :items="projectMenu" keep-open>
            <UiButton size="sm"
              ><ListFilter />{{
                filters.projects.length
                  ? tp(filters.projects.length, '{count} project', '{count} projects')
                  : t('All projects')
              }}</UiButton
            >
          </ActionMenu>
          <UiSelect v-model="filters.assignee" class="w-40" :aria-label="t('Assignee')">
            <option value="">{{ t('Anyone') }}</option>
            <option v-for="m in data?.members ?? []" :key="m.user_id" :value="m.user_id">{{ m.full_name }}</option>
          </UiSelect>
          <UiSelect v-model="filters.category" class="w-36" :aria-label="t('Status')">
            <option value="">{{ t('Any status') }}</option>
            <option v-for="(label, value) in CATEGORY_LABELS" :key="value" :value="value">{{ t(label) }}</option>
          </UiSelect>
          <UiSelect v-model="filters.priority" class="w-36" :aria-label="t('Priority')">
            <option value="">{{ t('Any priority') }}</option>
            <option v-for="p in PRIORITIES" :key="p.value" :value="p.value">{{ t(p.label) }}</option>
          </UiSelect>
          <UiSelect v-model="filters.milestone" class="w-44" :aria-label="t('Milestone')">
            <option value="">{{ t('Any milestone') }}</option>
            <optgroup v-for="group in milestoneGroups" :key="group.project.id" :label="group.project.name">
              <option v-for="m in group.milestones" :key="m.id" :value="m.id">{{ m.name }}</option>
            </optgroup>
          </UiSelect>
          <label class="flex items-center gap-1.5">
            <UiSwitch v-model="filters.completed" :label="t('Show completed tasks')" />
            <span aria-hidden="true">{{ t('Completed') }}</span>
          </label>
          <UiButton v-if="filtering" variant="ghost" size="sm" @click="filters = none()">{{ t('Clear') }}</UiButton>
        </div>

        <ErrorState v-if="roadmap.error.value && !data" :error="roadmap.error.value" @retry="roadmap.refetch()" />
        <div v-else-if="!data" class="flex flex-col gap-2" role="status" :aria-label="t('Loading')">
          <UiSkeleton class="h-12" /><UiSkeleton class="h-64" />
        </div>
        <EmptyState
          v-else-if="empty"
          :icon="CalendarRange"
          :title="filtering ? t('No tasks match these filters') : t('Nothing is scheduled in this period')"
          :description="
            filtering
              ? t('Clear the filters to see everything.')
              : t('Tasks appear here once they have a start date or a due date.')
          "
        />
        <template v-else>
          <p v-if="data.total > data.tasks.length" class="text-xs font-medium text-warning" role="status">
            {{
              t('Showing the first {shown} of {total} dated tasks. Narrow the filters to see the rest.', {
                shown: data.tasks.length,
                total: data.total,
              })
            }}
          </p>
          <RoadmapChart
            ref="chart"
            :class="roadmap.isPlaceholderData.value && 'opacity-60'"
            :data="data"
            :chosen="filters.projects"
            :zoom="zoom"
            :from="range.from"
            :to="range.to"
            :anchor="anchor"
            :today="today"
          />
        </template>
      </template>
    </div>
  </div>
</template>
