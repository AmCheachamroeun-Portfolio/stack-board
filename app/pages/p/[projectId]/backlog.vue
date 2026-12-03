<script setup lang="ts">
import { useMutation } from '@tanstack/vue-query'
import { Ellipsis, Flag, GripVertical, Pencil, Plus, Rocket, Trash2 } from '@lucide/vue'
import { VueDraggable, type DraggableEvent } from 'vue-draggable-plus'
import type { Sprint, TaskCard as TaskCardModel } from '#shared/types/models'
import { formatDate } from '#shared/utils/dates'
import { percent, taskKey } from '#shared/utils/tasks'
import { useProjectActions } from '~/features/projects/queries'
import { useProjectContext } from '~/features/projects/context'
import { useTaskActions } from '~/features/tasks/actions'
import { useBoardCache } from '~/features/tasks/board'
import type { MenuItem } from '~/utils/menu'

const { projectId, board, visible, tasks } = useProjectContext()
const db = useDb()
const { invalidate } = useBoardCache()
const { announce } = useProjectChannel()
const { confirm } = useConfirm()
const panel = useTaskPanel()
const actions = useTaskActions()
const projects = useProjectActions()
const { dateStyle } = usePrefs()

const open = computed(() =>
  board.value.sprints
    .filter((s) => s.status !== 'completed')
    .sort(
      (a, b) =>
        Number(b.status === 'active') - Number(a.status === 'active') || a.created_at.localeCompare(b.created_at),
    ),
)
const finished = computed(() =>
  board.value.sprints
    .filter((s) => s.status === 'completed')
    .sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? '')),
)
const hasActive = computed(() => open.value.some((s) => s.status === 'active'))
const sections = computed(() => [
  ...open.value.map((s) => ({ id: s.id, sprint: s as Sprint | null })),
  { id: 'backlog', sprint: null },
])

const lanes = ref<Record<string, TaskCardModel[]>>({})
const dragging = ref(false)
function sync() {
  if (dragging.value) return
  lanes.value = Object.fromEntries(
    sections.value.map((s) => [
      s.id,
      visible.value.filter((t) => (s.sprint ? t.sprint_id === s.id : !t.sprint_id && !t.completed_at)),
    ]),
  )
}
watch([visible, sections], sync, { immediate: true })
function drop(event: DraggableEvent) {
  dragging.value = false
  const id = (event.item as HTMLElement).dataset.id
  const to = (event.to as HTMLElement).dataset.sprint
  if (!id || !to || to === (event.from as HTMLElement).dataset.sprint) return sync()
  tasks.update.mutate({ id, patch: { sprint_id: to === 'backlog' ? null : to } })
}

const totals = (id: string) => {
  const list = board.value.tasks.filter((t) => t.sprint_id === id)
  const points = list.reduce((n, t) => n + (t.story_points ?? 0), 0)
  const done = list.filter((t) => t.completed_at)
  const donePoints = done.reduce((n, t) => n + (t.story_points ?? 0), 0)
  return {
    count: list.length,
    done: done.length,
    points,
    donePoints,
    progress: points ? percent(donePoints, points) : percent(done.length, list.length),
  }
}

const sprintAction = useMutation({
  mutationFn: async (v: { type: 'start' | 'complete' | 'delete'; id: string; moveTo?: string }) => {
    if (v.type === 'start') await check(db.rpc('start_sprint', { p_sprint: v.id }))
    else if (v.type === 'complete') await check(db.rpc('complete_sprint', { p_sprint: v.id, p_move_to: v.moveTo }))
    else await affected(db.from('sprints').delete().eq('id', v.id).select('id'))
  },
  onSuccess: () => announce(projectId.value),
  onSettled: () => invalidate(projectId.value),
})

const form = reactive<{ open: boolean; sprint: Sprint | null }>({ open: false, sprint: null })
const completing = ref<{ sprint: Sprint; moveTo: string } | null>(null)
function complete() {
  const value = completing.value!
  sprintAction.mutate({ type: 'complete', id: value.sprint.id, moveTo: value.moveTo || undefined })
  completing.value = null
}
async function remove(sprint: Sprint) {
  if (
    await confirm({
      title: `Delete ${sprint.name}?`,
      description: 'Its tasks return to the backlog.',
      confirmLabel: 'Delete sprint',
      destructive: true,
    })
  )
    sprintAction.mutate({ type: 'delete', id: sprint.id })
}
const sprintMenu = (sprint: Sprint): MenuItem[] => [
  { label: 'Edit', icon: Pencil, onSelect: () => Object.assign(form, { open: true, sprint }) },
  {
    label: 'Delete',
    icon: Trash2,
    danger: true,
    disabled: sprint.status === 'active',
    onSelect: () => void remove(sprint),
  },
]
const moveMenu = (task: TaskCardModel): MenuItem[] => [
  {
    label: 'Move to sprint',
    icon: Flag,
    children: [{ id: null as string | null, name: 'Backlog' }, ...open.value].map((s) => ({
      label: s.name,
      checked: task.sprint_id === s.id,
      onSelect: () => tasks.update.mutate({ id: task.id, patch: { sprint_id: s.id } }),
    })),
  },
  ...actions.menu(task),
]
const epics = computed(() =>
  board.value.tasks
    .filter((t) => t.type === 'epic')
    .map((epic) => {
      const children = board.value.tasks.filter((t) => t.parent_task_id === epic.id)
      return { epic, total: children.length, done: children.filter((t) => t.completed_at).length }
    }),
)
</script>

<template>
  <div class="h-full overflow-y-auto p-3 sm:p-4">
    <EmptyState
      v-if="!board.project.sprints_enabled"
      :icon="Rocket"
      title="Sprints are off for this project"
      description="Turn them on to plan a backlog, run time-boxed sprints and see burndown."
    >
      <UiButton
        v-if="board.can_manage"
        variant="primary"
        :loading="projects.update.isPending.value"
        @click="projects.update.mutate({ id: projectId, patch: { sprints_enabled: true } })"
        >Enable sprints</UiButton
      >
    </EmptyState>
    <div v-else class="mx-auto flex max-w-5xl flex-col gap-4">
      <section
        v-for="section in sections"
        :key="section.id"
        class="overflow-hidden rounded-xl bg-surface shadow-card"
        :aria-label="section.sprint?.name ?? 'Backlog'"
      >
        <header class="flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-3 py-2">
          <h2 class="font-semibold">{{ section.sprint?.name ?? 'Backlog' }}</h2>
          <template v-if="section.sprint">
            <span
              class="rounded-sm px-1.5 text-[0.6875rem] font-medium"
              :class="section.sprint.status === 'active' ? 'bg-primary-soft text-primary' : 'bg-active text-muted'"
              >{{ section.sprint.status === 'active' ? 'Active' : 'Planned' }}</span
            >
            <span v-if="section.sprint.start_date || section.sprint.end_date" class="text-xs text-muted"
              >{{ formatDate(section.sprint.start_date, dateStyle) || '…' }} –
              {{ formatDate(section.sprint.end_date, dateStyle) || '…' }}</span
            >
            <span class="text-xs text-subtle tabular-nums"
              >{{ totals(section.id).done }}/{{ totals(section.id).count }} tasks ·
              {{ totals(section.id).donePoints }}/{{ totals(section.id).points }} pts</span
            >
            <ProgressBar class="w-24" :value="totals(section.id).progress" :label="`${section.sprint.name} progress`" />
          </template>
          <span v-else class="text-xs text-subtle tabular-nums">{{ lanes.backlog?.length ?? 0 }} open</span>
          <div class="ml-auto flex items-center gap-1">
            <template v-if="board.can_edit && section.sprint">
              <UiButton
                v-if="section.sprint.status === 'planned'"
                size="sm"
                :disabled="hasActive"
                :title="hasActive ? 'Complete the active sprint first' : undefined"
                @click="sprintAction.mutate({ type: 'start', id: section.id })"
                >Start sprint</UiButton
              >
              <UiButton v-else size="sm" variant="primary" @click="completing = { sprint: section.sprint, moveTo: '' }"
                >Complete sprint</UiButton
              >
              <ActionMenu :items="sprintMenu(section.sprint)" align="end"
                ><UiButton variant="ghost" size="icon-sm" :aria-label="`${section.sprint.name} options`"
                  ><Ellipsis /></UiButton
              ></ActionMenu>
            </template>
            <UiButton v-else-if="board.can_edit" size="sm" @click="Object.assign(form, { open: true, sprint: null })"
              ><Plus />New sprint</UiButton
            >
          </div>
          <p v-if="section.sprint?.goal" class="basis-full text-xs text-muted">{{ section.sprint.goal }}</p>
        </header>
        <VueDraggable
          v-model="lanes[section.id]!"
          :data-sprint="section.id"
          group="sprint"
          :sort="false"
          :disabled="!board.can_edit"
          handle=".grip"
          :animation="160"
          ghost-class="drag-ghost"
          tag="ul"
          class="min-h-10"
          @start="dragging = true"
          @end="drop"
        >
          <li
            v-for="task in lanes[section.id]"
            :key="task.id"
            :data-id="task.id"
            class="flex min-h-(--row-height) items-center gap-2 border-b px-2 last:border-b-0 hover:bg-hover"
          >
            <GripVertical
              v-if="board.can_edit"
              class="grip size-3.5 shrink-0 cursor-grab touch-none text-subtle"
              aria-hidden="true"
            />
            <TypeIcon :type="task.type" />
            <span class="w-18 shrink-0 text-xs text-subtle tabular-nums max-sm:hidden">{{
              taskKey(board.project.key, task.number)
            }}</span>
            <button
              type="button"
              class="min-w-0 flex-1 truncate text-left font-medium hover:underline"
              :class="task.completed_at && 'text-muted line-through'"
              @click="panel.open(task.id)"
            >
              {{ task.title }}
            </button>
            <PriorityIcon :priority="task.priority" />
            <AvatarStack :ids="task.assignee_ids" :members="board.members" />
            <span
              class="w-8 text-right text-xs tabular-nums"
              :title="task.story_points === null ? 'Not estimated' : 'Story points'"
              >{{ task.story_points ?? '–' }}</span
            >
            <ActionMenu :items="moveMenu(task)" align="end"
              ><UiButton variant="ghost" size="icon-sm" :aria-label="`Actions for ${task.title}`"><Ellipsis /></UiButton
            ></ActionMenu>
          </li>
        </VueDraggable>
        <p v-if="!lanes[section.id]?.length" class="px-3 py-2 text-xs text-subtle">
          {{
            section.sprint
              ? 'Drag tasks here from the backlog, or use “Move to sprint”.'
              : 'Nothing waiting in the backlog.'
          }}
        </p>
        <div v-if="board.can_edit" class="max-w-md border-t px-2 py-1">
          <QuickAdd :sprint-id="section.sprint?.id" />
        </div>
      </section>

      <section v-if="epics.length" class="rounded-xl bg-surface p-3 shadow-card" aria-labelledby="epics-heading">
        <h2 id="epics-heading" class="font-semibold">Epics</h2>
        <button
          v-for="item in epics"
          :key="item.epic.id"
          type="button"
          class="mt-1 flex w-full items-center gap-3 rounded-md px-1.5 py-1 text-left hover:bg-hover"
          @click="panel.open(item.epic.id)"
        >
          <TypeIcon type="epic" /><span class="min-w-0 flex-1 truncate">{{ item.epic.title }}</span>
          <span class="text-xs text-subtle tabular-nums">{{ item.done }}/{{ item.total }}</span
          ><ProgressBar class="w-28" :value="percent(item.done, item.total)" :label="`${item.epic.title} progress`" />
        </button>
      </section>

      <section
        v-if="finished.length"
        class="overflow-x-auto rounded-xl bg-surface p-3 shadow-card"
        aria-labelledby="history-heading"
      >
        <h2 id="history-heading" class="font-semibold">Completed sprints</h2>
        <table class="mt-1 w-full text-left text-xs">
          <thead class="text-subtle">
            <tr>
              <th class="py-1 font-medium">Sprint</th>
              <th class="font-medium">Completed on</th>
              <th class="text-right font-medium">Tasks done</th>
              <th class="text-right font-medium">Points done</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="s in finished" :key="s.id" class="border-t">
              <td class="py-1.5">{{ s.name }}</td>
              <td>{{ formatDate(s.completed_at, dateStyle) }}</td>
              <td class="text-right tabular-nums">{{ s.completed_count }}/{{ s.committed_count }}</td>
              <td class="text-right tabular-nums">{{ s.completed_points }}/{{ s.committed_points }}</td>
            </tr>
          </tbody>
        </table>
      </section>
    </div>

    <SprintForm v-model:open="form.open" :sprint="form.sprint" />
    <UiDialog
      :open="!!completing"
      :title="`Complete ${completing?.sprint.name}?`"
      :description="
        completing
          ? `${totals(completing.sprint.id).count - totals(completing.sprint.id).done} unfinished task(s) will move.`
          : undefined
      "
      @update:open="completing = null"
    >
      <UiField v-if="completing" v-slot="{ id }" label="Move unfinished work to">
        <UiSelect :id="id" v-model="completing.moveTo"
          ><option value="">Backlog</option>
          <option v-for="s in open.filter((x) => x.status === 'planned')" :key="s.id" :value="s.id">
            {{ s.name }}
          </option></UiSelect
        >
      </UiField>
      <template #footer
        ><UiButton variant="ghost" @click="completing = null">Cancel</UiButton
        ><UiButton variant="primary" @click="complete">Complete sprint</UiButton></template
      >
    </UiDialog>
  </div>
</template>
