import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useIntervalFn } from '@vueuse/core'
import type { ActiveTimer, MyTimeEntry, MyTimeReport, ProjectTime, TaskTime } from '#shared/types/time'
import { elapsedSeconds, totalByDay, totalByProject } from '#shared/utils/time'
import { queryKeys } from '~/features/queryKeys'
import { useWorkspace } from '~/features/workspaces/queries'

const CHANNEL = 'stackboard-time'

/** Other tabs of this browser re-read at once. Other devices re-read when their window gets focus again. */
function tellOtherTabs() {
  if (typeof BroadcastChannel === 'undefined') return
  const channel = new BroadcastChannel(CHANNEL)
  channel.postMessage('changed')
  channel.close()
}

export function useActiveTimer() {
  const db = useDb()
  const userId = useUserId()
  return useQuery({
    queryKey: queryKeys.time.active(userId),
    queryFn: async () => {
      const result = (await unwrap(db.rpc('get_active_timer'))) as unknown as {
        server_now: string
        timer: ActiveTimer | null
      }
      // How far this device's clock is from the server's, so the elapsed time is right even when it is not.
      return { timer: result.timer, offset: Date.parse(result.server_now) - Date.now() }
    },
    enabled: () => !!userId.value,
    staleTime: 30_000,
    refetchOnWindowFocus: 'always',
  })
}

/** Keeps this tab's figures in step with changes made in other tabs. Called once, by the app shell. */
export function useTimeSync() {
  const client = useQueryClient()
  if (typeof BroadcastChannel === 'undefined') return
  // A listener rather than a ref: every message counts, although each one says the same thing.
  const channel = new BroadcastChannel(CHANNEL)
  channel.onmessage = () => void client.invalidateQueries({ queryKey: queryKeys.time.all })
  onScopeDispose(() => channel.close())
}

/** Seconds on the running timer. Ticks locally; nothing is sent or fetched while it counts. */
export function useElapsed() {
  const active = useActiveTimer()
  const now = ref(Date.now())
  const ticking = useIntervalFn(() => (now.value = Date.now()), 1000, { immediate: false })
  const timer = computed(() => active.data.value?.timer ?? null)
  watch(
    () => !!timer.value,
    (running) => {
      now.value = Date.now()
      if (running) ticking.resume()
      else ticking.pause()
    },
    { immediate: true },
  )
  const seconds = computed(() =>
    timer.value ? elapsedSeconds(timer.value.started_at, now.value, active.data.value!.offset) : 0,
  )
  return { active, timer, seconds }
}

function useTimeChange<V>(mutationFn: (variables: V) => Promise<unknown>) {
  const client = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: tellOtherTabs,
    // Also after a failure: another tab may have changed what this one believed.
    onSettled: () => client.invalidateQueries({ queryKey: queryKeys.time.all }),
  })
}

export function useTimerActions() {
  const db = useDb()
  return {
    start: useTimeChange((taskId: string) =>
      unwrap(db.rpc('start_timer', { p_task: taskId, p_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone })),
    ),
    stop: useTimeChange((entryId: string) => unwrap(db.rpc('stop_timer', { p_entry: entryId }))),
  }
}

export interface EntryInput {
  work_date: string
  duration_seconds: number
  description: string
}

export function useTimeEntryActions() {
  const db = useDb()
  return {
    add: useTimeChange((v: EntryInput & { task_id: string; project_id: string }) =>
      check(db.from('time_entries').insert(v)),
    ),
    update: useTimeChange((v: Partial<EntryInput> & { id: string }) => {
      const { id, ...patch } = v
      return affected(db.from('time_entries').update(patch).eq('id', id).select('id'))
    }),
    remove: useTimeChange((id: string) => affected(db.from('time_entries').delete().eq('id', id).select('id'))),
  }
}

export function useTaskTime(taskId: Ref<string>) {
  const db = useDb()
  return useQuery({
    queryKey: queryKeys.time.task(taskId),
    queryFn: async () => (await unwrap(db.rpc('get_task_time', { p_task: taskId.value }))) as unknown as TaskTime,
    staleTime: 30_000,
  })
}

export function useMyTime(from: Ref<string>, to: Ref<string>) {
  const db = useDb()
  const { id } = useWorkspace()
  return useQuery({
    queryKey: queryKeys.time.mine(id, from, to),
    queryFn: async (): Promise<MyTimeReport> => {
      const args = { p_workspace: id.value!, p_from: from.value, p_to: to.value }
      const { data, error } = await db.rpc('get_my_time_report', { ...args })
      if (!error) return data as unknown as MyTimeReport
      if (error.code !== 'PGRST202') throw error
      const entries = (await unwrap(db.rpc('get_my_time', { ...args }))) as unknown as MyTimeEntry[]
      const running = entries.find((entry) => entry.duration_seconds === null)
      return {
        entries,
        entry_count: null,
        running_day: running?.work_date ?? null,
        running_id: running?.id ?? null,
        days: totalByDay(entries),
        projects: totalByProject(entries),
      }
    },
    enabled: () => !!id.value,
    staleTime: 30_000,
  })
}

export function useProjectTime(projectId: Ref<string>, from: Ref<string | null>) {
  const db = useDb()
  return useQuery({
    queryKey: queryKeys.time.project(projectId, from),
    queryFn: async () =>
      (await unwrap(
        db.rpc('get_project_time', { p_project: projectId.value, p_from: from.value ?? undefined }),
      )) as unknown as ProjectTime,
    placeholderData: (previous, query) => (query?.queryKey[2] === projectId.value ? previous : undefined),
    staleTime: 30_000,
  })
}
