import type { Board, TaskCard } from '#shared/types/models'
import type { PendingWrites } from './pendingWrites'

/** What get_task_cards returns. An id that was requested but has no card is gone from the board. */
export interface CardRefresh {
  requested: string[]
  cards: TaskCard[]
  positions: { id: string; position: number }[]
}

/** What needs fetching after a change: some cards, a column's ordering, or the whole board. */
export interface BoardChange {
  ids?: string[]
  column?: string
  full?: boolean
}

export function mergeCards(board: Board, refresh: CardRefresh): Board {
  const incoming = new Map(refresh.cards.map((card) => [card.id, card]))
  const gone = new Set(refresh.requested.filter((id) => !incoming.has(id)))
  const positions = new Map(refresh.positions.map((p) => [p.id, p.position]))
  const tasks = board.tasks
    .filter((task) => !gone.has(task.id))
    .map((task) => {
      const next = incoming.get(task.id)
      incoming.delete(task.id)
      // A response that was overtaken by a newer realtime update must not roll the card back.
      return next && next.version >= task.version ? next : task
    })
  tasks.push(...incoming.values())
  return {
    ...board,
    tasks: tasks
      .map((task) => {
        const position = positions.get(task.id)
        return position === undefined || position === task.position ? task : { ...task, position }
      })
      .sort((a, b) => a.position - b.position || (a.id < b.id ? -1 : 1)),
  }
}

const EVENT_FIELDS = [
  'title',
  'column_id',
  'position',
  'priority',
  'type',
  'reporter_id',
  'start_date',
  'due_date',
  'estimate_hours',
  'story_points',
  'sprint_id',
  'milestone_id',
  'parent_task_id',
  'completed_at',
  'archived_at',
  'version',
  'updated_at',
] as const

/** What to do with a change event for a task row. */
export type TaskEvent =
  /** A repeat, or older than what is already known. */
  | { kind: 'ignore' }
  /** The event cannot be applied by itself: fetch that card, or the whole board when no id is given. */
  | { kind: 'fetch'; id?: string }
  | { kind: 'apply'; card: TaskCard; completionChanged: boolean }

export function readTaskEvent(
  board: Board | undefined,
  type: string,
  row: Partial<TaskCard>,
  writes: PendingWrites,
): TaskEvent {
  if (!row.id) return { kind: 'fetch' }
  const shown = board?.tasks.find((task) => task.id === row.id)
  if (type !== 'UPDATE' || !shown || row.archived_at) return { kind: 'fetch', id: row.id }
  const known = writes.server(row.id) ?? shown
  if ((row.version ?? 0) <= known.version) return { kind: 'ignore' }
  const changed = Object.fromEntries(EVENT_FIELDS.filter((f) => f in row).map((f) => [f, row[f]])) as Partial<TaskCard>
  const server = { ...known, ...changed }
  return {
    kind: 'apply',
    // Edits still being saved stay on top, so the echo of one move cannot undo the next.
    card: writes.receive(server),
    completionChanged: !!server.completed_at !== !!known.completed_at,
  }
}

/** The smallest refresh that covers a change to one of a project's child tables. */
export function childChange(row: { task_id?: unknown } | undefined): BoardChange {
  // Delete events carry only the primary key, which for some tables does not say which task was affected.
  return typeof row?.task_id === 'string' ? { ids: [row.task_id] } : { full: true }
}
