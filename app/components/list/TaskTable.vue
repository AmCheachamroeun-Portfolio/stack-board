<script setup lang="ts">
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Columns3, Table2 } from '@lucide/vue'
import {
  createColumnHelper,
  FlexRender,
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useVueTable,
  type ColumnSizingState,
  type PaginationState,
  type RowSelectionState,
  type SortingState,
  type Updater,
  type VisibilityState,
} from '@tanstack/vue-table'
import { useLocalStorage } from '@vueuse/core'
import { PRIORITIES, TASK_TYPES, type Priority, type TaskType } from '#shared/constants'
import type { CustomField } from '#shared/types/fields'
import type { TaskCard } from '#shared/types/models'
import { formatDate } from '#shared/utils/dates'
import { compareValues } from '#shared/utils/fields'
import { t, tp } from '#shared/utils/i18n'
import { assignableMilestones, milestoneOption } from '#shared/utils/milestones'
import { milestoneRank, priorityRank, taskKey } from '#shared/utils/tasks'
import { useFieldActions } from '~/features/fields/queries'
import { useProjectContext } from '~/features/projects/context'
import InlineTitle from '~/components/tasks/InlineTitle.vue'
import type { MenuItem } from '~/utils/menu'

const { projectId, board, visible, tasks, fields } = useProjectContext()
const fieldActions = useFieldActions(projectId)
const { dateStyle } = usePrefs()

const sorting = ref<SortingState>([])
const selection = ref<RowSelectionState>({})
const pagination = ref<PaginationState>({ pageIndex: 0, pageSize: 25 })
const visibility = useLocalStorage<VisibilityState>('sb-table-columns', { created: false, estimate: false })
const sizing = useLocalStorage<ColumnSizingState>('sb-table-sizes', {})
const apply =
  <T,>(target: Ref<T>) =>
  (updater: Updater<T>) => {
    target.value = typeof updater === 'function' ? (updater as (old: T) => T)(target.value) : updater
  }

const helper = createColumnHelper<TaskCard>()
const columnName = (id: string) => board.value.columns.find((c) => c.id === id)?.name ?? ''
const memberNames = (ids: string[]) =>
  board.value.members
    .filter((m) => ids.includes(m.user_id))
    .map((m) => m.full_name)
    .join(', ')
const openMilestones = computed(() => assignableMilestones(board.value.milestones))
/** A task under an archived milestone still shows it, though nothing else can be moved there. */
const milestoneChoices = (task: TaskCard) => {
  const current = board.value.milestones?.find((m) => m.id === task.milestone_id)
  return current?.archived_at ? [current, ...openMilestones.value] : openMilestones.value
}
const milestoneColumn = helper.accessor((t) => milestoneRank(board.value.milestones ?? [])(t), {
  id: 'milestone',
  header: t('Milestone'),
  size: 160,
})
const columns = [
  helper.accessor('number', { id: 'key', header: t('Key'), size: 96 }),
  helper.accessor('title', { id: 'title', header: t('Title'), size: 320, minSize: 180, enableHiding: false }),
  helper.accessor((t) => board.value.columns.findIndex((c) => c.id === t.column_id), {
    id: 'status',
    header: t('Status'),
    size: 140,
  }),
  helper.accessor((t) => priorityRank(t.priority), { id: 'priority', header: t('Priority'), size: 130 }),
  helper.accessor('type', { id: 'type', header: t('Type'), size: 130 }),
  helper.accessor((t) => memberNames(t.assignee_ids), { id: 'assignees', header: t('Assignees'), size: 180 }),
  helper.accessor((t) => t.due_date ?? undefined, { id: 'due', header: t('Due'), size: 150, sortUndefined: 'last' }),
  helper.accessor((t) => t.story_points ?? undefined, {
    id: 'points',
    header: t('Points'),
    size: 80,
    sortUndefined: 'last',
  }),
  helper.accessor((t) => t.estimate_hours ?? undefined, {
    id: 'estimate',
    header: t('Estimate'),
    size: 90,
    sortUndefined: 'last',
  }),
  helper.accessor('created_at', { id: 'created', header: t('Created'), size: 120 }),
]
const fieldValue = (taskId: string, fieldId: string) => fields.value.values[taskId]?.[fieldId]
const fieldColumn = (field: CustomField) =>
  helper.accessor((t) => fieldValue(t.id, field.id), {
    id: `field:${field.id}`,
    header: field.name,
    size: field.kind === 'checkbox' ? 100 : 170,
    sortUndefined: 'last',
    sortingFn: (a, b, id) => compareValues(field, a.getValue(id), b.getValue(id)),
  })
const fieldById = computed(() => new Map(fields.value.fields.map((f) => [`field:${f.id}`, f])))
// Offered only where there is something to show in it.
const shownColumns = computed(() => {
  const base = board.value.milestones?.length
    ? columns.toSpliced(6, 0, milestoneColumn as (typeof columns)[number])
    : columns
  // Custom fields sit before the creation date, in the order the project gives them.
  return base.toSpliced(-1, 0, ...fields.value.fields.map((f) => fieldColumn(f) as (typeof columns)[number]))
})

const table = useVueTable({
  get data() {
    return visible.value
  },
  get columns() {
    return shownColumns.value
  },
  getRowId: (row) => row.id,
  columnResizeMode: 'onChange',
  autoResetPageIndex: false,
  state: {
    get sorting() {
      return sorting.value
    },
    get rowSelection() {
      return selection.value
    },
    get pagination() {
      return pagination.value
    },
    get columnVisibility() {
      return visibility.value
    },
    get columnSizing() {
      return sizing.value
    },
  },
  onSortingChange: apply(sorting),
  onRowSelectionChange: apply(selection),
  onPaginationChange: apply(pagination),
  onColumnVisibilityChange: apply(visibility as Ref<VisibilityState>),
  onColumnSizingChange: apply(sizing as Ref<ColumnSizingState>),
  getCoreRowModel: getCoreRowModel(),
  getSortedRowModel: getSortedRowModel(),
  getPaginationRowModel: getPaginationRowModel(),
})

// Selection only ever includes tasks the current filters still show.
const selected = computed(() => visible.value.filter((t) => selection.value[t.id]).map((t) => t.id))
watch(
  () => table.getPageCount(),
  (count) => {
    if (pagination.value.pageIndex >= count)
      pagination.value = { ...pagination.value, pageIndex: Math.max(count - 1, 0) }
  },
)

const columnMenu = computed<MenuItem[]>(() =>
  table
    .getAllLeafColumns()
    .filter((c) => c.getCanHide())
    .map((c) => ({
      label: String(c.columnDef.header),
      checked: c.getIsVisible(),
      onSelect: () => c.toggleVisibility(),
    })),
)
const headerState = computed(() =>
  table.getIsAllPageRowsSelected() ? true : table.getIsSomePageRowsSelected() ? 'indeterminate' : false,
)
const resizeBy = (id: string, size: number, delta: number) => {
  sizing.value = { ...sizing.value, [id]: Math.max(60, size + delta) }
}
const value = (event: Event) => (event.target as HTMLInputElement).value
const quiet = 'h-7 w-full border-transparent bg-transparent text-xs hover:border-border-strong'
</script>

<template>
  <div class="relative flex h-full min-h-0 flex-col">
    <div class="flex justify-end px-3 py-1.5 sm:px-4">
      <ActionMenu :items="columnMenu" align="end" keep-open
        ><UiButton variant="ghost" size="sm"><Columns3 />{{ t('Columns') }}</UiButton></ActionMenu
      >
    </div>
    <div class="min-h-0 flex-1 overflow-auto border-t bg-surface">
      <table
        class="table-fixed border-collapse text-left"
        :style="{ width: `${table.getTotalSize() + 40}px`, minWidth: '100%' }"
      >
        <thead class="sticky top-0 z-(--z-sticky) bg-sunken text-xs text-muted">
          <tr v-for="group in table.getHeaderGroups()" :key="group.id">
            <th class="w-10 border-b px-3" scope="col">
              <UiCheckbox
                :model-value="headerState"
                :label="t('Select all rows on this page')"
                :disabled="!board.can_edit"
                @update:model-value="table.toggleAllPageRowsSelected($event === true)"
              />
            </th>
            <th
              v-for="header in group.headers"
              :key="header.id"
              scope="col"
              class="relative h-8 border-b px-2 font-medium"
              :style="{ width: `${header.getSize()}px` }"
              :aria-sort="
                header.column.getIsSorted() === 'asc'
                  ? 'ascending'
                  : header.column.getIsSorted() === 'desc'
                    ? 'descending'
                    : undefined
              "
            >
              <button
                type="button"
                class="flex max-w-full items-center gap-1 hover:text-foreground"
                @click="header.column.getToggleSortingHandler()?.($event)"
              >
                <span class="truncate"
                  ><FlexRender :render="header.column.columnDef.header" :props="header.getContext()"
                /></span>
                <ArrowUp v-if="header.column.getIsSorted() === 'asc'" class="size-3" /><ArrowDown
                  v-else-if="header.column.getIsSorted() === 'desc'"
                  class="size-3"
                />
              </button>
              <button
                type="button"
                class="absolute top-1 right-0 bottom-1 w-1.5 cursor-col-resize touch-none rounded-full hover:bg-border-strong focus-visible:bg-ring"
                :class="header.column.getIsResizing() && 'bg-ring'"
                :aria-label="
                  t('Resize {name} column. Use left and right arrow keys.', {
                    name: String(header.column.columnDef.header),
                  })
                "
                @mousedown="header.getResizeHandler()($event)"
                @touchstart="header.getResizeHandler()($event)"
                @dblclick="header.column.resetSize()"
                @keydown.left.prevent="resizeBy(header.column.id, header.getSize(), -16)"
                @keydown.right.prevent="resizeBy(header.column.id, header.getSize(), 16)"
              />
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="row in table.getRowModel().rows"
            :key="row.id"
            class="h-(--row-height) border-b hover:bg-hover"
            :class="row.getIsSelected() && 'bg-primary-soft'"
          >
            <td class="px-3">
              <UiCheckbox
                :model-value="row.getIsSelected()"
                :label="t('Select {name}', { name: row.original.title })"
                :disabled="!board.can_edit"
                @update:model-value="row.toggleSelected($event === true)"
              />
            </td>
            <td v-for="cell in row.getVisibleCells()" :key="cell.id" class="overflow-hidden px-2">
              <span v-if="cell.column.id === 'key'" class="text-xs text-subtle tabular-nums">{{
                taskKey(board.project.key, row.original.number)
              }}</span>
              <div v-else-if="cell.column.id === 'title'" class="flex min-w-0">
                <InlineTitle :task="row.original" />
              </div>
              <UiSelect
                v-else-if="cell.column.id === 'status'"
                :model-value="row.original.column_id"
                class="w-full"
                :select-class="quiet"
                :disabled="!board.can_edit"
                :aria-label="t('Status')"
                :title="columnName(row.original.column_id)"
                @update:model-value="tasks.move.mutate({ id: row.id, columnId: String($event), beforeId: null })"
                ><option v-for="c in board.columns" :key="c.id" :value="c.id">{{ c.name }}</option></UiSelect
              >
              <div v-else-if="cell.column.id === 'priority'" class="flex items-center gap-1">
                <PriorityIcon :priority="row.original.priority" /><UiSelect
                  :model-value="row.original.priority"
                  class="w-full"
                  :select-class="quiet"
                  :disabled="!board.can_edit"
                  :aria-label="t('Priority')"
                  @update:model-value="tasks.update.mutate({ id: row.id, patch: { priority: $event as Priority } })"
                  ><option v-for="p in PRIORITIES" :key="p.value" :value="p.value">{{ t(p.label) }}</option></UiSelect
                >
              </div>
              <div v-else-if="cell.column.id === 'type'" class="flex items-center gap-1">
                <TypeIcon :type="row.original.type" /><UiSelect
                  :model-value="row.original.type"
                  class="w-full"
                  :select-class="quiet"
                  :disabled="!board.can_edit"
                  :aria-label="t('Type')"
                  @update:model-value="tasks.update.mutate({ id: row.id, patch: { type: $event as TaskType } })"
                  ><option v-for="item in TASK_TYPES" :key="item.value" :value="item.value">
                    {{ t(item.label) }}
                  </option></UiSelect
                >
              </div>
              <div v-else-if="cell.column.id === 'assignees'" class="flex min-w-0 items-center gap-1.5">
                <AvatarStack :ids="row.original.assignee_ids" :members="board.members" /><span
                  class="truncate text-xs text-muted"
                  >{{ memberNames(row.original.assignee_ids) || '—' }}</span
                >
              </div>
              <UiSelect
                v-else-if="cell.column.id === 'milestone'"
                :model-value="row.original.milestone_id ?? ''"
                class="w-full"
                :select-class="quiet"
                :disabled="!board.can_edit"
                :aria-label="t('Milestone')"
                @update:model-value="
                  tasks.update.mutate({ id: row.id, patch: { milestone_id: String($event) || null } })
                "
                ><option value="">—</option>
                <option v-for="m in milestoneChoices(row.original)" :key="m.id" :value="m.id">
                  {{ milestoneOption(m) }}
                </option></UiSelect
              >
              <UiInput
                v-else-if="cell.column.id === 'due'"
                :model-value="row.original.due_date ?? ''"
                type="date"
                :class="quiet"
                :disabled="!board.can_edit"
                :aria-label="t('Due date')"
                @change="tasks.update.mutate({ id: row.id, patch: { due_date: value($event) || null } })"
              />
              <FieldValueEditor
                v-else-if="fieldById.has(cell.column.id)"
                :key="`${row.id}:${cell.column.id}`"
                :field="fieldById.get(cell.column.id)!"
                :value="fieldValue(row.id, fieldById.get(cell.column.id)!.id)"
                :disabled="!board.can_edit"
                compact
                @change="
                  fieldActions.setValue.mutate({
                    taskId: row.id,
                    fieldId: fieldById.get(cell.column.id)!.id,
                    value: $event,
                  })
                "
              />
              <span v-else-if="cell.column.id === 'created'" class="text-xs text-muted">{{
                formatDate(row.original.created_at, dateStyle)
              }}</span>
              <span v-else class="text-xs tabular-nums">{{ (cell.getValue() as number | undefined) ?? '—' }}</span>
            </td>
          </tr>
        </tbody>
      </table>
      <EmptyState
        v-if="!visible.length"
        :icon="Table2"
        :title="t('No tasks to show')"
        :description="t('Create a task or clear the filters.')"
      />
    </div>
    <div v-if="selected.length" class="absolute inset-x-0 bottom-14 z-(--z-popover) flex justify-center px-3">
      <BulkBar :ids="selected" @clear="selection = {}" />
    </div>
    <footer class="flex flex-wrap items-center gap-2 border-t px-3 py-1.5 text-xs text-muted sm:px-4">
      <span>{{ tp(visible.length, '{count} task', '{count} tasks') }}</span>
      <label class="ml-auto flex items-center gap-1.5"
        >{{ t('Rows') }}
        <select
          :value="pagination.pageSize"
          class="h-6 rounded-sm border border-border-strong bg-surface px-1"
          @change="table.setPageSize(Number(($event.target as HTMLSelectElement).value))"
        >
          <option v-for="size in [25, 50, 100]" :key="size" :value="size">{{ size }}</option>
        </select>
      </label>
      <span class="tabular-nums">{{
        t('Page {page} of {total}', { page: pagination.pageIndex + 1, total: Math.max(table.getPageCount(), 1) })
      }}</span>
      <UiButton
        variant="ghost"
        size="icon-sm"
        :aria-label="t('Previous page')"
        :disabled="!table.getCanPreviousPage()"
        @click="table.previousPage()"
        ><ChevronLeft
      /></UiButton>
      <UiButton
        variant="ghost"
        size="icon-sm"
        :aria-label="t('Next page')"
        :disabled="!table.getCanNextPage()"
        @click="table.nextPage()"
        ><ChevronRight
      /></UiButton>
    </footer>
  </div>
</template>
