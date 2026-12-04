<script setup lang="ts">
import { X } from '@lucide/vue'
import type { TaskDetail } from '#shared/types/models'
import { t } from '#shared/utils/i18n'
import { percent } from '#shared/utils/tasks'
import { useProjectContext } from '~/features/projects/context'

const props = defineProps<{ task: TaskDetail }>()
const { board, tasks } = useProjectContext()
const draft = ref('')
const done = computed(() => props.task.checklist.filter((i) => i.is_done).length)
function add() {
  const content = draft.value.trim()
  if (!content) return
  draft.value = ''
  tasks.checklist.mutate({ taskId: props.task.id, add: content })
}
</script>

<template>
  <section aria-labelledby="checklist-heading">
    <div class="flex items-center gap-2">
      <h3 id="checklist-heading" class="text-xs font-semibold">{{ t('Checklist') }}</h3>
      <template v-if="task.checklist.length"
        ><span class="text-xs text-subtle tabular-nums">{{ done }}/{{ task.checklist.length }}</span
        ><ProgressBar class="w-24" :value="percent(done, task.checklist.length)" :label="t('Checklist progress')"
      /></template>
    </div>
    <ul class="mt-1">
      <li v-for="item in task.checklist" :key="item.id" class="group flex items-start gap-2 py-1">
        <UiCheckbox
          class="mt-0.5"
          :model-value="item.is_done"
          :label="item.content"
          :disabled="!board.can_edit"
          @update:model-value="tasks.checklist.mutate({ taskId: task.id, id: item.id, done: $event === true })"
        />
        <span class="flex-1 break-words" :class="item.is_done && 'text-subtle line-through'">{{ item.content }}</span>
        <UiButton
          v-if="board.can_edit"
          variant="ghost"
          size="icon-sm"
          class="size-5 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 max-md:opacity-100"
          :aria-label="t('Remove {name}', { name: item.content })"
          @click="tasks.checklist.mutate({ taskId: task.id, id: item.id, remove: true })"
          ><X
        /></UiButton>
      </li>
    </ul>
    <form v-if="board.can_edit" class="mt-1" @submit.prevent="add">
      <UiInput v-model="draft" class="h-7" maxlength="300" :placeholder="t('Add an item')" :aria-label="t('New checklist item')" />
    </form>
  </section>
</template>
