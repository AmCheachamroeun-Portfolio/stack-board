<script setup lang="ts">
import { ChevronDown } from '@lucide/vue'
import { useLocalStorage } from '@vueuse/core'
import { PRIORITIES, TASK_TYPES, type Priority, type TaskType } from '#shared/constants'
import type { TaskCard } from '#shared/types/models'
import { t } from '#shared/utils/i18n'
import { useProjectContext } from '~/features/projects/context'

type Group = 'none' | 'assignee' | 'priority' | 'epic' | 'milestone' | 'type'
type Lane = {
  key: string
  label: string
  tasks: TaskCard[]
  visible: TaskCard[]
  defaults?: {
    priority?: Priority
    type?: TaskType
    assignees?: string[]
    fixedMilestone?: string | null
    parentId?: string
  }
}

const { projectId, board, visible } = useProjectContext()
const preferences = useLocalStorage<Record<string, Group>>('sb-board-swimlanes', {})
const choices = computed<[Group, string][]>(() => [
  ['none', t('No grouping')],
  ['assignee', t('Assignee')],
  ['priority', t('Priority')],
  ['epic', t('Epic')],
  ['milestone', t('Milestone')],
  ['type', t('Task type')],
])
const group = computed<Group>({
  get: () => {
    const saved = preferences.value[projectId.value]
    return choices.value.some(([key]) => saved === key) ? saved! : 'none'
  },
  set: (value) => {
    preferences.value[projectId.value] = value
  },
})

const collapsed = ref<string[]>([])
const toggle = (key: string) => {
  collapsed.value = collapsed.value.includes(key)
    ? collapsed.value.filter((value) => value !== key)
    : [...collapsed.value, key]
}

const pageSize = 10
const visibleLanes = ref(pageSize)
watch(group, () => {
  visibleLanes.value = pageSize
})

const lanes = computed(() => {
  if (group.value === 'none') return []
  const members = new Map(board.value.members.map((member) => [member.user_id, member.full_name]))
  const epics = new Map(board.value.tasks.filter((task) => task.type === 'epic').map((task) => [task.id, task.title]))
  const milestones = new Map((board.value.milestones ?? []).map((milestone) => [milestone.id, milestone]))
  const priorities = new Map(PRIORITIES.map((item) => [item.value, item.label]))
  const types = new Map(TASK_TYPES.map((item) => [item.value, item.label]))
  const groups = new Map<string, Lane>()
  const byTask = new Map<string, Lane>()

  function groupFor(task: TaskCard): Pick<Lane, 'key' | 'label' | 'defaults'> {
    switch (group.value) {
      case 'assignee': {
        // Use a stable UUID order so a task with several assignees appears exactly once.
        const id = task.assignee_ids.filter((person) => members.has(person)).sort()[0]
        return id
          ? { key: id, label: members.get(id)!, defaults: { assignees: [id] } }
          : { key: 'none', label: t('Unassigned'), defaults: { assignees: [] } }
      }
      case 'priority':
        return {
          key: task.priority,
          label: t(priorities.get(task.priority) ?? task.priority),
          defaults: { priority: task.priority },
        }
      case 'type':
        return { key: task.type, label: t(types.get(task.type) ?? task.type), defaults: { type: task.type } }
      case 'epic': {
        const id = task.type === 'epic' ? task.id : task.parent_task_id
        if (id && epics.has(id)) return { key: id, label: epics.get(id)!, defaults: { parentId: id } }
        return { key: 'none', label: t('No epic'), defaults: {} }
      }
      case 'milestone': {
        const milestone = task.milestone_id ? milestones.get(task.milestone_id) : undefined
        if (!milestone) return { key: 'none', label: t('No milestone'), defaults: { fixedMilestone: null } }
        return {
          key: milestone.id,
          label: milestone.name,
          defaults: milestone.completed_at || milestone.archived_at ? undefined : { fixedMilestone: milestone.id },
        }
      }
      default:
        return { key: 'none', label: t('Tasks') }
    }
  }

  for (const task of board.value.tasks) {
    const spec = groupFor(task)
    const key = `${group.value}:${spec.key}`
    let lane = groups.get(key)
    if (!lane) {
      lane = { ...spec, key, tasks: [], visible: [] }
      groups.set(key, lane)
    }
    lane.tasks.push(task)
    byTask.set(task.id, lane)
  }
  for (const task of visible.value) byTask.get(task.id)?.visible.push(task)
  return [...groups.values()].sort((a, b) => a.label.localeCompare(b.label) || a.key.localeCompare(b.key))
})
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <div class="flex justify-end px-3 pt-2 sm:px-4">
      <UiSelect v-model="group" class="w-40" select-class="h-7 text-xs" :aria-label="t('Group board by')">
        <option v-for="[key, label] in choices" :key="key" :value="key">{{ label }}</option>
      </UiSelect>
    </div>
    <div v-if="group === 'none' || !lanes.length" class="min-h-0 flex-1">
      <KanbanBoard />
    </div>
    <div v-else class="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 pb-3 sm:px-4">
      <p v-if="group === 'assignee'" class="text-[0.6875rem] text-subtle">
        {{ t('Tasks with several assignees appear in one assignee lane.') }}
      </p>
      <section v-for="lane in lanes.slice(0, visibleLanes)" :key="lane.key" class="rounded-xl border">
        <h2>
          <button
            type="button"
            class="flex w-full items-center gap-2 rounded px-3 py-2 text-left text-xs font-semibold hover:bg-hover"
            :aria-expanded="!collapsed.includes(lane.key)"
            @click="toggle(lane.key)"
          >
            <ChevronDown
              class="size-4 shrink-0"
              :class="collapsed.includes(lane.key) && '-rotate-90'"
              aria-hidden="true"
            />
            <span class="min-w-0 truncate">{{ lane.label }}</span>
            <span class="text-subtle tabular-nums"
              >{{ lane.visible.length
              }}<template v-if="lane.visible.length !== lane.tasks.length">/{{ lane.tasks.length }}</template></span
            >
          </button>
        </h2>
        <div v-if="!collapsed.includes(lane.key)" class="h-[clamp(15rem,42dvh,26rem)]">
          <KanbanBoard :swimlane="lane" />
        </div>
      </section>
      <UiButton v-if="visibleLanes < lanes.length" size="sm" class="mt-2" @click="visibleLanes += pageSize">
        {{ t('Show {count} more', { count: Math.min(pageSize, lanes.length - visibleLanes) }) }}
      </UiButton>
    </div>
  </div>
</template>
