<script setup lang="ts">
import { Pencil } from '@lucide/vue'
import { taskTitleSchema } from '#shared/schemas'
import type { TaskCard } from '#shared/types/models'
import { t } from '#shared/utils/i18n'
import { useProjectContext } from '~/features/projects/context'

const props = defineProps<{ task: TaskCard }>()
const { board, tasks } = useProjectContext()
const panel = useTaskPanel()
const draft = ref<string | null>(null)
function save() {
  const value = draft.value
  draft.value = null
  if (value === null) return
  const parsed = taskTitleSchema.safeParse(value)
  if (parsed.success && parsed.data !== props.task.title)
    tasks.update.mutate({ id: props.task.id, patch: { title: parsed.data } })
}
function edit() {
  if (board.value.can_edit) draft.value = props.task.title
}
</script>

<template>
  <form v-if="draft !== null" class="min-w-0 flex-1" @submit.prevent="save">
    <UiInput
      v-model="draft"
      autofocus
      class="h-7"
      maxlength="200"
      :aria-label="t('Task title')"
      @blur="save"
      @keydown.esc.stop.prevent="draft = null"
    />
  </form>
  <span v-else class="group/title flex min-w-0 flex-1 items-center gap-1">
    <button
      type="button"
      class="min-w-0 truncate text-left font-medium hover:underline"
      :class="task.completed_at && 'text-muted'"
      @click="panel.open(task.id)"
      @keydown.f2.prevent="edit"
    >
      {{ task.title }}
    </button>
    <UiButton
      v-if="board.can_edit"
      variant="ghost"
      size="icon-sm"
      class="size-5 opacity-0 group-hover/title:opacity-100 focus-visible:opacity-100 max-md:hidden"
      :aria-label="t('Rename {name}', { name: task.title })"
      @click="edit"
      ><Pencil
    /></UiButton>
  </span>
</template>
