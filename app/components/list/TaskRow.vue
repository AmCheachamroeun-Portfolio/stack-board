<script setup lang="ts">
import { t } from '#shared/utils/i18n'
import { Circle, CircleCheck, Ellipsis, UserPlus } from '@lucide/vue'
import { PRIORITIES, type Priority } from '#shared/constants'
import type { TaskCard } from '#shared/types/models'
import { taskKey } from '#shared/utils/tasks'
import { useProjectContext } from '~/features/projects/context'
import { useTaskActions } from '~/features/tasks/actions'
import type { MenuItem } from '~/utils/menu'

const props = defineProps<{ task: TaskCard }>()
const { board, tasks, online } = useProjectContext()
const actions = useTaskActions()
const panel = useTaskPanel()
const key = computed(() => taskKey(board.value.project.key, props.task.number))
const menu = computed(() => actions.menu(props.task, { reorder: true }))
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
const value = (event: Event) => (event.target as HTMLInputElement).value
const quiet = 'h-7 border-transparent bg-transparent text-xs hover:border-border-strong'
</script>

<template>
  <ContextActions :items="menu">
    <li
      class="flex min-h-(--row-height) items-center gap-2 border-b px-3 hover:bg-hover sm:px-4"
      :class="panel.taskId.value === task.id && 'bg-primary-soft'"
    >
      <button
        type="button"
        class="shrink-0 text-subtle hover:text-primary disabled:pointer-events-none"
        :disabled="!board.can_edit"
        :aria-label="task.completed_at ? t('Reopen {name}', { name: key }) : t('Complete {name}', { name: key })"
        :aria-pressed="!!task.completed_at"
        @click="actions.toggleComplete(task)"
      >
        <component
          :is="task.completed_at ? CircleCheck : Circle"
          class="size-4"
          :class="task.completed_at && 'text-success'"
        />
      </button>
      <TypeIcon :type="task.type" />
      <span class="w-18 shrink-0 text-xs text-subtle tabular-nums max-sm:hidden">{{ key }}</span>
      <InlineTitle :task="task" />
      <FieldChips :task-id="task.id" inline class="max-w-72 shrink-0 max-xl:hidden" />
      <UiSelect
        :model-value="task.column_id"
        :select-class="quiet"
        class="w-32 shrink-0 max-lg:hidden"
        :disabled="!board.can_edit"
        :aria-label="t('Status of {name}', { name: key })"
        @update:model-value="tasks.move.mutate({ id: task.id, columnId: String($event), beforeId: null })"
        ><option v-for="c in board.columns" :key="c.id" :value="c.id">{{ c.name }}</option></UiSelect
      >
      <div class="flex shrink-0 items-center gap-1">
        <PriorityIcon :priority="task.priority" />
        <UiSelect
          :model-value="task.priority"
          :select-class="quiet"
          class="w-28 max-xl:hidden"
          :disabled="!board.can_edit"
          :aria-label="t('Priority of {name}', { name: key })"
          @update:model-value="tasks.update.mutate({ id: task.id, patch: { priority: $event as Priority } })"
          ><option v-for="p in PRIORITIES" :key="p.value" :value="p.value">{{ t(p.label) }}</option></UiSelect
        >
      </div>
      <div class="w-16 shrink-0 max-sm:hidden">
        <ActionMenu :items="assigneeMenu" keep-open :disabled="!board.can_edit">
          <button
            type="button"
            class="flex h-7 w-full items-center justify-end rounded-md px-1 hover:bg-active"
            :disabled="!board.can_edit"
            :aria-label="t('Assignees of {name}', { name: key })"
          >
            <AvatarStack
              v-if="task.assignee_ids.length"
              :ids="task.assignee_ids"
              :members="board.members"
              :online="online"
            />
            <UserPlus v-else class="size-3.5 text-subtle" />
          </button>
        </ActionMenu>
      </div>
      <UiInput
        :model-value="task.due_date ?? ''"
        type="date"
        :class="quiet"
        class="w-32 shrink-0 max-md:hidden"
        :disabled="!board.can_edit"
        :aria-label="t('Due date of {name}', { name: key })"
        @change="tasks.update.mutate({ id: task.id, patch: { due_date: value($event) || null } })"
      />
      <DueChip v-if="task.due_date" :due="task.due_date" :completed-at="task.completed_at" class="text-xs md:hidden" />
      <ActionMenu :items="menu" align="end"
        ><UiButton variant="ghost" size="icon-sm" :aria-label="t('Actions for {name}', { name: key })"
          ><Ellipsis /></UiButton
      ></ActionMenu>
    </li>
  </ContextActions>
</template>
