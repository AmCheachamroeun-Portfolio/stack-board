<script setup lang="ts">
import type { Milestone } from '#shared/types/models'
import { t } from '#shared/utils/i18n'
import { taskKey } from '#shared/utils/tasks'
import { useMilestoneActions } from '~/features/projects/milestones'
import { useProjectContext } from '~/features/projects/context'

const props = defineProps<{ milestone: Milestone }>()
const emit = defineEmits<{ close: [] }>()
const { projectId, board } = useProjectContext()
const actions = useMilestoneActions(projectId)
const SHOWN = 100

// Only what the person ticks or unticks is written, so tasks someone else moves meanwhile are left alone.
const picked = ref(new Map<string, boolean>())
const checked = (id: string, current: string | null | undefined) =>
  picked.value.get(id) ?? current === props.milestone.id
function toggle(id: string, on: boolean) {
  picked.value = new Map(picked.value).set(id, on)
}
const changes = computed(() => {
  const add: string[] = []
  const remove: string[] = []
  for (const task of board.value.tasks) {
    const on = picked.value.get(task.id)
    if (on === undefined || on === (task.milestone_id === props.milestone.id)) continue
    ;(on ? add : remove).push(task.id)
  }
  return { add, remove, total: add.length + remove.length }
})

const text = ref('')
const matches = computed(() => {
  const wanted = text.value.trim().toLowerCase()
  return board.value.tasks
    .filter(
      (t) =>
        !wanted ||
        t.title.toLowerCase().includes(wanted) ||
        taskKey(board.value.project.key, t.number).toLowerCase().includes(wanted),
    )
    .sort((a, b) => Number(!!a.completed_at) - Number(!!b.completed_at) || b.number - a.number)
})
const names = computed(() => new Map((board.value.milestones ?? []).map((m) => [m.id, m.name])))
const elsewhere = (id: string | null | undefined) => (id && id !== props.milestone.id ? names.value.get(id) : '')

async function save() {
  try {
    await actions.assign.mutateAsync({ milestoneId: props.milestone.id, ...changes.value })
    emit('close')
  } catch {
    // The toast explains; the selection stays.
  }
}
</script>

<template>
  <UiDialog
    :open="true"
    wide
    :title="t('Tasks in {name}', { name: milestone.name })"
    :description="t('A task can be under one milestone at a time.')"
    @update:open="emit('close')"
  >
    <div class="flex flex-col gap-2">
      <UiInput
        v-model="text"
        type="search"
        :placeholder="t('Find a task by title or key')"
        :aria-label="t('Find a task')"
      />
      <ul class="max-h-[45vh] overflow-y-auto">
        <li v-for="task in matches.slice(0, SHOWN)" :key="task.id" class="border-b last:border-b-0">
          <label class="flex min-h-9 cursor-pointer items-center gap-2 px-1 text-xs">
            <UiCheckbox
              :model-value="checked(task.id, task.milestone_id)"
              :label="task.title"
              @update:model-value="toggle(task.id, $event === true)"
            />
            <span class="w-16 shrink-0 text-subtle tabular-nums">{{ taskKey(board.project.key, task.number) }}</span>
            <span class="min-w-0 flex-1 truncate" :class="task.completed_at && 'text-muted line-through'">{{
              task.title
            }}</span>
            <span v-if="elsewhere(task.milestone_id)" class="max-w-32 shrink-0 truncate text-subtle">{{
              t('in {milestone}', { milestone: elsewhere(task.milestone_id) ?? '' })
            }}</span>
          </label>
        </li>
      </ul>
      <p v-if="!matches.length" class="text-xs text-subtle">{{ t('No task matches.') }}</p>
      <p v-else-if="matches.length > SHOWN" class="text-xs text-subtle">
        {{ t('Showing {shown} of {total}. Search to find the others.', { shown: SHOWN, total: matches.length }) }}
      </p>
    </div>
    <template #footer>
      <span class="mr-auto self-center text-xs text-subtle" role="status">{{
        t('{add} to add, {remove} to remove', { add: changes.add.length, remove: changes.remove.length })
      }}</span>
      <UiButton variant="ghost" @click="emit('close')">{{ t('Cancel') }}</UiButton>
      <UiButton variant="primary" :disabled="!changes.total" :loading="actions.assign.isPending.value" @click="save">{{
        t('Save')
      }}</UiButton>
    </template>
  </UiDialog>
</template>
