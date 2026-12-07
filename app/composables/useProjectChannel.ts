import type { RealtimeChannel } from '@supabase/supabase-js'
import { useQueryClient } from '@tanstack/vue-query'
import { useDebounceFn, useIntervalFn } from '@vueuse/core'
import { patchTasks, pendingWrites } from '~/features/tasks/board'
import { channelClosed, closeChannel } from '~/utils/realtime'
import { useBoardSync } from '~/features/tasks/sync'
import type { Board, TaskDetail } from '#shared/types/models'
import { childChange, readTaskEvent, type BoardChange } from '#shared/utils/boardSync'
import { projectReportKeys, queryKeys, writeKey } from '~/features/queryKeys'

let active: { projectId: string; channel: RealtimeChannel } | null = null

export type ProjectTopic = 'fields' | 'approvals' | 'automation' | 'goals'

/** Lets mutations notify peers about changes that database events cannot deliver. */
export function useProjectChannel() {
  /** @param ids the tasks that changed; leave out when peers should reload the whole board. */
  function announce(projectId: string, ids?: string[]) {
    if (active?.projectId === projectId)
      void active.channel.send({ type: 'broadcast', event: 'refresh', payload: { ids } })
  }
  /** For records the database does not broadcast itself, so that peers read them again. */
  function announceChange(projectId: string, topic: ProjectTopic, taskId?: string) {
    if (active?.projectId === projectId)
      void active.channel.send({ type: 'broadcast', event: 'changed', payload: { topic, taskId } })
  }
  return { announce, announceChange }
}

/**
 * One private channel per open project: database changes (filtered by row level security),
 * broadcast refresh hints and presence. Removed when the project is left.
 */
export function useProjectRealtime(projectId: Ref<string>) {
  const db = useDb()
  const client = useQueryClient()
  const userId = useUserId()
  const online = ref<string[]>([])
  const status = ref<'connecting' | 'live' | 'offline'>('connecting')
  let channel: RealtimeChannel | null = null
  let dropped = false
  /** Bumped whenever a connection is wanted or abandoned, so a slow setup cannot subscribe after the page left. */
  let attempt = 0

  const sync = useBoardSync(projectId)
  // While a local write is in flight this does nothing: the write fetches everything queued when it settles.
  const flush = useDebounceFn(
    (id: string) => {
      if (channel && id === projectId.value) void sync.flush(0, id)
    },
    350,
    { maxWait: 2000 },
  )
  function refresh(change: BoardChange, id = projectId.value) {
    sync.queue(change, id)
    void flush(id)
  }

  function onTask(payload: { eventType: string; new: Record<string, unknown> }) {
    const key = queryKeys.board.of(projectId.value)
    const event = readTaskEvent(client.getQueryData<Board>(key), payload.eventType, payload.new, pendingWrites)
    if (event.kind === 'ignore') return
    if (event.kind === 'fetch') {
      // Recurrences and tasks moved here can arrive with values and approvals already attached.
      void rereadTaskExtras(projectId.value)
      return refresh(event.id ? { ids: [event.id] } : { full: true })
    }
    const { card } = event
    patchTasks(client, projectId.value, [card.id], () => card)
    // Finishing or reopening a task changes what it blocks, which only the database can say. While a local
    // write is running, the task panel is refreshed with that write instead of underneath it.
    if (event.completionChanged || client.isMutating({ mutationKey: writeKey(projectId.value) }))
      refresh({ ids: [card.id] })
    else {
      for (const queryKey of projectReportKeys(projectId.value)) void client.invalidateQueries({ queryKey })
      if ((client.getQueryData<TaskDetail>(queryKeys.task.of(card.id))?.version ?? 0) < card.version)
        void client.invalidateQueries({ queryKey: queryKeys.task.of(card.id) })
    }
  }

  function rereadExtras(id: string, topic?: ProjectTopic, taskId?: string) {
    if (!topic || topic === 'fields') void client.invalidateQueries({ queryKey: queryKeys.fields.of(id) })
    if (!topic || topic === 'approvals') {
      void client.invalidateQueries({
        queryKey: taskId ? queryKeys.approvals.task(taskId) : queryKeys.approvals.all,
      })
      if (taskId) void client.invalidateQueries({ queryKey: queryKeys.approvals.project(id) })
      void client.invalidateQueries({ queryKey: queryKeys.approvals.mineAll })
    }
    if (!topic || topic === 'goals') void client.invalidateQueries({ queryKey: queryKeys.projectGoals.of(id) })
    if (topic === 'goals') void client.invalidateQueries({ queryKey: queryKeys.search.all })
    if (!topic || topic === 'automation') void client.invalidateQueries({ queryKey: queryKeys.automation.of(id) })
  }
  const rereadTaskExtras = useDebounceFn(
    (id: string) => {
      if (channel && id === projectId.value) {
        rereadExtras(id, 'fields')
        rereadExtras(id, 'approvals')
      }
    },
    800,
    { maxWait: 4000 },
  )

  async function connect(id: string) {
    const mine = ++attempt
    await disconnect()
    if (mine !== attempt) return
    status.value = 'connecting'
    // A token that cannot be read now is reported by the join itself, which is retried.
    await Promise.all([db.realtime.setAuth().catch(() => {}), channelClosed(`project:${id}`)])
    if (mine !== attempt) return
    const next = db.channel(`project:${id}`, {
      config: { private: true, presence: { key: userId.value ?? 'anonymous' } },
    })
    const current = () => mine === attempt && channel === next && id === projectId.value
    next.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'tasks', filter: `project_id=eq.${id}` },
      (payload) => {
        if (current()) onTask(payload)
      },
    )
    next.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'board_columns', filter: `project_id=eq.${id}` },
      () => {
        if (current()) refresh({ full: true }, id)
      },
    )
    for (const table of ['task_assignees', 'task_labels', 'comments', 'checklist_items']) {
      next.on('postgres_changes', { event: '*', schema: 'public', table, filter: `project_id=eq.${id}` }, (payload) => {
        if (!current()) return
        const row = (payload.eventType === 'DELETE' ? payload.old : payload.new) as { task_id?: unknown }
        refresh(childChange(row), id)
      })
    }
    next.on('broadcast', { event: 'refresh' }, ({ payload }) => {
      if (!current()) return
      const ids = (payload as { ids?: unknown } | undefined)?.ids
      refresh(Array.isArray(ids) && ids.every((x) => typeof x === 'string') ? { ids } : { full: true }, id)
    })
    next.on('broadcast', { event: 'changed' }, ({ payload }) => {
      if (!current()) return
      const { topic, taskId } = (payload ?? {}) as { topic?: unknown; taskId?: unknown }
      if (topic === 'fields' || topic === 'approvals' || topic === 'automation' || topic === 'goals')
        rereadExtras(id, topic, typeof taskId === 'string' ? taskId : undefined)
    })
    next.on('presence', { event: 'sync' }, () => {
      if (!current()) return
      online.value = Object.keys(next.presenceState())
    })
    channel = next
    next.subscribe((state) => {
      if (!current()) return
      if (state === 'SUBSCRIBED') {
        status.value = 'live'
        void next.track({ at: Date.now() })
        // Catch up on anything missed while disconnected.
        if (dropped) {
          refresh({ full: true }, id)
          rereadExtras(id)
        }
        dropped = false
      } else {
        status.value = 'offline'
        dropped = true
      }
    })
    active = { projectId: id, channel: next }
  }

  async function disconnect() {
    if (!channel) return
    const closing = channel
    channel = null
    // Another project may have taken over already; only our own registration is withdrawn.
    if (active?.channel === closing) active = null
    online.value = []
    await closeChannel(db, closing)
  }

  onMounted(() => watch(projectId, (id) => void connect(id), { immediate: true }))
  useIntervalFn(() => {
    if (status.value === 'offline' && navigator.onLine && document.visibilityState === 'visible') {
      refresh({ full: true })
      rereadExtras(projectId.value)
    }
  }, 60_000)
  onBeforeUnmount(() => {
    attempt++
    void disconnect()
  })
  return { online, status }
}
