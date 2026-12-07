<script setup lang="ts">
import { Plus } from '@lucide/vue'
import type { Priority, TaskType } from '#shared/constants'
import { taskTitleSchema } from '#shared/schemas'
import { t } from '#shared/utils/i18n'
import { assignableMilestones, defaultMilestone, milestoneOption } from '#shared/utils/milestones'
import { useProjectContext } from '~/features/projects/context'

const props = defineProps<{
  columnId?: string
  sprintId?: string
  parentId?: string
  dueDate?: string
  label?: string
  priority?: Priority
  type?: TaskType
  assignees?: string[]
  fixedMilestone?: string | null
}>()
const emit = defineEmits<{ added: [] }>()
const { projectId, board, tasks } = useProjectContext()
const ui = useUiStore()
const open = ref(false)
const title = ref('')
const milestone = ref('')
const input = ref<{ focus: () => void }>()
// Subtasks are added inside a task panel, where a second control would get in the way.
const milestones = computed(() => (props.parentId ? [] : assignableMilestones(board.value.milestones)))

async function start() {
  open.value = true
  milestone.value = props.parentId
    ? ''
    : defaultMilestone(board.value.milestones, ui.view(projectId.value).filters.milestone)
  await nextTick()
  input.value?.focus()
}
function submit() {
  const parsed = taskTitleSchema.safeParse(title.value)
  if (!parsed.success) return
  const pending = title.value
  title.value = ''
  emit('added')
  tasks.create.mutate(
    {
      title: parsed.data,
      columnId: props.columnId,
      sprintId: props.sprintId,
      parentId: props.parentId,
      dueDate: props.dueDate,
      priority: props.priority,
      type: props.type,
      assignees: props.assignees,
      milestoneId:
        props.fixedMilestone === undefined
          ? milestones.value.some((m) => m.id === milestone.value)
            ? milestone.value
            : undefined
          : props.fixedMilestone,
    },
    {
      onError: () => {
        title.value ||= pending
      },
    },
  )
}
function cancel() {
  title.value = ''
  open.value = false
}
/** Closes an empty form once focus leaves it, not when it only moves between its own controls. */
function left(event: FocusEvent) {
  const form = event.currentTarget as HTMLElement
  if (!form.contains(event.relatedTarget as Node | null) && !title.value.trim()) open.value = false
}
</script>

<template>
  <form
    v-if="open"
    class="flex flex-col gap-1"
    @submit.prevent="submit"
    @focusout="left"
    @keydown.esc.stop.prevent="cancel"
  >
    <UiInput
      ref="input"
      v-model="title"
      :aria-label="label ?? t('New task title')"
      :placeholder="t('Task title, then Enter')"
      maxlength="200"
    />
    <UiSelect
      v-if="milestones.length && fixedMilestone === undefined"
      v-model="milestone"
      :aria-label="t('Milestone for the new task')"
      select-class="h-7 text-xs"
      @change="input?.focus()"
      ><option value="">{{ t('No milestone') }}</option>
      <option v-for="m in milestones" :key="m.id" :value="m.id">{{ milestoneOption(m) }}</option></UiSelect
    >
    <span v-if="tasks.create.isPending.value" class="px-1 text-[0.6875rem] text-subtle" role="status">{{
      t('Adding…')
    }}</span>
  </form>
  <UiButton v-else variant="ghost" size="sm" class="w-full justify-start" @click="start"
    ><Plus />{{ label ?? t('Add task') }}</UiButton
  >
</template>
