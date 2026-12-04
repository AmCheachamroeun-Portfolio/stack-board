import type { RealtimeChannel } from '@supabase/supabase-js'
import { useQueryClient } from '@tanstack/vue-query'
import { useDebounceFn } from '@vueuse/core'
import { patchTasks, pendingWrites } from '~/features/tasks/board'
import { useBoardSync } from '~/features/tasks/sync'
import type { Board, TaskDetail } from '#shared/types/models'
import { childChange, readTaskEvent, type BoardChange } from '#shared/utils/boardSync'
import { queryKeys, writeKey } from '~/features/queryKeys'

let active: { projectId: string; channel: RealtimeChannel } | null = null

/** Lets mutations notify peers about changes that database events cannot deliver. */
export function useProjectChannel() {
  /** @param ids the tasks that changed; leave out when peers should reload the whole board. */
  function announce(projectId: string, ids?: string[]) {
    if (active?.projectId === projectId)
      void active.channel.send({ type: 'broadcast', event: 'refresh', payload: { ids } })
  }
  return { announce }
}

/**
 * One private channel per open project: database changes (filtered by row level security),
 * broadcast refresh hints and presence. Removed when the project is left.
 */
export function useProjectRealtime(projectId: Ref<string>) {
  const db = useDb()
  const client = useQueryClient()
  const userId = useUserId()
  const online = useState<string[]>('presence', () => [])
  const status = useState<'connecting' | 'live' | 'offline'>('realtime', () => 'connecting')
  let channel: RealtimeChannel | null = null
  let dropped = false
  /** Bumped whenever a connection is wanted or abandoned, so a slow setup cannot subscribe after the page left. */
  let attempt = 0

  const sync = useBoardSync(projectId)
  // While a local write is in flight this does nothing: the write fetches everything queued when it settles.
  const flush = useDebounceFn(() => void sync.flush(), 350, { maxWait: 2000 })
  function refresh(change: BoardChange) {
    sync.queue(change)
    void flush()
  }

  function onTask(payload: { eventType: string; new: Record<string, unknown> }) {
    const key = queryKeys.board.of(projectId.value)
    const event = readTaskEvent(client.getQueryData<Board>(key), payload.eventType, payload.new, pendingWrites)
    if (event.kind === 'ignore') return
    if (event.kind === 'fetch') return refresh(event.id ? { ids: [event.id] } : { full: true })
    const { card } = event
    patchTasks(client, projectId.value, [card.id], () => card)
    // Finishing or reopening a task changes what it blocks, which only the database can say. While a local
    // write is running, the task panel is refreshed with that write instead of underneath it.
    if (event.completionChanged || client.isMutating({ mutationKey: writeKey(projectId.value) }))
      refresh({ ids: [card.id] })
    else if ((client.getQueryData<TaskDetail>(queryKeys.task.of(card.id))?.version ?? 0) < card.version)
      void client.invalidateQueries({ queryKey: queryKeys.task.of(card.id) })
  }

  async function connect(id: string) {
    const mine = ++attempt
    await disconnect()
    status.value = 'connecting'
    await db.realtime.setAuth()
    if (mine !== attempt) return
    const next = db.channel(`project:${id}`, {
      config: { private: true, presence: { key: userId.value ?? 'anonymous' } },
    })
    next.on('postgres_changes', { event: '*', schema: 'public', table: 'tasks', filter: `project_id=eq.${id}` }, onTask)
    next.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'board_columns', filter: `project_id=eq.${id}` },
      () => refresh({ full: true }),
    )
    for (const table of ['task_assignees', 'task_labels', 'comments', 'checklist_items']) {
      next.on('postgres_changes', { event: '*', schema: 'public', table, filter: `project_id=eq.${id}` }, (payload) =>
        refresh(childChange((payload.eventType === 'DELETE' ? payload.old : payload.new) as { task_id?: unknown })),
      )
    }
    next.on('broadcast', { event: 'refresh' }, ({ payload }) => {
      const ids = (payload as { ids?: unknown } | undefined)?.ids
      refresh(Array.isArray(ids) && ids.every((x) => typeof x === 'string') ? { ids } : { full: true })
    })
    next.on('presence', { event: 'sync' }, () => {
      online.value = Object.keys(next.presenceState())
    })
    next.subscribe((state) => {
      if (state === 'SUBSCRIBED') {
        status.value = 'live'
        void next.track({ at: Date.now() })
        if (dropped) refresh({ full: true }) // catch up on anything missed while disconnected
        dropped = false
      } else if (state !== 'CLOSED' || channel === next) {
        status.value = 'offline'
        dropped = true
      }
    })
    channel = next
    active = { projectId: id, channel: next }
  }

  async function disconnect() {
    if (!channel) return
    const closing = channel
    channel = null
    active = null
    online.value = []
    await db.removeChannel(closing)
  }

  onMounted(() => watch(projectId, (id) => void connect(id), { immediate: true }))
  onBeforeUnmount(() => {
    attempt++
    void disconnect()
  })
  return { online, status }
}
