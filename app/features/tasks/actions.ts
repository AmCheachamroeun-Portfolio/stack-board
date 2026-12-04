import {
  Archive,
  ArrowDown,
  ArrowUp,
  CircleCheck,
  Copy,
  ExternalLink,
  Flag,
  FolderInput,
  LayoutTemplate,
  Link2,
  MoveRight,
  Trash2,
  UserPlus,
} from '@lucide/vue'
import { toast } from 'vue-sonner'
import { PRIORITIES } from '#shared/constants'
import type { TaskCard } from '#shared/types/models'
import { t } from '#shared/utils/i18n'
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

  function step(task: TaskCard, direction: -1 | 1, siblingIds?: string[]) {
    const before = neighbourTarget(siblingIds ?? columnIds(task.column_id), task.id, direction)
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
    else toast.error(t('Add a column with the “Done” category to complete tasks.'))
  }
  async function copyLink(task: TaskCard) {
    await navigator.clipboard.writeText(panel.link(task.id))
    toast.success(t('Link to {key} copied', { key: taskKey(board.value.project.key, task.number) }))
  }
  function archive(task: TaskCard) {
    tasks.update.mutate(
      { id: task.id, patch: { archived_at: new Date().toISOString() } },
      {
        onSuccess: () =>
          toast(t('Task archived'), {
            action: {
              label: t('Undo'),
              onClick: () => tasks.update.mutate({ id: task.id, patch: { archived_at: null } }),
            },
          }),
      },
    )
    if (panel.taskId.value === task.id) void panel.close()
  }
  async function remove(task: TaskCard) {
    const ok = await confirm({
      title: t('Delete {name}?', { name: taskKey(board.value.project.key, task.number) }),
      description: t('The task, its comments and attachments are permanently removed.'),
      confirmLabel: t('Delete task'),
      destructive: true,
    })
    if (!ok) return
    if (panel.taskId.value === task.id) await panel.close()
    tasks.remove.mutate(task.id)
  }

  function menu(task: TaskCard, options: { reorder?: boolean; siblingIds?: string[] } = {}): MenuItem[] {
    const view: MenuItem[] = [
      { label: t('Open'), icon: ExternalLink, onSelect: () => void panel.open(task.id) },
      { label: t('Copy link'), icon: Link2, onSelect: () => void copyLink(task) },
    ]
    if (!board.value.can_edit) return view
    const siblings = options.siblingIds ?? columnIds(task.column_id)
    return [
      ...view,
      { separator: true },
      {
        label: task.completed_at ? t('Reopen') : t('Mark as completed'),
        icon: CircleCheck,
        onSelect: () => toggleComplete(task),
      },
      {
        label: t('Move to'),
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
              label: t('Move up'),
              icon: ArrowUp,
              hint: '⌥⇧↑',
              disabled: siblings[0] === task.id,
              onSelect: () => step(task, -1, siblings),
            },
            {
              label: t('Move down'),
              icon: ArrowDown,
              hint: '⌥⇧↓',
              disabled: siblings.at(-1) === task.id,
              onSelect: () => step(task, 1, siblings),
            },
          ]
        : []),
      {
        label: t('Priority'),
        icon: Flag,
        children: PRIORITIES.map((p) => ({
          label: t(p.label),
          checked: task.priority === p.value,
          onSelect: () => tasks.update.mutate({ id: task.id, patch: { priority: p.value } }),
        })),
      },
      {
        label: t('Assign'),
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
      { label: t('Duplicate'), icon: Copy, onSelect: () => tasks.duplicate.mutate(task.id) },
      {
        label: t('Save as template…'),
        icon: LayoutTemplate,
        onSelect: () => {
          ui.templateSource = { taskId: task.id, title: task.title }
        },
      },
      {
        label: t('Move to project…'),
        icon: FolderInput,
        onSelect: () => {
          ui.moveSource = {
            ids: [task.id],
            label: t('Move {key} to another project', { key: taskKey(board.value.project.key, task.number) }),
          }
        },
      },
      { label: t('Archive'), icon: Archive, onSelect: () => archive(task) },
      ...(board.value.can_manage || task.reporter_id === tasks.userId.value
        ? [{ label: t('Delete'), icon: Trash2, danger: true, onSelect: () => void remove(task) }]
        : []),
    ]
  }

  return { menu, step, shift, toggleComplete, archive, remove, copyLink }
}
