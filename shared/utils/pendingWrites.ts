import type { TaskCard } from '#shared/types/models'

/** A local change to one task. Must give the same result however often it is applied. */
export type TaskEdit = (task: TaskCard) => TaskCard

interface Pending {
  /** The newest state the server is known to have. */
  server: TaskCard
  /** Local edits still waiting for the server's answer, oldest first. */
  edits: { id: number; apply: TaskEdit }[]
}

const view = ({ server, edits }: Pending) => edits.reduce((task, edit) => edit.apply(task), server)

/**
 * Keeps what the server has apart from what is still being saved. A task is always shown as the first with the
 * second applied on top, so neither a live event nor a failed request can leave a card somewhere it never was.
 */
export function createPendingWrites() {
  const tasks = new Map<string, Pending>()
  let last = 0

  return {
    /**
     * @param current the tasks as shown right now.
     * @returns a function to call with the outcome; it returns how the affected tasks should now be shown.
     */
    begin(current: TaskCard[], apply: TaskEdit) {
      const id = ++last
      for (const task of current) {
        const pending = tasks.get(task.id)
        if (pending) pending.edits.push({ id, apply })
        else tasks.set(task.id, { server: task, edits: [{ id, apply }] })
      }
      return (saved: boolean) => {
        const shown = new Map<string, TaskCard>()
        for (const { id: taskId } of current) {
          const pending = tasks.get(taskId)
          const index = pending?.edits.findIndex((edit) => edit.id === id) ?? -1
          if (!pending || index < 0) continue
          const [edit] = pending.edits.splice(index, 1)
          if (saved) pending.server = edit!.apply(pending.server)
          shown.set(taskId, view(pending))
          if (!pending.edits.length) tasks.delete(taskId)
        }
        return shown
      }
    },
    /** The server's state of a task that has edits pending, otherwise undefined. */
    server: (taskId: string) => tasks.get(taskId)?.server,
    /** Takes in a task as the server reports it, and returns how it should be shown. Older reports are ignored. */
    receive(task: TaskCard): TaskCard {
      const pending = tasks.get(task.id)
      if (!pending) return task
      if (task.version >= pending.server.version) pending.server = task
      return view(pending)
    },
    clear: () => tasks.clear(),
  }
}

export type PendingWrites = ReturnType<typeof createPendingWrites>
