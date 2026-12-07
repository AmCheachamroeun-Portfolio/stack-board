import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useDebounceFn } from '@vueuse/core'
import type { RealtimeChannel } from '@supabase/supabase-js'
import type { Notification } from '#shared/types/models'
import type { NotificationType } from '#shared/constants'
import { queryKeys } from '~/features/queryKeys'
import { channelClosed, closeChannel } from '~/utils/realtime'

const PAGE = 30
export type InboxFilter =
  'all' | 'unread' | 'read' | 'mentions' | 'assigned' | 'comments' | 'deadlines' | 'approvals' | 'updates'

const categoryTypes: Partial<Record<InboxFilter, NotificationType[]>> = {
  mentions: ['task_mentioned'],
  assigned: ['task_assigned'],
  comments: ['comment_added'],
  deadlines: ['deadline_upcoming', 'task_overdue', 'task_reminder'],
  approvals: ['approval_requested', 'approval_decided'],
  updates: ['task_updated', 'status_changed', 'sprint_update', 'automation'],
}

type InboxCursor = Pick<Notification, 'created_at' | 'id'>

export function useNotifications(filter: Ref<InboxFilter>) {
  const db = useDb()
  return useInfiniteQuery({
    queryKey: queryKeys.notifications.of(filter),
    initialPageParam: null as InboxCursor | null,
    queryFn: async ({ pageParam }) => {
      let query = db
        .from('notifications')
        .select('*')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(PAGE)
      if (filter.value === 'unread') query = query.is('read_at', null)
      if (filter.value === 'read') query = query.not('read_at', 'is', null)
      const types = categoryTypes[filter.value]
      if (types) query = query.in('type', types)
      if (pageParam) {
        // The cursor uses the database's ISO timestamp and UUID, keeping the full timestamp precision.
        const { created_at: at, id } = pageParam
        query = query.or(`created_at.lt.${at},and(created_at.eq.${at},id.lt.${id})`)
      }
      return (await unwrap(query)) as Notification[]
    },
    getNextPageParam: (last): InboxCursor | undefined => {
      const item = last.at(-1)
      return last.length === PAGE && item ? { created_at: item.created_at, id: item.id } : undefined
    },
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
        const refresh = useDebounceFn(
          () => {
            if (mine !== attempt || id !== userId.value) return
            for (const queryKey of [
              queryKeys.notifications.all,
              queryKeys.unread.all,
              queryKeys.myInvitations.all,
              queryKeys.approvals.mineAll,
              queryKeys.reminders.all,
            ])
              void client.invalidateQueries({ queryKey })
          },
          300,
          { maxWait: 1500 },
        )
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
