<script setup lang="ts">
import { ArrowUpDown, Group, ListFilter, Search, X } from '@lucide/vue'
import { PRIORITIES, TASK_TYPES } from '#shared/constants'
import { countFilters, emptyFilters, type GroupKey, type SortKey } from '#shared/utils/tasks'
import { useProjectContext } from '~/features/projects/context'
import type { MenuItem } from '~/utils/menu'

const { projectId, board } = useProjectContext()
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

const filterMenu = computed<MenuItem[]>(() => [
  {
    label: 'Assignee',
    children: [
      entry('assignees', 'unassigned', 'Unassigned'),
      ...board.value.members.map((m) => entry('assignees', m.user_id, m.full_name)),
    ],
  },
  { label: 'Priority', children: PRIORITIES.map((p) => entry('priorities', p.value, p.label)) },
  { label: 'Type', children: TASK_TYPES.map((t) => entry('types', t.value, t.label)) },
  {
    label: 'Label',
    disabled: !board.value.labels.length,
    children: board.value.labels.map((l) => entry('labels', l.id, l.name, l.color)),
  },
  ...(board.value.project.sprints_enabled
    ? [
        {
          label: 'Sprint',
          children: [{ id: 'backlog', name: 'No sprint' }, ...board.value.sprints].map((s) => ({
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
          label: 'Milestone',
          children: [
            { id: 'none', name: 'No milestone' },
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
  {
    label: 'Hide completed',
    checked: filters.value.hideCompleted,
    onSelect: () => {
      filters.value.hideCompleted = !filters.value.hideCompleted
    },
  },
  { separator: true },
  {
    label: 'Clear filters',
    icon: X,
    disabled: !active.value,
    onSelect: () => {
      view.value.filters = emptyFilters()
    },
  },
])
const hasMilestones = computed(() => !!board.value.milestones?.length)
const sorts = computed<[SortKey, string][]>(() => [
  ['manual', 'Manual order'],
  ['priority', 'Priority'],
  ['due', 'Due date'],
  ['created', 'Newest first'],
  ['title', 'Title'],
  ...(hasMilestones.value ? ([['milestone', 'Milestone']] as [SortKey, string][]) : []),
])
const groups = computed<[GroupKey, string][]>(() => [
  ['none', 'No grouping'],
  ['status', 'Status'],
  ['priority', 'Priority'],
  ['assignee', 'Assignee'],
  ['type', 'Type'],
  ['due', 'Due date'],
  ...(hasMilestones.value ? ([['milestone', 'Milestone']] as [GroupKey, string][]) : []),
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
      ['overview', 'Overview'],
      ['board', 'Board'],
      ['list', 'List'],
      ['table', 'Table'],
      ['calendar', 'Calendar'],
      ['timeline', 'Timeline'],
      ...(board.value.milestones ? [['milestones', 'Milestones']] : []),
      ...(board.value.project.sprints_enabled ? [['backlog', 'Backlog']] : []),
      ['workload', 'Workload'],
      ['analytics', 'Analytics'],
    ] as [string, string][],
)
const filterable = computed(() => ['board', 'list', 'table', 'calendar', 'timeline', 'backlog'].includes(tab.value))
</script>

<template>
  <div class="flex flex-wrap items-center gap-2 px-3 pb-2 sm:px-4">
    <nav class="flex max-w-full overflow-x-auto rounded-lg bg-active p-0.5" aria-label="Project views">
      <NuxtLink
        v-for="[path, label] in tabs"
        :key="path"
        :to="{ path: `/p/${projectId}/${path}`, query: route.query }"
        class="rounded-md px-2.5 py-1 text-xs font-medium text-muted hover:text-foreground aria-[current=page]:bg-elevated aria-[current=page]:text-foreground aria-[current=page]:shadow-card"
        :aria-current="tab === path ? 'page' : undefined"
        >{{ label }}</NuxtLink
      >
    </nav>
    <div v-if="filterable" class="ml-auto flex max-w-full items-center gap-1">
      <label class="relative">
        <span class="sr-only">Filter tasks by title or key</span>
        <Search
          class="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-subtle"
          aria-hidden="true"
        />
        <UiInput
          v-model="filters.text"
          type="search"
          class="h-7 w-36 pl-7 text-xs lg:w-48"
          placeholder="Filter tasks"
        />
      </label>
      <ActionMenu :items="filterMenu" align="end" keep-open
        ><UiButton variant="ghost" size="sm" :class="active ? 'text-primary' : ''"
          ><ListFilter />Filter<span v-if="active" class="tabular-nums">{{ active }}</span></UiButton
        ></ActionMenu
      >
      <ActionMenu :items="sortMenu" align="end"
        ><UiButton variant="ghost" size="sm" :class="view.sort !== 'manual' ? 'text-primary' : ''"
          ><ArrowUpDown />Sort</UiButton
        ></ActionMenu
      >
      <SavedViews />
      <ActionMenu v-if="tab === 'list' || tab === 'timeline'" :items="groupMenu" align="end"
        ><UiButton variant="ghost" size="sm" :class="view.group !== 'none' ? 'text-primary' : ''"
          ><Group /><span class="max-sm:sr-only">Group</span></UiButton
        ></ActionMenu
      >
    </div>
  </div>
</template>
