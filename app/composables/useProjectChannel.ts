import type { RealtimeChannel } from '@supabase/supabase-js'
import { useQueryClient } from '@tanstack/vue-query'
import { useDebounceFn } from '@vueuse/core'
import { boardKey, patchTasks, taskDetailKey } from '~/features/tasks/board'
import type { Board, TaskCard } from '#shared/types/models'

let active: { projectId: string; channel: RealtimeChannel } | null = null

/** Lets mutations notify peers about changes that database events cannot deliver. */
export function useProjectChannel() {
  function announce(projectId: string) {
    if (active?.projectId === projectId) void active.channel.send({ type: 'broadcast', event: 'refresh', payload: {} })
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

  const refresh = useDebounceFn(
    () => {
      // An in-flight local write will refetch when it settles; refetching now would flash stale state.
      if (client.isMutating({ mutationKey: ['task-write', projectId.value] })) return
      void client.invalidateQueries({ queryKey: boardKey(projectId.value) })
      void client.invalidateQueries({ queryKey: ['task'] })
    },
    350,
    { maxWait: 2000 },
  )

  function onTask(payload: { eventType: string; new: Record<string, unknown> }) {
    const row = payload.new as Partial<TaskCard>
    if (payload.eventType !== 'UPDATE') return void refresh()
    const known = client.getQueryData<Board>(boardKey(projectId.value))?.tasks.find((t) => t.id === row.id)
    if (!known || row.archived_at) return void refresh()
    if ((row.version ?? 0) <= known.version) return // duplicate or out-of-order event
    patchTasks(client, projectId.value, [known.id], (task) => ({
      ...task,
      ...(Object.fromEntries(CARD_FIELDS.map((f) => [f, row[f]])) as Partial<TaskCard>),
    }))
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
    for (const table of ['board_columns', 'task_assignees', 'task_labels', 'comments', 'checklist_items']) {
      next.on(
        'postgres_changes',
        { event: '*', schema: 'public', table, filter: `project_id=eq.${id}` },
        () => void refresh(),
      )
    }
    next.on('broadcast', { event: 'refresh' }, () => void refresh())
    next.on('presence', { event: 'sync' }, () => {
      online.value = Object.keys(next.presenceState())
    })
    next.subscribe((state) => {
      if (state === 'SUBSCRIBED') {
        status.value = 'live'
        void next.track({ at: Date.now() })
        if (dropped) void refresh() // catch up on anything missed while disconnected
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
