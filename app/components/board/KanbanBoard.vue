<script setup lang="ts">
import {
  ArrowLeft,
  ArrowRight,
  ChevronsLeftRight,
  ChevronsRightLeft,
  Ellipsis,
  Gauge,
  Palette,
  Pencil,
  Plus,
  Shapes,
  Trash2,
} from '@lucide/vue'
import { useMutation } from '@tanstack/vue-query'
import { VueDraggable, type DraggableEvent } from 'vue-draggable-plus'
import { CATEGORY_LABELS, COLORS, type ColumnCategory } from '#shared/constants'
import type { Column, ColumnPatch, TaskCard as TaskCardModel } from '#shared/types/models'
import { neighbourTarget } from '#shared/utils/ordering'
import { useProjectContext } from '~/features/projects/context'
import { useBoardCache } from '~/features/tasks/board'
import type { MenuItem } from '~/utils/menu'

const { projectId, board, visible, tasks } = useProjectContext()
const ui = useUiStore()
const db = useDb()
const { invalidate } = useBoardCache()
const { announce } = useProjectChannel()
const manual = computed(() => ui.view(projectId.value).sort === 'manual')

/**
 * The query cache is the only source of truth for tasks. Sortable needs mutable arrays, so these mirror the cache,
 * except while the user is holding a card.
 *
 * Every draggable item in the template must be a plain element created by the `v-for`, never a component. The drag
 * library moves that element itself, so Vue has to own exactly that one node. A component can render several (a
 * context menu's placeholders, or in development nothing more than a comment in its template), and Vue then leaves
 * a copy of a dragged card behind in its old column.
 */
const lanes = ref<Record<string, TaskCardModel[]>>({})
const order = ref<Column[]>([])
const dragging = ref(false)
// A resync skipped during a drag (e.g. someone else's move landing mid-drag) must still happen once the drag ends.
let missed = false
function sync() {
  if (dragging.value) {
    missed = true
    return
  }
  missed = false
  order.value = [...board.value.columns]
  lanes.value = Object.fromEntries(
    board.value.columns.map((c) => [c.id, visible.value.filter((t) => t.column_id === c.id)]),
  )
}
watch([visible, () => board.value.columns], sync, { immediate: true })
watch(dragging, (value) => {
  if (!value && missed) sync()
})

const total = (columnId: string) => board.value.tasks.filter((t) => t.column_id === columnId).length

// Nothing is written while dragging; one mutation is sent on release.
function drop(event: DraggableEvent) {
  dragging.value = false
  const id = (event.item as HTMLElement).dataset.id
  const to = (event.to as HTMLElement).dataset.column
  const from = (event.from as HTMLElement).dataset.column
  // newDraggableIndex/oldDraggableIndex count only `.task-item` elements, skipping the footer that holds "+ Add task".
  if (!id || !to || (to === from && event.newDraggableIndex === event.oldDraggableIndex)) return sync()
  const beforeId = manual.value ? (lanes.value[to]?.[(event.newDraggableIndex ?? 0) + 1]?.id ?? null) : null
  tasks.move.mutate({ id, columnId: to, beforeId })
}

const columns = useMutation({
  mutationFn: async (v: {
    add?: string
    id?: string
    patch?: ColumnPatch
    before?: string | null
    removeInto?: string | null
  }) => {
    if (v.add) {
      const position = (board.value.columns.at(-1)?.position ?? 0) + 1024
      return check(db.from('board_columns').insert({ project_id: projectId.value, name: v.add, position }))
    }
    if (v.patch) return affected(db.from('board_columns').update(v.patch).eq('id', v.id!).select('id'))
    if (v.removeInto !== undefined)
      return check(db.rpc('delete_column', { p_column: v.id!, p_target: v.removeInto ?? undefined }))
    return check(db.rpc('move_column', { p_column: v.id!, p_before: v.before ?? undefined }))
  },
  onSuccess: () => announce(projectId.value),
  onSettled: () => invalidate(projectId.value),
})

function dropColumn(event: DraggableEvent) {
  dragging.value = false
  const id = (event.item as HTMLElement).dataset.columnId
  if (!id || event.newIndex === event.oldIndex) return sync()
  columns.mutate({ id, before: order.value[(event.newIndex ?? 0) + 1]?.id ?? null })
}

const renaming = ref<{ id: string; name: string } | null>(null)
function saveName() {
  const value = renaming.value
  renaming.value = null
  const current = board.value.columns.find((c) => c.id === value?.id)
  if (value?.name.trim() && current && current.name !== value.name.trim())
    columns.mutate({ id: value.id, patch: { name: value.name.trim() } })
}

const limit = ref<{ id: string; value: string } | null>(null)
function saveLimit() {
  const value = limit.value!
  const number = Number.parseInt(value.value, 10)
  columns.mutate({ id: value.id, patch: { wip_limit: number >= 1 && number <= 999 ? number : null } })
  limit.value = null
}

const removing = ref<{ column: Column; target: string } | null>(null)
function askRemove(column: Column) {
  removing.value = { column, target: board.value.columns.find((c) => c.id !== column.id)?.id ?? '' }
}
function confirmRemove() {
  columns.mutate({ id: removing.value!.column.id, removeInto: removing.value!.target || null })
  removing.value = null
}

const adding = ref<string | null>(null)
function addColumn() {
  const name = adding.value?.trim()
  adding.value = null
  if (name) columns.mutate({ add: name })
}

function columnMenu(column: Column): MenuItem[] {
  const ids = board.value.columns.map((c) => c.id)
  const collapse: MenuItem = {
    label: 'Collapse column',
    icon: ChevronsRightLeft,
    onSelect: () => ui.toggleColumn(column.id),
  }
  if (!board.value.can_manage) return [collapse]
  const move = (step: -1 | 1) => columns.mutate({ id: column.id, before: neighbourTarget(ids, column.id, step) })
  return [
    {
      label: 'Rename',
      icon: Pencil,
      onSelect: () => {
        renaming.value = { id: column.id, name: column.name }
      },
    },
    {
      label: 'Colour',
      icon: Palette,
      children: COLORS.map((color) => ({
        label: color[0]!.toUpperCase() + color.slice(1),
        color,
        checked: column.color === color,
        onSelect: () => columns.mutate({ id: column.id, patch: { color } }),
      })),
    },
    {
      label: 'Category',
      icon: Shapes,
      children: (Object.keys(CATEGORY_LABELS) as ColumnCategory[]).map((category) => ({
        label: CATEGORY_LABELS[category],
        checked: column.category === category,
        onSelect: () => columns.mutate({ id: column.id, patch: { category } }),
      })),
    },
    {
      label: 'Work-in-progress limit',
      icon: Gauge,
      onSelect: () => {
        limit.value = { id: column.id, value: String(column.wip_limit ?? '') }
      },
    },
    { separator: true },
    collapse,
    { label: 'Move left', icon: ArrowLeft, disabled: ids[0] === column.id, onSelect: () => move(-1) },
    { label: 'Move right', icon: ArrowRight, disabled: ids.at(-1) === column.id, onSelect: () => move(1) },
    { separator: true },
    { label: 'Delete column', icon: Trash2, danger: true, disabled: ids.length < 2, onSelect: () => askRemove(column) },
  ]
}
</script>

<template>
  <div
    class="flex h-full min-h-0 gap-3 overflow-x-auto overflow-y-hidden p-3 max-sm:snap-x max-sm:snap-mandatory sm:p-4"
  >
    <VueDraggable
      v-model="order"
      class="flex min-h-0 gap-3"
      :disabled="!board.can_manage"
      handle=".column-handle"
      :animation="160"
      ghost-class="drag-ghost"
      @start="dragging = true"
      @end="dropColumn"
    >
      <section
        v-for="column in order"
        :key="column.id"
        :data-column-id="column.id"
        :aria-label="`${column.name} column`"
        class="flex min-h-0 shrink-0 snap-start flex-col rounded-xl bg-sunken/70"
        :class="ui.collapsedColumns.includes(column.id) ? 'w-10' : 'w-68 max-sm:w-[82vw]'"
      >
        <button
          v-if="ui.collapsedColumns.includes(column.id)"
          type="button"
          class="column-handle flex h-full flex-col items-center gap-2 py-2.5"
          :aria-label="`Expand ${column.name}`"
          @click="ui.toggleColumn(column.id)"
        >
          <ChevronsLeftRight class="size-3.5 text-subtle" />
          <span class="size-2 rounded-full" :style="{ background: colorVar(column.color) }" />
          <span class="font-medium [writing-mode:vertical-rl]">{{ column.name }}</span>
          <span class="text-xs text-subtle tabular-nums">{{ total(column.id) }}</span>
        </button>
        <template v-else>
          <header
            class="column-handle flex h-10 shrink-0 items-center gap-2 pr-1.5 pl-3"
            :class="board.can_manage && 'cursor-grab'"
          >
            <span
              class="size-2 shrink-0 rounded-full"
              :style="{ background: colorVar(column.color) }"
              aria-hidden="true"
            />
            <form v-if="renaming?.id === column.id" class="min-w-0 flex-1" @submit.prevent="saveName">
              <UiInput
                v-model="renaming!.name"
                autofocus
                class="h-6"
                maxlength="40"
                aria-label="Column name"
                @blur="saveName"
                @keydown.esc="renaming = null"
              />
            </form>
            <h2
              v-else
              class="min-w-0 truncate font-semibold"
              @dblclick="board.can_manage && (renaming = { id: column.id, name: column.name })"
            >
              {{ column.name }}
            </h2>
            <span
              class="text-xs tabular-nums"
              :class="
                column.wip_limit && total(column.id) > column.wip_limit
                  ? 'font-semibold text-destructive'
                  : 'text-subtle'
              "
              :title="column.wip_limit ? `Limit ${column.wip_limit}` : 'Tasks'"
            >
              {{ total(column.id) }}<template v-if="column.wip_limit">/{{ column.wip_limit }}</template>
              <span v-if="column.wip_limit && total(column.id) > column.wip_limit"> over limit</span>
            </span>
            <ActionMenu :items="columnMenu(column)" align="end"
              ><UiButton variant="ghost" size="icon-sm" class="ml-auto" :aria-label="`${column.name} column options`"
                ><Ellipsis /></UiButton
            ></ActionMenu>
          </header>
          <!--
            The footer below (hidden-count message + "+ Add task") sits inside this same draggable root, after the
            cards, so the whole column body - including the empty space below it - is one drop zone that ends at the
            footer. `draggable=".task-item"` keeps the footer itself from being picked up; it is still a plain
            one-item v-for like the cards, never a bare static child, for the same reason cards are: the drag library
            owns elements by index, and a non-`v-for` child (or a stray comment inside this element) throws that off.
          -->
          <div class="flex min-h-0 flex-1 flex-col overflow-y-auto px-1.5 pb-1.5">
            <VueDraggable
              v-model="lanes[column.id]!"
              :data-column="column.id"
              group="tasks"
              :sort="manual"
              :disabled="!board.can_edit"
              draggable=".task-item"
              :animation="170"
              :delay="180"
              :delay-on-touch-only="true"
              :touch-start-threshold="4"
              ghost-class="drag-ghost"
              drag-class="drag-lift"
              class="flex min-h-16 flex-1 flex-col gap-1.5 pt-px"
              @start="dragging = true"
              @end="drop"
            >
              <div v-for="task in lanes[column.id]" :key="task.id" :data-id="task.id" class="task-item rounded-lg">
                <TaskCard :task="task" />
              </div>
              <div v-for="id in [column.id]" :key="`${id}-footer`" class="shrink-0">
                <p v-if="!lanes[column.id]?.length && total(column.id)" class="px-2 py-1 text-xs text-subtle">
                  {{ total(column.id) }} hidden by filters
                </p>
                <div v-if="board.can_edit" class="mt-1.5"><QuickAdd :column-id="column.id" /></div>
              </div>
            </VueDraggable>
          </div>
        </template>
      </section>
    </VueDraggable>
    <div v-if="board.can_manage" class="w-52 shrink-0">
      <form v-if="adding !== null" @submit.prevent="addColumn">
        <UiInput
          v-model="adding"
          autofocus
          placeholder="Column name"
          maxlength="40"
          aria-label="New column name"
          @blur="addColumn"
          @keydown.esc="adding = null"
        />
      </form>
      <UiButton v-else variant="ghost" class="w-full justify-start" @click="adding = ''"><Plus />Add column</UiButton>
    </div>

    <UiDialog
      :open="!!limit"
      title="Work-in-progress limit"
      description="The column is flagged when it holds more tasks than this. Leave empty for no limit."
      @update:open="limit = null"
    >
      <form id="wip" @submit.prevent="saveLimit">
        <UiInput v-if="limit" v-model="limit.value" type="number" min="1" max="999" aria-label="Limit" />
      </form>
      <template #footer><UiButton type="submit" form="wip" variant="primary">Save</UiButton></template>
    </UiDialog>
    <UiDialog
      :open="!!removing"
      :title="`Delete “${removing?.column.name}”?`"
      :description="
        removing && total(removing.column.id)
          ? `Its ${total(removing.column.id)} task(s), including archived ones, move to the column you choose.`
          : 'This column has no active tasks.'
      "
      @update:open="removing = null"
    >
      <UiField v-if="removing" v-slot="{ id }" label="Move tasks to">
        <UiSelect :id="id" v-model="removing.target"
          ><option v-for="c in board.columns.filter((x) => x.id !== removing!.column.id)" :key="c.id" :value="c.id">
            {{ c.name }}
          </option></UiSelect
        >
      </UiField>
      <template #footer
        ><UiButton variant="ghost" @click="removing = null">Cancel</UiButton
        ><UiButton variant="destructive" @click="confirmRemove">Delete column</UiButton></template
      >
    </UiDialog>
  </div>
</template>
