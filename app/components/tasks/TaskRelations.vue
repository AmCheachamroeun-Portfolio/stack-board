<script setup lang="ts">
import { X } from '@lucide/vue'
import type { TaskCard, TaskDetail } from '#shared/types/models'
import { t } from '#shared/utils/i18n'
import { taskKey } from '#shared/utils/tasks'
import { useProjectContext } from '~/features/projects/context'

const props = defineProps<{ task: TaskDetail; focus?: boolean }>()
const { board, tasks } = useProjectContext()
const panel = useTaskPanel()
const find = (id: string) => board.value.tasks.find((t) => t.id === id)
const name = (t: TaskCard) => `${taskKey(board.value.project.key, t.number)} ${t.title}`
const subtasks = computed(() => board.value.tasks.filter((t) => t.parent_task_id === props.task.id))
const blockers = computed(() =>
  props.task.dependencies
    .filter((d) => d.blocked_task_id === props.task.id)
    .map((d) => find(d.blocking_task_id))
    .filter((t): t is TaskCard => !!t),
)
const blocking = computed(() =>
  props.task.dependencies
    .filter((d) => d.blocking_task_id === props.task.id)
    .map((d) => find(d.blocked_task_id))
    .filter((t): t is TaskCard => !!t),
)
const candidates = computed(() =>
  board.value.tasks.filter(
    (t) =>
      t.id !== props.task.id &&
      !blockers.value.some((b) => b.id === t.id) &&
      !blocking.value.some((b) => b.id === t.id),
  ),
)
const pick = ref('')
watch(pick, (id) => {
  if (!id) return
  tasks.dependency.mutate({ blocking: id, blocked: props.task.id, on: true })
  pick.value = ''
})
const groups = computed(() => [
  { label: t('Blocked by'), items: blockers.value, incoming: true },
  { label: t('Blocking'), items: blocking.value, incoming: false },
])
</script>

<template>
  <section aria-labelledby="subtask-heading">
    <h3 id="subtask-heading" class="text-xs font-semibold">
      {{ task.type === 'epic' ? t('Tasks in this epic') : t('Subtasks') }}
    </h3>
    <ul class="mt-1">
      <li v-for="sub in subtasks" :key="sub.id">
        <button
          type="button"
          class="flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left hover:bg-hover"
          @click="panel.open(sub.id)"
        >
          <TypeIcon :type="sub.type" /><span class="text-xs text-subtle tabular-nums">{{
            taskKey(board.project.key, sub.number)
          }}</span>
          <span class="min-w-0 flex-1 truncate" :class="sub.completed_at && 'text-subtle line-through'">{{
            sub.title
          }}</span>
          <AvatarStack :ids="sub.assignee_ids" :members="board.members" :size="18" />
        </button>
      </li>
    </ul>
    <QuickAdd v-if="board.can_edit" :parent-id="task.id" :sprint-id="task.sprint_id ?? undefined" :label="t('Add subtask')" />
  </section>
  <section v-if="!focus" aria-labelledby="dependency-heading">
    <h3 id="dependency-heading" class="text-xs font-semibold">{{ t('Dependencies') }}</h3>
    <template v-for="group in groups" :key="group.label">
      <div v-if="group.items.length" class="mt-1">
        <p class="text-[0.6875rem] text-subtle">{{ group.label }}</p>
        <div v-for="item in group.items" :key="item.id" class="flex items-center gap-1">
          <button
            type="button"
            class="min-w-0 flex-1 truncate rounded-md px-1.5 py-1 text-left hover:bg-hover"
            :class="item.completed_at && 'text-subtle line-through'"
            @click="panel.open(item.id)"
          >
            {{ name(item) }}
          </button>
          <UiButton
            v-if="board.can_edit"
            variant="ghost"
            size="icon-sm"
            :aria-label="t('Remove dependency on {name}', { name: item.title })"
            @click="
              tasks.dependency.mutate({
                blocking: group.incoming ? item.id : task.id,
                blocked: group.incoming ? task.id : item.id,
                on: false,
              })
            "
            ><X
          /></UiButton>
        </div>
      </div>
    </template>
    <p v-if="!blockers.length && !blocking.length && !board.can_edit" class="text-xs text-subtle">{{ t('None.') }}</p>
    <UiSelect
      v-if="board.can_edit && candidates.length"
      v-model="pick"
      class="mt-1 w-full"
      :aria-label="t('Add a blocking task')"
      ><option value="">{{ t('Add “blocked by”…') }}</option>
      <option v-for="item in candidates" :key="item.id" :value="item.id">{{ name(item) }}</option></UiSelect
    >
  </section>
</template>
