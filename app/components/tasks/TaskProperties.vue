<script setup lang="ts">
import { Plus } from '@lucide/vue'
import { COLORS, PRIORITIES, TASK_TYPES, type Priority, type TaskType } from '#shared/constants'
import type { Database } from '#shared/types/database.types'
import type { Frequency, TaskDetail } from '#shared/types/models'
import { t } from '#shared/utils/i18n'
import { taskKey } from '#shared/utils/tasks'
import { useProjectContext } from '~/features/projects/context'
import { useBoardCache } from '~/features/tasks/board'
import type { MenuItem } from '~/utils/menu'

const props = defineProps<{ task: TaskDetail }>()
const { projectId, board, tasks } = useProjectContext()
const db = useDb()
const panel = useTaskPanel()
const { invalidate } = useBoardCache()
const locked = computed(() => !board.value.can_edit)
const patch = (value: Database['public']['Tables']['tasks']['Update']) =>
  tasks.update.mutate({ id: props.task.id, patch: value })
const value = (event: Event) => (event.target as HTMLInputElement).value
const num = (event: Event) => (value(event) === '' ? null : Number(value(event)))

const assigneeMenu = computed<MenuItem[]>(() =>
  board.value.members.map((m) => {
    const on = props.task.assignee_ids.includes(m.user_id)
    return {
      label: m.full_name,
      checked: on,
      onSelect: () => tasks.assign.mutate({ taskId: props.task.id, id: m.user_id, on: !on }),
    }
  }),
)
const newLabel = ref<string | null>(null)
const labelMenu = computed<MenuItem[]>(() => [
  ...board.value.labels.map((l) => {
    const on = props.task.label_ids.includes(l.id)
    return {
      label: l.name,
      color: l.color,
      checked: on,
      onSelect: () => tasks.label.mutate({ taskId: props.task.id, id: l.id, on: !on }),
    }
  }),
  ...(board.value.labels.length ? [{ separator: true }] : []),
  {
    label: t('New label…'),
    icon: Plus,
    onSelect: () => {
      newLabel.value = ''
    },
  },
])
async function createLabel() {
  const name = newLabel.value?.trim()
  newLabel.value = null
  if (!name) return
  const { data, error } = await db
    .from('labels')
    .insert({ project_id: projectId.value, name, color: COLORS[board.value.labels.length % COLORS.length]! })
    .select('id')
    .single()
  if (error) return void (await import('vue-sonner')).toast.error(toMessage(error))
  tasks.label.mutate({ taskId: props.task.id, id: data.id, on: true })
  await invalidate(projectId.value, props.task.id)
}
const labels = computed(() => board.value.labels.filter((l) => props.task.label_ids.includes(l.id)))
const parents = computed(() =>
  board.value.tasks.filter((t) => t.id !== props.task.id && t.parent_task_id !== props.task.id),
)
const reporter = computed(() => board.value.members.find((m) => m.user_id === props.task.reporter_id))
const row = 'grid grid-cols-[6.5rem_1fr] items-center gap-2 min-h-8'
</script>

<template>
  <dl class="flex flex-col gap-0.5 text-[0.8125rem]">
    <div :class="row">
      <dt class="text-muted">{{ t('Status') }}</dt>
      <dd>
        <UiSelect
          :model-value="task.column_id"
          :disabled="locked"
          :aria-label="t('Status')"
          class="w-full max-w-56"
          @update:model-value="tasks.move.mutate({ id: task.id, columnId: String($event), beforeId: null })"
          ><option v-for="c in board.columns" :key="c.id" :value="c.id">{{ c.name }}</option></UiSelect
        >
      </dd>
    </div>
    <div :class="row">
      <dt class="text-muted">{{ t('Priority') }}</dt>
      <dd class="flex items-center gap-2">
        <PriorityIcon :priority="task.priority" /><UiSelect
          :model-value="task.priority"
          :disabled="locked"
          :aria-label="t('Priority')"
          class="w-48"
          @update:model-value="patch({ priority: $event as Priority })"
          ><option v-for="p in PRIORITIES" :key="p.value" :value="p.value">{{ t(p.label) }}</option></UiSelect
        >
      </dd>
    </div>
    <div :class="row">
      <dt class="text-muted">{{ t('Type') }}</dt>
      <dd class="flex items-center gap-2">
        <TypeIcon :type="task.type" /><UiSelect
          :model-value="task.type"
          :disabled="locked"
          :aria-label="t('Type')"
          class="w-48"
          @update:model-value="patch({ type: $event as TaskType })"
          ><option v-for="item in TASK_TYPES" :key="item.value" :value="item.value">{{ t(item.label) }}</option></UiSelect
        >
      </dd>
    </div>
    <div :class="row">
      <dt class="text-muted">{{ t('Assignees') }}</dt>
      <dd>
        <ActionMenu :items="assigneeMenu" keep-open :disabled="locked"
          ><button
            type="button"
            class="flex min-h-7 items-center gap-1.5 rounded-md px-1.5 hover:bg-hover"
            :disabled="locked"
            :aria-label="t('Edit assignees')"
          >
            <AvatarStack :ids="task.assignee_ids" :members="board.members" :max="5" /><span
              v-if="task.assignee_ids.length === 1"
              class="truncate"
              >{{ board.members.find((m) => m.user_id === task.assignee_ids[0])?.full_name }}</span
            ><span v-if="!task.assignee_ids.length" class="text-subtle">{{ t('Unassigned') }}</span>
          </button></ActionMenu
        >
      </dd>
    </div>
    <div :class="row">
      <dt class="text-muted">{{ t('Labels') }}</dt>
      <dd>
        <form v-if="newLabel !== null" @submit.prevent="createLabel">
          <UiInput
            v-model="newLabel"
            autofocus
            class="h-7 max-w-48"
            maxlength="32"
            :placeholder="t('Label name, then Enter')"
            :aria-label="t('New label name')"
            @blur="createLabel"
            @keydown.esc.stop.prevent="newLabel = null"
          />
        </form>
        <ActionMenu v-else :items="labelMenu" keep-open :disabled="locked"
          ><button
            type="button"
            class="flex min-h-7 flex-wrap items-center gap-2 rounded-md px-1.5 text-left hover:bg-hover"
            :disabled="locked"
            :aria-label="t('Edit labels')"
          >
            <span v-for="l in labels" :key="l.id" class="flex items-center gap-1"
              ><span class="size-2 rounded-full" :style="{ background: colorVar(l.color) }" />{{ l.name }}</span
            ><span v-if="!labels.length" class="text-subtle">{{ t('None') }}</span>
          </button></ActionMenu
        >
      </dd>
    </div>
    <div :class="row">
      <dt class="text-muted">{{ t('Start date') }}</dt>
      <dd>
        <UiInput
          :model-value="task.start_date ?? ''"
          type="date"
          class="max-w-48"
          :disabled="locked"
          :aria-label="t('Start date')"
          @change="patch({ start_date: value($event) || null })"
        />
      </dd>
    </div>
    <div :class="row">
      <dt class="text-muted">{{ t('Due date') }}</dt>
      <dd class="flex items-center gap-2">
        <UiInput
          :model-value="task.due_date ?? ''"
          type="date"
          class="max-w-48"
          :disabled="locked"
          :aria-label="t('Due date')"
          @change="patch({ due_date: value($event) || null })"
        /><DueChip v-if="task.due_date && !task.completed_at" :due="task.due_date" class="text-xs" />
      </dd>
    </div>
    <div v-if="task.recurrence !== undefined" :class="row">
      <dt class="text-muted">{{ t('Repeats') }}</dt>
      <dd class="flex flex-wrap items-center gap-2">
        <template v-if="task.recurrence?.spent">
          <span class="capitalize">{{ task.recurrence.frequency }}</span>
          <UiButton
            v-if="task.recurrence.next_task_id"
            variant="link"
            size="sm"
            class="px-0"
            @click="panel.open(task.recurrence.next_task_id)"
            >{{ t('Open next occurrence') }}</UiButton
          >
          <span v-else class="text-xs text-subtle">{{ t('Series ended') }}</span>
        </template>
        <UiSelect
          v-else
          :model-value="task.recurrence?.frequency ?? ''"
          :disabled="locked"
          :aria-label="t('Repeats')"
          class="w-48"
          @update:model-value="
            tasks.repeat.mutate({
              taskId: task.id,
              frequency: (String($event) || null) as Frequency | null,
              exists: !!task.recurrence,
            })
          "
        >
          <option value="">{{ t('Does not repeat') }}</option>
          <option value="daily">{{ t('Daily') }}</option>
          <option value="weekly">{{ t('Weekly') }}</option>
          <option value="monthly">{{ t('Monthly') }}</option>
        </UiSelect>
        <span v-if="task.recurrence && !task.recurrence.spent" class="text-xs text-subtle"
          >{{ t('Next one is created when this is completed') }}</span
        >
      </dd>
    </div>
    <div :class="row">
      <dt class="text-muted">{{ t('Estimate (h)') }}</dt>
      <dd>
        <UiInput
          :model-value="task.estimate_hours ?? ''"
          type="number"
          min="0"
          step="0.5"
          class="max-w-24"
          :disabled="locked"
          :aria-label="t('Estimated hours')"
          @change="patch({ estimate_hours: num($event) })"
        />
      </dd>
    </div>
    <template v-if="board.project.sprints_enabled">
      <div :class="row">
        <dt class="text-muted">{{ t('Story points') }}</dt>
        <dd>
          <UiInput
            :model-value="task.story_points ?? ''"
            type="number"
            min="0"
            max="100"
            class="max-w-24"
            :disabled="locked"
            :aria-label="t('Story points')"
            @change="patch({ story_points: num($event) })"
          />
        </dd>
      </div>
      <div :class="row">
        <dt class="text-muted">{{ t('Sprint') }}</dt>
        <dd>
          <UiSelect
            :model-value="task.sprint_id ?? ''"
            :disabled="locked"
            :aria-label="t('Sprint')"
            class="w-full max-w-56"
            @update:model-value="patch({ sprint_id: String($event) || null })"
            ><option value="">{{ t('Backlog') }}</option>
            <option
              v-for="s in board.sprints.filter((x) => x.status !== 'completed' || x.id === task.sprint_id)"
              :key="s.id"
              :value="s.id"
            >
              {{ s.name }}
            </option></UiSelect
          >
        </dd>
      </div>
    </template>
    <div v-if="board.milestones?.length" :class="row">
      <dt class="text-muted">{{ t('Milestone') }}</dt>
      <dd>
        <UiSelect
          :model-value="task.milestone_id ?? ''"
          :disabled="locked"
          :aria-label="t('Milestone')"
          class="w-full max-w-56"
          @update:model-value="patch({ milestone_id: String($event) || null })"
          ><option value="">{{ t('None') }}</option>
          <option
            v-for="m in board.milestones.filter((x) => !x.archived_at || x.id === task.milestone_id)"
            :key="m.id"
            :value="m.id"
          >
            {{ m.name }}{{ m.archived_at ? ` (${t('archived')})` : '' }}
          </option></UiSelect
        >
      </dd>
    </div>
    <div :class="row">
      <dt class="text-muted">{{ t('Parent') }}</dt>
      <dd>
        <UiSelect
          :model-value="task.parent_task_id ?? ''"
          :disabled="locked"
          :aria-label="t('Parent task')"
          class="w-full max-w-72"
          @update:model-value="patch({ parent_task_id: String($event) || null })"
          ><option value="">{{ t('None') }}</option>
          <option v-for="item in parents" :key="item.id" :value="item.id">
            {{ taskKey(board.project.key, item.number) }} {{ item.title }}
          </option></UiSelect
        >
      </dd>
    </div>
    <div :class="row">
      <dt class="text-muted">{{ t('Reporter') }}</dt>
      <dd class="flex items-center gap-1.5 px-1.5">
        <template v-if="reporter"
          ><UserAvatar :name="reporter.full_name" :path="reporter.avatar_path" :size="20" />{{
            reporter.full_name
          }}</template
        ><span v-else class="text-subtle">{{ t('Unknown') }}</span>
      </dd>
    </div>
    <div v-if="task.followers" :class="row">
      <dt class="text-muted">{{ t('Followers') }}</dt>
      <dd class="px-1.5"><TaskFollowers :task="task" /></dd>
    </div>
  </dl>
</template>
