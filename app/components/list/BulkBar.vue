<script setup lang="ts">
import { Archive, CircleCheck, X } from '@lucide/vue'
import { toast } from 'vue-sonner'
import { PRIORITIES, type Priority } from '#shared/constants'
import { assignableMilestones, milestoneOption } from '#shared/utils/milestones'
import { useProjectContext } from '~/features/projects/context'

const props = defineProps<{ ids: string[] }>()
const emit = defineEmits<{ clear: [] }>()
const { board, tasks } = useProjectContext()
const { confirm } = useConfirm()
const milestones = computed(() => assignableMilestones(board.value.milestones))
const done = computed(() => board.value.columns.find((c) => c.category === 'completed'))

async function apply(change: Omit<Parameters<typeof tasks.bulk.mutateAsync>[0], 'ids'>, keep = true) {
  const count = props.ids.length
  await tasks.bulk.mutateAsync({ ids: props.ids, ...change })
  toast.success(`Updated ${count} task${count === 1 ? '' : 's'}`)
  if (!keep) emit('clear')
}
function pick(event: Event, change: (value: string) => Parameters<typeof apply>[0]) {
  const select = event.target as HTMLSelectElement
  const value = select.value
  select.value = ''
  if (value) void apply(change(value))
}
async function archive() {
  if (
    await confirm({
      title: `Archive ${props.ids.length} tasks?`,
      description: 'They leave every view but are not deleted.',
      confirmLabel: 'Archive',
    })
  )
    await apply({ archive: true }, false)
}
const select = 'h-7 rounded-md border border-border-strong bg-surface px-2 text-xs'
</script>

<template>
  <div
    class="glass-float flex flex-wrap items-center gap-2 rounded-xl px-3 py-2"
    role="toolbar"
    aria-label="Bulk actions"
  >
    <span class="text-xs font-semibold tabular-nums" role="status">{{ ids.length }} selected</span>
    <select :class="select" aria-label="Move selected to" @change="pick($event, (v) => ({ columnId: v }))">
      <option value="">Status…</option>
      <option v-for="c in board.columns" :key="c.id" :value="c.id">{{ c.name }}</option>
    </select>
    <select
      :class="select"
      aria-label="Set priority of selected"
      @change="pick($event, (v) => ({ priority: v as Priority }))"
    >
      <option value="">Priority…</option>
      <option v-for="p in PRIORITIES" :key="p.value" :value="p.value">{{ p.label }}</option>
    </select>
    <select :class="select" aria-label="Assign selected to" @change="pick($event, (v) => ({ assignee: v }))">
      <option value="">Assign…</option>
      <option v-for="m in board.members" :key="m.user_id" :value="m.user_id">{{ m.full_name }}</option>
    </select>
    <select
      v-if="board.project.sprints_enabled"
      :class="select"
      aria-label="Move selected to sprint"
      @change="pick($event, (v) => ({ sprint: v === 'backlog' ? null : v }))"
    >
      <option value="">Sprint…</option>
      <option value="backlog">Backlog</option>
      <option v-for="s in board.sprints.filter((x) => x.status !== 'completed')" :key="s.id" :value="s.id">
        {{ s.name }}
      </option>
    </select>
    <select
      v-if="board.milestones?.length"
      :class="select"
      aria-label="Set milestone of selected"
      @change="pick($event, (v) => ({ milestone: v === 'none' ? null : v }))"
    >
      <option value="">Milestone…</option>
      <option value="none">No milestone</option>
      <option v-for="m in milestones" :key="m.id" :value="m.id">{{ milestoneOption(m) }}</option>
    </select>
    <UiButton v-if="done" size="sm" variant="ghost" @click="apply({ columnId: done.id })"
      ><CircleCheck />Complete</UiButton
    >
    <UiButton size="sm" variant="ghost" @click="archive"><Archive />Archive</UiButton>
    <UiButton size="icon-sm" variant="ghost" aria-label="Clear selection" @click="emit('clear')"><X /></UiButton>
  </div>
</template>
