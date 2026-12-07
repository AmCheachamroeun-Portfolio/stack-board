<script setup lang="ts">
import { ChevronDown, ListTodo } from '@lucide/vue'
import { t } from '#shared/utils/i18n'
import { countFilters, groupTasks } from '#shared/utils/tasks'
import { useProjectContext } from '~/features/projects/context'

const PAGE = 100
const { projectId, board, visible } = useProjectContext()
const ui = useUiStore()
const view = computed(() => ui.view(projectId.value))
const groups = computed(() =>
  groupTasks(visible.value, view.value.group, board.value).filter(
    (g) => g.tasks.length || view.value.group === 'status',
  ),
)
const closed = ref<string[]>([])
const limits = ref<Record<string, number>>({})
const toggle = (id: string) => {
  closed.value = closed.value.includes(id) ? closed.value.filter((x) => x !== id) : [...closed.value, id]
}
const filtered = computed(() => !!view.value.filters.text || countFilters(view.value.filters) > 0)
</script>

<template>
  <div class="h-full overflow-y-auto pb-10">
    <EmptyState
      v-if="!visible.length"
      :icon="ListTodo"
      :title="filtered ? t('No tasks match these filters') : t('No tasks yet')"
      :description="
        filtered ? t('Clear the filters to see everything.') : t('Create the first task to get this project moving.')
      "
    >
      <UiButton v-if="!filtered && board.can_edit" variant="primary" @click="ui.composer = {}">{{
        t('New task')
      }}</UiButton>
    </EmptyState>
    <section v-for="group in visible.length ? groups : []" :key="group.id" :aria-label="group.label">
      <h2 v-if="view.group !== 'none'" class="sticky top-0 z-(--z-sticky) border-b bg-background">
        <button
          type="button"
          class="flex h-8 w-full items-center gap-1.5 px-3 text-xs font-semibold sm:px-4"
          :aria-expanded="!closed.includes(group.id)"
          @click="toggle(group.id)"
        >
          <ChevronDown
            class="size-3.5 text-subtle transition-transform"
            :class="closed.includes(group.id) && '-rotate-90'"
          />{{ group.label }}<span class="font-normal text-subtle tabular-nums">{{ group.tasks.length }}</span>
        </button>
      </h2>
      <template v-if="!closed.includes(group.id)">
        <ul class="bg-surface">
          <TaskRow v-for="task in group.tasks.slice(0, limits[group.id] ?? PAGE)" :key="task.id" :task="task" />
        </ul>
        <UiButton
          v-if="group.tasks.length > (limits[group.id] ?? PAGE)"
          variant="ghost"
          size="sm"
          class="m-2"
          @click="limits[group.id] = (limits[group.id] ?? PAGE) + PAGE"
          >{{ t('Show more ({count} left)', { count: group.tasks.length - (limits[group.id] ?? PAGE) }) }}</UiButton
        >
        <div v-if="board.can_edit && view.group === 'status'" class="max-w-md px-3 py-1 sm:px-4">
          <QuickAdd :column-id="group.id" />
        </div>
      </template>
    </section>
    <div v-if="board.can_edit && view.group !== 'status' && visible.length" class="max-w-md px-3 py-1.5 sm:px-4">
      <QuickAdd />
    </div>
  </div>
</template>
