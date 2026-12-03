<script setup lang="ts">
import { Plus } from '@lucide/vue'
import { taskTitleSchema } from '#shared/schemas'
import { useProjectContext } from '~/features/projects/context'

const props = defineProps<{
  columnId?: string
  sprintId?: string
  parentId?: string
  dueDate?: string
  label?: string
}>()
const { tasks } = useProjectContext()
const open = ref(false)
const title = ref('')
const input = ref<{ focus: () => void }>()

async function start() {
  open.value = true
  await nextTick()
  input.value?.focus()
}
function submit() {
  const parsed = taskTitleSchema.safeParse(title.value)
  if (!parsed.success) return
  const pending = title.value
  title.value = ''
  tasks.create.mutate(
    {
      title: parsed.data,
      columnId: props.columnId,
      sprintId: props.sprintId,
      parentId: props.parentId,
      dueDate: props.dueDate,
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
function blur() {
  if (!title.value.trim()) open.value = false
}
</script>

<template>
  <form v-if="open" class="flex flex-col gap-1" @submit.prevent="submit">
    <UiInput
      ref="input"
      v-model="title"
      :aria-label="label ?? 'New task title'"
      placeholder="Task title, then Enter"
      maxlength="200"
      @blur="blur"
      @keydown.esc.stop.prevent="cancel"
    />
    <span v-if="tasks.create.isPending.value" class="px-1 text-[0.6875rem] text-subtle" role="status">Adding…</span>
  </form>
  <UiButton v-else variant="ghost" size="sm" class="w-full justify-start" @click="start"
    ><Plus />{{ label ?? 'Add task' }}</UiButton
  >
</template>
