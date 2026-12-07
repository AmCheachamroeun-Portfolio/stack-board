import { useQueryClient } from '@tanstack/vue-query'
import type { Board } from '#shared/types/models'
import { mergeCards, type BoardChange, type CardRefresh } from '#shared/utils/boardSync'
import { projectReportKeys, queryKeys, writeKey } from '~/features/queryKeys'

interface Pending {
  ids: Set<string>
  columns: Set<string>
  full: boolean
  /** Counts local writes, so a response that raced with one is not merged over it. */
  epoch: number
}

const queues = new Map<string, Pending>()
/** Remembered for the session, so an un-migrated database is not asked again after every write. */
let unsupported = false
/** Beyond this many changed cards one board request is cheaper than the targeted one. */
const FULL_AT = 40

/**
 * Collects what has changed on a board, from local writes and from other people, and fetches only that.
 * Nothing is fetched while local writes are still queued.
 */
export function useBoardSync(projectId: Ref<string>) {
  const db = useDb()
  const client = useQueryClient()

  function entry(id: string) {
    let pending = queues.get(id)
    if (!pending) queues.set(id, (pending = { ids: new Set(), columns: new Set(), full: false, epoch: 0 }))
    return pending
  }

  function queue(change: BoardChange, id = projectId.value) {
    const pending = entry(id)
    change.ids?.forEach((task) => pending.ids.add(task))
    if (change.column) pending.columns.add(change.column)
    if (change.full) pending.full = true
  }

  /** @param own how many in-flight writes belong to the caller (1 while a mutation is settling). */
  async function flush(own = 0, id = projectId.value): Promise<void> {
    if (client.isMutating({ mutationKey: writeKey(id) }) > own) {
      // Two writes settling in the same tick can each see the other as pending, so look once more afterwards.
      if (own) setTimeout(() => void flush(0, id))
      return
    }
    const pending = entry(id)
    if (!pending.ids.size && !pending.columns.size && !pending.full) return
    const ids = [...pending.ids]
    const columns = [...pending.columns]
    const reload = pending.full
    const full = reload || unsupported || columns.length > 1 || ids.length > FULL_AT
    pending.ids.clear()
    pending.columns.clear()
    pending.full = false

    const key = queryKeys.board.of(id)
    // The dependency list is only fetched again if a screen is showing it.
    const related = [
      ...projectReportKeys(id),
      ...(reload || !ids.length ? [queryKeys.task.all] : ids.map((task) => queryKeys.task.of(task))),
      queryKeys.dependencies.of(id),
      queryKeys.projectFiles.of(id),
      queryKeys.projectGoals.of(id),
      ...(reload || !ids.length
        ? [queryKeys.taskRecurrence.all]
        : ids.map((task) => queryKeys.taskRecurrence.of(task))),
      ...(reload || !ids.length
        ? [queryKeys.taskRelationships.all]
        : ids.map((task) => queryKeys.taskRelationships.of(task))),
    ]
    const details = Promise.all(related.map((queryKey) => client.invalidateQueries({ queryKey })))
    // Estimates, dates and assignees all move planned hours. Only a workload view on screen reads again.
    void client.invalidateQueries({ queryKey: queryKeys.workload.all, refetchType: 'active' })
    const everything = () => Promise.all([client.invalidateQueries({ queryKey: key }), details])
    // With nothing cached, or a full load already running, a targeted merge has nothing sound to merge into.
    if (full || !client.getQueryData(key) || client.isFetching({ queryKey: key })) return void (await everything())

    const epoch = pending.epoch
    const { data, error } = await db.rpc('get_task_cards', { p_project: id, p_ids: ids, p_column: columns[0] })
    if (error) {
      // PGRST202: the database has not received the get_task_cards migration yet.
      unsupported ||= error.code === 'PGRST202'
      return void (await everything())
    }
    if (pending.epoch !== epoch) {
      queue({ ids, column: columns[0] }, id)
      return flush(own, id)
    }
    client.setQueryData<Board>(key, (board) => board && mergeCards(board, data as unknown as CardRefresh))
    await details
  }

  /** Call before an optimistic write cancels board requests. */
  function touch() {
    const pending = entry(projectId.value)
    pending.epoch++
    // A full load about to be cancelled still has to happen once the write settles.
    const state = client.getQueryState(queryKeys.board.of(projectId.value))
    if (state?.fetchStatus === 'fetching' && state.data !== undefined) pending.full = true
  }

  return { queue, flush, touch }
}
