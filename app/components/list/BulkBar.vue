<script setup lang="ts">
import { Archive, CircleCheck, Ellipsis, FolderInput, Trash2, X } from '@lucide/vue'
import { toast } from 'vue-sonner'
import { PRIORITIES, TASK_TYPES, type Priority } from '#shared/constants'
import type { BulkChanges } from '#shared/types/bulk'
import { t, tp } from '#shared/utils/i18n'
import { assignableMilestones, milestoneOption } from '#shared/utils/milestones'
import { useProjectContext } from '~/features/projects/context'
import type { MenuItem } from '~/utils/menu'

/** The database changes at most this many tasks in one call. */
const LIMIT = 200

const props = defineProps<{ ids: string[] }>()
const emit = defineEmits<{ clear: [] }>()
const { board, tasks, fields } = useProjectContext()
const ui = useUiStore()
const { confirm } = useConfirm()
const done = computed(() => board.value.columns.find((c) => c.category === 'completed'))
const tooMany = computed(() => props.ids.length > LIMIT)
const busy = computed(() => tasks.bulkEdit.isPending.value)
const locked = computed(() => tooMany.value || busy.value)
const editing = ref(false)

const updated = (count: number) => toast.success(tp(count, 'Updated {count} task', 'Updated {count} tasks'))

async function edit(changes: BulkChanges) {
  if (locked.value) return
  const ids = [...props.ids]
  try {
    await tasks.bulkEdit.mutateAsync({ ids, changes })
  } catch {
    return
  }
  editing.value = false
  if (changes.delete) {
    toast.success(tp(ids.length, 'Deleted {count} task', 'Deleted {count} tasks'))
    emit('clear')
  } else {
    updated(ids.length)
    if (changes.archive) emit('clear')
  }
}
function pick(event: Event, run: (value: string) => void) {
  const select = event.target as HTMLSelectElement
  const value = select.value
  select.value = ''
  if (value) run(value)
}
async function archive() {
  if (
    await confirm({
      title: tp(props.ids.length, 'Archive {count} task?', 'Archive {count} tasks?'),
      description: t('They leave every view but are not deleted.'),
      confirmLabel: t('Archive'),
    })
  )
    await edit({ archive: true })
}
async function remove() {
  if (
    await confirm({
      title: tp(props.ids.length, 'Delete {count} task?', 'Delete {count} tasks?'),
      description: t('The tasks, their comments and attachments are permanently removed. This cannot be undone.'),
      confirmLabel: t('Delete'),
      destructive: true,
      requireText: props.ids.length > 10 ? String(props.ids.length) : undefined,
    })
  )
    await edit({ delete: true })
}
function moveAway() {
  ui.moveSource = {
    ids: [...props.ids],
    label: tp(props.ids.length, 'Move {count} task', 'Move {count} tasks'),
  }
}

const more = computed<MenuItem[]>(() => {
  const { members, labels, milestones, sprints, project } = board.value
  const people = (run: (id: string) => BulkChanges): MenuItem[] =>
    members.map((m) => ({ label: m.full_name, onSelect: () => void edit(run(m.user_id)) }))
  const tags = (run: (id: string) => BulkChanges): MenuItem[] =>
    labels.map((l) => ({ label: l.name, color: l.color, onSelect: () => void edit(run(l.id)) }))
  return [
    {
      label: t('Task type'),
      children: TASK_TYPES.map((item) => ({ label: t(item.label), onSelect: () => void edit({ type: item.value }) })),
    },
    { label: t('Remove assignee'), children: people((id) => ({ assignees_remove: [id] })) },
    { label: t('Remove all assignees'), onSelect: () => void edit({ assignees_clear: true }) },
    { separator: true },
    { label: t('Add label'), disabled: !labels.length, children: tags((id) => ({ labels_add: [id] })) },
    { label: t('Remove label'), disabled: !labels.length, children: tags((id) => ({ labels_remove: [id] })) },
    ...(milestones?.length
      ? [
          {
            label: t('Milestone'),
            children: [
              { label: t('No milestone'), onSelect: () => void edit({ milestone: null }) },
              ...assignableMilestones(milestones).map((m) => ({
                label: milestoneOption(m),
                onSelect: () => void edit({ milestone: m.id }),
              })),
            ],
          },
        ]
      : []),
    ...(project.sprints_enabled
      ? [
          {
            label: t('Sprint'),
            children: [
              { label: t('Backlog'), onSelect: () => void edit({ sprint: null }) },
              ...sprints
                .filter((s) => s.status !== 'completed')
                .map((s) => ({ label: s.name, onSelect: () => void edit({ sprint: s.id }) })),
            ],
          },
        ]
      : []),
    { separator: true },
    {
      label: fields.value.fields.length ? t('Set due date or custom field…') : t('Set due date…'),
      onSelect: () => {
        editing.value = true
      },
    },
  ]
})
const select = 'h-7 rounded-md border border-border-strong bg-surface px-2 text-xs disabled:opacity-50'
</script>

<template>
  <div
    class="glass-float flex max-w-full flex-wrap items-center gap-2 rounded-xl px-3 py-2"
    role="toolbar"
    :aria-label="t('Bulk actions')"
    :aria-busy="busy"
  >
    <span class="text-xs font-semibold tabular-nums" role="status">{{
      t('{count} selected', { count: ids.length })
    }}</span>
    <span v-if="tooMany" class="text-xs text-warning">{{
      t('Select {count} or fewer to change them.', { count: LIMIT })
    }}</span>
    <select
      :class="select"
      :disabled="locked"
      :aria-label="t('Move selected to')"
      @change="pick($event, (v) => void edit({ column: v }))"
    >
      <option value="">{{ t('Status…') }}</option>
      <option v-for="c in board.columns" :key="c.id" :value="c.id">{{ c.name }}</option>
    </select>
    <select
      :class="select"
      :disabled="locked"
      :aria-label="t('Set priority of selected')"
      @change="pick($event, (v) => void edit({ priority: v as Priority }))"
    >
      <option value="">{{ t('Priority…') }}</option>
      <option v-for="p in PRIORITIES" :key="p.value" :value="p.value">{{ t(p.label) }}</option>
    </select>
    <select
      :class="select"
      :disabled="locked"
      :aria-label="t('Assign selected to')"
      @change="pick($event, (v) => void edit({ assignees_add: [v] }))"
    >
      <option value="">{{ t('Assign…') }}</option>
      <option v-for="m in board.members" :key="m.user_id" :value="m.user_id">{{ m.full_name }}</option>
    </select>
    <ActionMenu :items="more" :disabled="locked">
      <UiButton size="sm" variant="ghost" :disabled="locked"><Ellipsis />{{ t('More') }}</UiButton>
    </ActionMenu>
    <UiButton v-if="done" size="sm" variant="ghost" :disabled="locked" @click="edit({ column: done.id })"
      ><CircleCheck />{{ t('Complete') }}</UiButton
    >
    <UiButton size="sm" variant="ghost" :disabled="locked" @click="moveAway"><FolderInput />{{ t('Move…') }}</UiButton>
    <UiButton size="sm" variant="ghost" :disabled="locked" @click="archive"><Archive />{{ t('Archive') }}</UiButton>
    <UiButton size="sm" variant="ghost" class="text-destructive" :disabled="locked" @click="remove"
      ><Trash2 />{{ t('Delete') }}</UiButton
    >
    <UiButton size="icon-sm" variant="ghost" :aria-label="t('Clear selection')" @click="emit('clear')"><X /></UiButton>
    <BulkValueDialog
      v-if="editing"
      :count="ids.length"
      :saving="tasks.bulkEdit.isPending.value"
      @apply="edit"
      @close="editing = false"
    />
  </div>
</template>
