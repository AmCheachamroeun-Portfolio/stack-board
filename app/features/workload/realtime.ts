import type { RealtimeChannel } from '@supabase/supabase-js'
import { useQueryClient } from '@tanstack/vue-query'
import { useDebounceFn } from '@vueuse/core'
import type { Workload } from '#shared/types/workload'
import { queryKeys } from '~/features/queryKeys'
import { channelClosed, closeChannel } from '~/utils/realtime'

let active: { workspaceId: string; channel: RealtimeChannel } | null = null

/** Tells others looking at this workspace's capacity that settings or time away changed. */
export function announceCapacity(workspaceId: string) {
  if (active?.workspaceId === workspaceId)
    void active.channel.send({ type: 'broadcast', event: 'refresh', payload: {} })
}

type Change = { eventType: string; new: Record<string, unknown>; old: Record<string, unknown> }

/**
 * Keeps the workload screens current while one is open, over a single private channel per workspace. Nothing
 * is patched in place: relevant changes are gathered for a moment and the one workload read runs again.
 */
export function useWorkloadRealtime(options: {
  workspaceId: Ref<string | undefined>
  /** What is on screen, used to ignore changes elsewhere. */
  data: Ref<Workload | undefined>
  /** False on a project page, whose own channel already follows its tasks. */
  followTasks: boolean
}) {
  const { workspaceId, data, followTasks } = options
  const db = useDb()
  const client = useQueryClient()
  const flush = useDebounceFn(
    () => void client.invalidateQueries({ queryKey: queryKeys.workload.all, refetchType: 'active' }),
    800,
    { maxWait: 4000 },
  )
  // The channel and its policy arrive with the team availability migration. Asking before then only fails.
  const ready = computed(() => (data.value?.holidays ? workspaceId.value : undefined))

  const inScope = (project: unknown) => !!data.value?.projects.some((p) => p.id === project)
  const onScreen = (task: unknown) => !!data.value?.tasks.some((t) => t.id === task)
  function relevant(change: Change, taskColumn: 'id' | 'task_id') {
    // A deletion carries only the primary key, and cannot be filtered by the server.
    if (change.eventType === 'DELETE') return onScreen(change.old[taskColumn])
    return inScope(change.new.project_id) || onScreen(change.new[taskColumn])
  }

  let channel: RealtimeChannel | null = null
  let attempt = 0
  async function disconnect() {
    if (!channel) return
    const closing = channel
    channel = null
    if (active?.channel === closing) active = null
    await closeChannel(db, closing)
  }
  async function connect(id: string | undefined) {
    const mine = ++attempt
    await disconnect()
    if (!id) return
    await Promise.all([db.realtime.setAuth().catch(() => {}), channelClosed(`workspace:${id}`)])
    if (mine !== attempt) return
    let dropped = false
    const next = db.channel(`workspace:${id}`, { config: { private: true } })
    next.on('broadcast', { event: 'refresh' }, () => void flush())
    // Deleted time entries name only themselves, and are rare enough to read again for.
    next.on('postgres_changes', { event: '*', schema: 'public', table: 'time_entries' }, (change: Change) => {
      if (change.eventType === 'DELETE' || inScope(change.new.project_id)) void flush()
    })
    if (followTasks) {
      next.on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, (change: Change) => {
        if (relevant(change, 'id')) void flush()
      })
      next.on('postgres_changes', { event: '*', schema: 'public', table: 'task_assignees' }, (change: Change) => {
        if (relevant(change, 'task_id')) void flush()
      })
    }
    next.subscribe((state) => {
      if (mine !== attempt || channel !== next) return
      if (state === 'SUBSCRIBED') {
        if (dropped) void flush() // catch up on anything missed while disconnected
        dropped = false
      } else dropped = true
    })
    channel = next
    active = { workspaceId: id, channel: next }
  }

  onMounted(() => watch(ready, (id) => void connect(id), { immediate: true }))
  onBeforeUnmount(() => {
    attempt++
    void disconnect()
  })
}
