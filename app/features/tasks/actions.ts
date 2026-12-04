import {
  Archive,
  ArrowDown,
  ArrowUp,
  CircleCheck,
  Copy,
  ExternalLink,
  Flag,
  LayoutTemplate,
  Link2,
  MoveRight,
  Trash2,
  UserPlus,
} from '@lucide/vue'
import { toast } from 'vue-sonner'
import { PRIORITIES } from '#shared/constants'
import type { TaskCard } from '#shared/types/models'
import { byPosition, neighbourTarget } from '#shared/utils/ordering'
import { taskKey } from '#shared/utils/tasks'
import { useProjectContext } from '~/features/projects/context'
import type { MenuItem } from '~/utils/menu'

/** Everything that can be done to a task, shared by cards, rows and the detail panel. */
export function useTaskActions() {
  const { board, tasks } = useProjectContext()
  const panel = useTaskPanel()
  const ui = useUiStore()
  const { confirm } = useConfirm()

  const columnIds = (columnId: string) =>
    board.value.tasks
      .filter((t) => t.column_id === columnId)
      .sort(byPosition)
      .map((t) => t.id)

  function step(task: TaskCard, direction: -1 | 1) {
    const before = neighbourTarget(columnIds(task.column_id), task.id, direction)
    if (before !== undefined) tasks.move.mutate({ id: task.id, columnId: task.column_id, beforeId: before })
  }
  function shift(task: TaskCard, direction: -1 | 1) {
    const index = board.value.columns.findIndex((c) => c.id === task.column_id)
    const target = board.value.columns[index + direction]
    if (target) tasks.move.mutate({ id: task.id, columnId: target.id, beforeId: null })
  }
  function toggleComplete(task: TaskCard) {
    const target = task.completed_at
      ? (board.value.columns.find((c) => c.category === 'unstarted') ??
        board.value.columns.find((c) => c.category !== 'completed'))
      : board.value.columns.find((c) => c.category === 'completed')
    if (target) tasks.move.mutate({ id: task.id, columnId: target.id, beforeId: null })
    else toast.error('Add a column with the “Done” category to complete tasks.')
  }
  async function copyLink(task: TaskCard) {
    await navigator.clipboard.writeText(panel.link(task.id))
    toast.success(`Link to ${taskKey(board.value.project.key, task.number)} copied`)
  }
  function archive(task: TaskCard) {
    tasks.update.mutate(
      { id: task.id, patch: { archived_at: new Date().toISOString() } },
      {
        onSuccess: () =>
          toast('Task archived', {
            action: {
              label: 'Undo',
              onClick: () => tasks.update.mutate({ id: task.id, patch: { archived_at: null } }),
            },
          }),
      },
    )
    if (panel.taskId.value === task.id) void panel.close()
  }
  async function remove(task: TaskCard) {
    const ok = await confirm({
      title: `Delete ${taskKey(board.value.project.key, task.number)}?`,
      description: 'The task, its comments and attachments are permanently removed.',
      confirmLabel: 'Delete task',
      destructive: true,
    })
    if (!ok) return
    if (panel.taskId.value === task.id) await panel.close()
    tasks.remove.mutate(task.id)
  }

  function menu(task: TaskCard, options: { reorder?: boolean } = {}): MenuItem[] {
    const view: MenuItem[] = [
      { label: 'Open', icon: ExternalLink, onSelect: () => void panel.open(task.id) },
      { label: 'Copy link', icon: Link2, onSelect: () => void copyLink(task) },
    ]
    if (!board.value.can_edit) return view
    const siblings = columnIds(task.column_id)
    return [
      ...view,
      { separator: true },
      {
        label: task.completed_at ? 'Reopen' : 'Mark as completed',
        icon: CircleCheck,
        onSelect: () => toggleComplete(task),
      },
      {
        label: 'Move to',
        icon: MoveRight,
        children: board.value.columns.map((c) => ({
          label: c.name,
          color: c.color,
          checked: c.id === task.column_id,
          onSelect: () => {
            if (c.id !== task.column_id) tasks.move.mutate({ id: task.id, columnId: c.id, beforeId: null })
          },
        })),
      },
      ...(options.reorder
        ? [
            {
              label: 'Move up',
              icon: ArrowUp,
              hint: '⌥⇧↑',
              disabled: siblings[0] === task.id,
              onSelect: () => step(task, -1),
            },
            {
              label: 'Move down',
              icon: ArrowDown,
              hint: '⌥⇧↓',
              disabled: siblings.at(-1) === task.id,
              onSelect: () => step(task, 1),
            },
          ]
        : []),
      {
        label: 'Priority',
        icon: Flag,
        children: PRIORITIES.map((p) => ({
          label: p.label,
          checked: task.priority === p.value,
          onSelect: () => tasks.update.mutate({ id: task.id, patch: { priority: p.value } }),
        })),
      },
      {
        label: 'Assign',
        icon: UserPlus,
        children: board.value.members.map((m) => {
          const on = task.assignee_ids.includes(m.user_id)
          return {
            label: m.full_name,
            checked: on,
            onSelect: () => tasks.assign.mutate({ taskId: task.id, id: m.user_id, on: !on }),
          }
        }),
      },
      { separator: true },
      { label: 'Duplicate', icon: Copy, onSelect: () => tasks.duplicate.mutate(task.id) },
      {
        label: 'Save as template…',
        icon: LayoutTemplate,
        onSelect: () => {
          ui.templateSource = { taskId: task.id, title: task.title }
        },
      },
      { label: 'Archive', icon: Archive, onSelect: () => archive(task) },
      ...(board.value.can_manage || task.reporter_id === tasks.userId.value
        ? [{ label: 'Delete', icon: Trash2, danger: true, onSelect: () => void remove(task) }]
        : []),
    ]
  }

  return { menu, step, shift, toggleComplete, archive, remove, copyLink }
}
