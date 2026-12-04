<script setup lang="ts">
import { ArrowUpDown, Group, ListFilter, Search, X } from '@lucide/vue'
import { PRIORITIES, TASK_TYPES } from '#shared/constants'
import { fieldFilter, filterChoices } from '#shared/utils/fields'
import { t } from '#shared/utils/i18n'
import { countFilters, emptyFilters, type GroupKey, type SortKey } from '#shared/utils/tasks'
import { useProjectContext } from '~/features/projects/context'
import type { MenuItem } from '~/utils/menu'

const { projectId, board, fields } = useProjectContext()
const ui = useUiStore()
const route = useRoute()
const view = computed(() => ui.view(projectId.value))
const filters = computed(() => view.value.filters)
const active = computed(() => countFilters(filters.value))
const tab = computed(() => String(route.path.split('/')[3] ?? ''))

const toggle = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((x) => x !== value) : [...list, value])
const entry = <T extends string>(
  field: 'assignees' | 'priorities' | 'types' | 'labels',
  value: T,
  label: string,
  color?: string,
): MenuItem => {
  const list = filters.value[field] as string[]
  return {
    label,
    color,
    checked: list.includes(value),
    onSelect: () => {
      ;(filters.value[field] as string[]) = toggle(list, value)
    },
  }
}

const fieldMenu = computed<MenuItem[]>(() =>
  fields.value.fields.map((field) => ({
    label: field.name,
    children: filterChoices(field).map((choice) => {
      const value = fieldFilter(field.id, choice.id)
      return {
        label: choice.name,
        color: choice.color,
        checked: filters.value.fields.includes(value),
        onSelect: () => {
          filters.value.fields = toggle(filters.value.fields, value)
        },
      }
    }),
  })),
)

const filterMenu = computed<MenuItem[]>(() => [
  {
    label: t('Assignee'),
    children: [
      entry('assignees', 'unassigned', t('Unassigned')),
      ...board.value.members.map((m) => entry('assignees', m.user_id, m.full_name)),
    ],
  },
  { label: t('Priority'), children: PRIORITIES.map((p) => entry('priorities', p.value, t(p.label))) },
  { label: t('Type'), children: TASK_TYPES.map((type) => entry('types', type.value, t(type.label))) },
  {
    label: t('Label'),
    disabled: !board.value.labels.length,
    children: board.value.labels.map((l) => entry('labels', l.id, l.name, l.color)),
  },
  ...(board.value.project.sprints_enabled
    ? [
        {
          label: t('Sprint'),
          children: [{ id: 'backlog', name: t('No sprint') }, ...board.value.sprints].map((s) => ({
            label: s.name,
            checked: filters.value.sprint === s.id,
            onSelect: () => {
              filters.value.sprint = filters.value.sprint === s.id ? null : s.id
            },
          })),
        },
      ]
    : []),
  ...(board.value.milestones?.length
    ? [
        {
          label: t('Milestone'),
          children: [
            { id: 'none', name: t('No milestone') },
            ...board.value.milestones.filter((m) => !m.archived_at || m.id === filters.value.milestone),
          ].map((m) => ({
            label: m.name,
            checked: filters.value.milestone === m.id,
            onSelect: () => {
              filters.value.milestone = filters.value.milestone === m.id ? null : m.id
            },
          })),
        },
      ]
    : []),
  ...(fieldMenu.value.length ? [{ label: t('Custom fields'), children: fieldMenu.value }] : []),
  {
    label: t('Hide completed'),
    checked: filters.value.hideCompleted,
    onSelect: () => {
      filters.value.hideCompleted = !filters.value.hideCompleted
    },
  },
  { separator: true },
  {
    label: t('Clear filters'),
    icon: X,
    disabled: !active.value,
    onSelect: () => {
      view.value.filters = emptyFilters()
    },
  },
])
const hasMilestones = computed(() => !!board.value.milestones?.length)
const sorts = computed<[SortKey, string][]>(() => [
  ['manual', t('Manual order')],
  ['priority', t('Priority')],
  ['due', t('Due date')],
  ['created', t('Newest first')],
  ['title', t('Title')],
  ...(hasMilestones.value ? ([['milestone', t('Milestone')]] as [SortKey, string][]) : []),
  ...fields.value.fields.map((f): [SortKey, string] => [`field:${f.id}`, f.name]),
])
const groups = computed<[GroupKey, string][]>(() => [
  ['none', t('No grouping')],
  ['status', t('Status')],
  ['priority', t('Priority')],
  ['assignee', t('Assignee')],
  ['type', t('Type')],
  ['due', t('Due date')],
  ...(hasMilestones.value ? ([['milestone', t('Milestone')]] as [GroupKey, string][]) : []),
])
const sortMenu = computed<MenuItem[]>(() =>
  sorts.value.map(([value, label]) => ({
    label,
    checked: view.value.sort === value,
    onSelect: () => {
      view.value.sort = value
    },
  })),
)
const groupMenu = computed<MenuItem[]>(() =>
  groups.value.map(([value, label]) => ({
    label,
    checked: view.value.group === value,
    onSelect: () => {
      view.value.group = value
    },
  })),
)

const tabs = computed(
  () =>
    [
      ['overview', t('Overview')],
      ['board', t('Board')],
      ['list', t('List')],
      ['table', t('Table')],
      ['calendar', t('Calendar')],
      ['timeline', t('Timeline')],
      ...(board.value.milestones ? [['milestones', t('Milestones')]] : []),
      ...(board.value.project.sprints_enabled ? [['backlog', t('Backlog')]] : []),
      ['workload', t('Workload')],
      ['analytics', t('Analytics')],
    ] as [string, string][],
)
const filterable = computed(() => ['board', 'list', 'table', 'calendar', 'timeline', 'backlog'].includes(tab.value))
</script>

<template>
  <div class="flex flex-wrap items-center gap-2 px-3 pb-2 sm:px-4">
    <nav class="flex max-w-full overflow-x-auto rounded-lg bg-active p-0.5" :aria-label="t('Project views')">
      <NuxtLink
        v-for="[path, label] in tabs"
        :key="path"
        :to="{ path: `/p/${projectId}/${path}`, query: route.query }"
        class="shrink-0 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap text-muted hover:text-foreground aria-[current=page]:bg-elevated aria-[current=page]:text-foreground aria-[current=page]:shadow-card"
        :aria-current="tab === path ? 'page' : undefined"
        >{{ label }}</NuxtLink
      >
    </nav>
    <div v-if="filterable" class="ml-auto flex max-w-full items-center gap-1">
      <label class="relative">
        <span class="sr-only">{{ t('Filter tasks by title or key') }}</span>
        <Search
          class="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-subtle"
          aria-hidden="true"
        />
        <UiInput
          v-model="filters.text"
          type="search"
          class="h-7 w-36 pl-7 text-xs lg:w-48"
          :placeholder="t('Filter tasks')"
        />
      </label>
      <ActionMenu :items="filterMenu" align="end" keep-open
        ><UiButton variant="ghost" size="sm" :class="active ? 'text-primary' : ''"
          ><ListFilter />{{ t('Filter') }}<span v-if="active" class="tabular-nums">{{ active }}</span></UiButton
        ></ActionMenu
      >
      <ActionMenu :items="sortMenu" align="end"
        ><UiButton variant="ghost" size="sm" :class="view.sort !== 'manual' ? 'text-primary' : ''"
          ><ArrowUpDown />{{ t('Sort') }}</UiButton
        ></ActionMenu
      >
      <SavedViews />
      <ActionMenu v-if="tab === 'list' || tab === 'timeline'" :items="groupMenu" align="end"
        ><UiButton variant="ghost" size="sm" :class="view.group !== 'none' ? 'text-primary' : ''"
          ><Group /><span class="max-sm:sr-only">{{ t('Group') }}</span></UiButton
        ></ActionMenu
      >
    </div>
  </div>
</template>
