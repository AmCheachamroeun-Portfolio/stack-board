import type { RealtimeChannel } from '@supabase/supabase-js'
import { useQueryClient } from '@tanstack/vue-query'
import { useDebounceFn } from '@vueuse/core'
import { boardKey, patchTasks, taskDetailKey } from '~/features/tasks/board'
import { useBoardSync, writeKey } from '~/features/tasks/sync'
import type { Board, TaskCard, TaskDetail } from '#shared/types/models'
import { childChange, type BoardChange } from '#shared/utils/boardSync'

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

const CARD_FIELDS = [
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
  'parent_task_id',
  'completed_at',
  'archived_at',
  'version',
  'updated_at',
] as const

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

  const sync = useBoardSync(projectId)
  // While a local write is in flight this does nothing: the write fetches everything queued when it settles.
  const flush = useDebounceFn(() => void sync.flush(), 350, { maxWait: 2000 })
  function refresh(change: BoardChange) {
    sync.queue(change)
    void flush()
  }

  function onTask(payload: { eventType: string; new: Record<string, unknown> }) {
    const row = payload.new as Partial<TaskCard>
    if (!row.id) return refresh({ full: true })
    const known = client.getQueryData<Board>(boardKey(projectId.value))?.tasks.find((t) => t.id === row.id)
    if (payload.eventType !== 'UPDATE' || !known || row.archived_at) return refresh({ ids: [row.id] })
    if ((row.version ?? 0) <= known.version) return // duplicate or out-of-order event
    const completionChanged = !!row.completed_at !== !!known.completed_at
    patchTasks(client, projectId.value, [known.id], (task) => ({
      ...task,
      ...(Object.fromEntries(CARD_FIELDS.map((f) => [f, row[f]])) as Partial<TaskCard>),
    }))
    // Finishing or reopening a task changes what it blocks, which only the database can say. While a local
    // write is running, the task panel is refreshed with that write instead of underneath it.
    if (completionChanged || client.isMutating({ mutationKey: writeKey(projectId.value) })) refresh({ ids: [known.id] })
    else if ((client.getQueryData<TaskDetail>(taskDetailKey(known.id))?.version ?? 0) < (row.version ?? 0))
      void client.invalidateQueries({ queryKey: taskDetailKey(known.id) })
  }

  async function connect(id: string) {
    await disconnect()
    status.value = 'connecting'
    await db.realtime.setAuth()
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
  onBeforeUnmount(() => void disconnect())
  return { online, status }
}
