import type { H3Event } from 'h3'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '#shared/types/database.types'
import type { Notification } from '#shared/types/models'
import { describeNotification, notificationPath } from '#shared/utils/notifications'

type Admin = SupabaseClient<Database>

/** Removes storage objects whose database rows are already gone. Safe to run repeatedly. */
export async function drainStorageQueue(admin: Admin, limit = 500) {
  const { data: queued, error } = await admin
    .from('storage_deletion_queue')
    .select('id, bucket, path')
    .order('id')
    .limit(limit)
  if (error) throw error
  let removed = 0
  for (const bucket of new Set((queued ?? []).map((q) => q.bucket))) {
    const batch = queued!.filter((q) => q.bucket === bucket)
    const result = await admin.storage.from(bucket).remove(batch.map((q) => q.path))
    if (result.error) continue // Stays queued for the next run.
    const done = await admin
      .from('storage_deletion_queue')
      .delete()
      .in(
        'id',
        batch.map((q) => q.id),
      )
    if (!done.error) removed += batch.length
  }
  return removed
}

/** One digest per opted-in person, covering unread notifications that have not been emailed. */
export async function sendDigests(event: H3Event, admin: Admin) {
  if (!emailConfigured(event)) return 0
  const base = appUrl(event)
  const { data: opted, error } = await admin
    .from('notification_preferences')
    .select('user_id')
    .eq('email_enabled', true)
    .limit(200)
  if (error) throw error
  let sent = 0
  for (const { user_id } of opted ?? []) {
    const { data: pending } = await admin
      .from('notifications')
      .select('*')
      .eq('user_id', user_id)
      .is('read_at', null)
      .is('emailed_at', null)
      .gte('created_at', new Date(Date.now() - 48 * 3_600_000).toISOString())
      .order('created_at', { ascending: false })
      .limit(20)
    if (!pending?.length) continue
    const { data: profile } = await admin.from('profiles').select('email').eq('id', user_id).single()
    if (!profile) continue
    const items = pending as Notification[]
    const ok = await sendEmail(event, {
      to: profile.email,
      subject: `StackBoard: ${items.length} unread notification${items.length === 1 ? '' : 's'}`,
      heading: 'While you were away',
      lines: items.map((n) => {
        const d = describeNotification(n)
        return d.detail ? `${d.headline}: ${d.detail}` : d.headline
      }),
      action: {
        label: 'Open your inbox',
        url: `${base}${items.length === 1 ? notificationPath(items[0]!) : '/inbox'}`,
      },
      idempotencyKey: `digest-${user_id}-${items[0]!.id}`,
    })
    if (!ok) continue
    await admin
      .from('notifications')
      .update({ emailed_at: new Date().toISOString() })
      .in(
        'id',
        items.map((n) => n.id),
      )
    sent += 1
  }
  return sent
}
