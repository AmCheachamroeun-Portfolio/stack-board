import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useDebounceFn } from '@vueuse/core'
import type { RealtimeChannel } from '@supabase/supabase-js'
import type { Notification } from '#shared/types/models'
import type { NotificationType } from '#shared/constants'
import { queryKeys } from '~/features/queryKeys'
import { channelClosed, closeChannel } from '~/utils/realtime'

const PAGE = 30
export type InboxFilter = 'all' | 'unread' | 'mentions' | 'assigned'

export function useNotifications(filter: Ref<InboxFilter>) {
  const db = useDb()
  return useInfiniteQuery({
    queryKey: queryKeys.notifications.of(filter),
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      let query = db
        .from('notifications')
        .select('*')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(pageParam, pageParam + PAGE - 1)
      if (filter.value === 'unread') query = query.is('read_at', null)
      const types: Partial<Record<InboxFilter, NotificationType>> = {
        mentions: 'task_mentioned',
        assigned: 'task_assigned',
      }
      const type = types[filter.value]
      if (type) query = query.eq('type', type)
      return (await unwrap(query)) as Notification[]
    },
    getNextPageParam: (last, pages) => (last.length === PAGE ? pages.length * PAGE : undefined),
  })
}

export function useUnreadCount() {
  const db = useDb()
  return useQuery({
    queryKey: queryKeys.unread.of(),
    queryFn: async () => {
      const { count, error } = await db
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .is('read_at', null)
      if (error) throw error
      return count ?? 0
    },
  })
}

export function useMarkRead() {
  const db = useDb()
  const client = useQueryClient()
  return useMutation({
    mutationFn: (v: { id?: string; read: boolean }) => {
      const update = db.from('notifications').update({ read_at: v.read ? new Date().toISOString() : null })
      return check(v.id ? update.eq('id', v.id) : update.is('read_at', null))
    },
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: queryKeys.notifications.all }),
        client.invalidateQueries({ queryKey: queryKeys.unread.all }),
      ]),
  })
}

/** Subscribes to the signed-in user's notifications only. */
export function useNotificationStream() {
  const db = useDb()
  const client = useQueryClient()
  const userId = useUserId()
  let channel: RealtimeChannel | null = null
  let attempt = 0
  async function disconnect() {
    if (!channel) return
    const closing = channel
    channel = null
    await closeChannel(db, closing)
  }
  onMounted(() =>
    watch(
      userId,
      async (id) => {
        const mine = ++attempt
        await disconnect()
        if (!id || mine !== attempt) return
        await channelClosed(`inbox:${id}`)
        if (mine !== attempt) return
        const refresh = useDebounceFn(() => {
          if (mine !== attempt || id !== userId.value) return
          for (const queryKey of [
            queryKeys.notifications.all,
            queryKeys.unread.all,
            queryKeys.myInvitations.all,
            queryKeys.approvals.mineAll,
            queryKeys.reminders.all,
          ]) void client.invalidateQueries({ queryKey })
        }, 300, { maxWait: 1500 })
        let dropped = false
        channel = db.channel(`inbox:${id}`)
        for (const event of ['INSERT', 'UPDATE'] as const) {
          channel.on(
            'postgres_changes',
            { event, schema: 'public', table: 'notifications', filter: `user_id=eq.${id}` },
            refresh,
          )
        }
        channel.subscribe((state) => {
          if (mine !== attempt) return
          if (state === 'SUBSCRIBED') {
            if (dropped) void refresh()
            dropped = false
          } else if (state !== 'CLOSED') dropped = true
        })
      },
      { immediate: true },
    ),
  )
  onBeforeUnmount(() => {
    attempt++
    void disconnect()
  })
}
