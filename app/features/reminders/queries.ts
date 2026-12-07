import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useEventListener, useIntervalFn } from '@vueuse/core'
import type { MyReminder, ReminderInput } from '#shared/types/reminders'
import { queryKeys } from '~/features/queryKeys'

const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

/** The signed-in person's own reminders on one task. Nobody else can read them. */
export function useTaskReminders(taskId: Ref<string>) {
  const db = useDb()
  const userId = useUserId()
  return useQuery({
    queryKey: computed(() => queryKeys.reminders.task(taskId.value)),
    queryFn: () =>
      unwrap(
        db
          .from('task_reminders')
          .select('id, kind, remind_at, days_before, at_time, timezone, note, delivered_at, created_at')
          .eq('task_id', taskId.value)
          .eq('user_id', userId.value!)
          .order('remind_at', { nullsFirst: false }),
      ),
    enabled: () => !!userId.value,
  })
}

export function useMyReminders(workspaceId: Ref<string | null | undefined>) {
  const db = useDb()
  return useQuery({
    queryKey: computed(() => queryKeys.reminders.mine(workspaceId.value)),
    queryFn: async () =>
      (await unwrap(db.rpc('get_my_reminders', { p_workspace: workspaceId.value! }))) as unknown as MyReminder[],
    enabled: () => !!workspaceId.value,
  })
}

export function useReminderActions(taskId: Ref<string>) {
  const db = useDb()
  const client = useQueryClient()
  const refresh = () => client.invalidateQueries({ queryKey: queryKeys.reminders.all })
  return {
    save: useMutation({
      mutationFn: (v: ReminderInput) =>
        unwrap(
          db.rpc('set_task_reminder', {
            p_task: taskId.value,
            p_kind: v.kind,
            p_at: v.at,
            p_days_before: v.daysBefore,
            p_time: v.time,
            // Days and clock times mean what they meant where they were chosen.
            p_timezone: v.timezone ?? zone(),
            p_note: v.note,
            p_id: v.id,
          }),
        ),
      onSettled: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: string) => affected(db.from('task_reminders').delete().eq('id', id).select('id')),
      onSettled: refresh,
    }),
  }
}

/**
 * Asks for the person's own due reminders while the app is open and visible. The database's scheduled job sends
 * them too; whichever comes first wins, and neither can send one twice.
 */
export function useReminderDelivery() {
  const db = useDb()
  const client = useQueryClient()
  const userId = useUserId()
  let unavailable = false
  let running = false

  async function deliver() {
    if (unavailable || running || !userId.value || document.visibilityState !== 'visible' || !navigator.onLine) return
    running = true
    try {
      const { data, error } = await db.rpc('deliver_my_reminders')
      // A database without reminders is not asked again until the next visit.
      if (error) unavailable = isMissingFeature(error)
      else if (data) {
        for (const queryKey of [queryKeys.reminders.all, queryKeys.notifications.all, queryKeys.unread.all])
          void client.invalidateQueries({ queryKey })
      }
    } finally {
      running = false
    }
  }

  useIntervalFn(() => void deliver(), 60_000)
  onMounted(() => {
    watch(userId, () => void deliver(), { immediate: true })
    useEventListener(document, 'visibilitychange', () => void deliver())
  })
}
