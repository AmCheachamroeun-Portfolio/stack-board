import type { Board, TaskCard } from '#shared/types/models'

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

/** The smallest refresh that covers a change to one of a project's child tables. */
export function childChange(row: { task_id?: unknown } | undefined): BoardChange {
  // Delete events carry only the primary key, which for some tables does not say which task was affected.
  return typeof row?.task_id === 'string' ? { ids: [row.task_id] } : { full: true }
}
