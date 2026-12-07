import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '#shared/types/database.types'
import { inspectAttachment } from '#shared/utils/files'

type Admin = SupabaseClient<Database>

export interface PendingAttachment {
  id: string
  storage_path: string
  file_name: string
  mime_type: string
  created_at: string
}

export type CheckResult = { status: 'passed' } | { status: 'pending' } | { status: 'rejected'; reason: string }

/** How long a record may point at nothing before it is treated as an upload that never arrived. */
const ARRIVAL_GRACE_MS = 24 * 3_600_000

/** What became of a record that another check changed first. */
async function settledElsewhere(admin: Admin, id: string): Promise<CheckResult> {
  const { data, error } = await admin.from('attachments').select('check_status').eq('id', id).maybeSingle()
  if (error) return { status: 'pending' }
  if (!data) return { status: 'rejected', reason: 'The file did not pass its check and was removed.' }
  return data.check_status === 'pending' ? { status: 'pending' } : { status: 'passed' }
}

async function reject(admin: Admin, file: PendingAttachment, reason: string): Promise<CheckResult> {
  // Record first: an object can only be removed once nothing points at it, and the deletion is queued as well.
  const { error, count } = await admin
    .from('attachments')
    .delete({ count: 'exact' })
    .eq('id', file.id)
    .eq('storage_path', file.storage_path)
    .eq('check_status', 'pending')
  if (error || count === null) return { status: 'pending' }
  // Nothing was deleted: another check settled this record first, and may have released the file. The object
  // must stay. Anything that really is unrecorded is picked up by the deletion queue.
  if (count === 0) return settledElsewhere(admin, file.id)
  await admin.storage.from('attachments').remove([file.storage_path])
  return { status: 'rejected', reason }
}

/** Downloads the stored object and decides. Only a caller holding the secret key can release a file. */
export async function checkAttachment(admin: Admin, file: PendingAttachment, now = Date.now()): Promise<CheckResult> {
  const bucket = admin.storage.from('attachments')
  const { data, error } = await bucket.download(file.storage_path)
  if (error || !data) {
    // A failed download proves nothing. Only a file that is certainly absent, long after, is given up on.
    if (now - Date.parse(file.created_at) < ARRIVAL_GRACE_MS) return { status: 'pending' }
    const found = await bucket.exists(file.storage_path)
    return found.data === false ? reject(admin, file, 'The upload did not finish.') : { status: 'pending' }
  }
  const problem = inspectAttachment({
    name: file.file_name,
    mime: file.mime_type,
    storedType: data.type,
    bytes: new Uint8Array(await data.arrayBuffer()),
  })
  if (problem) return reject(admin, file, problem)
  const released = await admin
    .from('attachments')
    .update(
      { check_status: 'passed', verified_at: new Date(now).toISOString(), size_bytes: data.size },
      { count: 'exact' },
    )
    .eq('id', file.id)
    .eq('storage_path', file.storage_path)
    .eq('check_status', 'pending')
  if (released.error || released.count === null) return { status: 'pending' }
  return released.count === 0 ? settledElsewhere(admin, file.id) : { status: 'passed' }
}

/** Finishes checks that never ran, for example because the uploader closed the page. */
export async function checkWaitingAttachments(admin: Admin, limit = 20, now = Date.now()) {
  const { data, error } = await admin
    .from('attachments')
    .select('id, storage_path, file_name, mime_type, created_at')
    .eq('check_status', 'pending')
    .lt('created_at', new Date(now - 5 * 60_000).toISOString())
    .order('created_at')
    .limit(limit)
  // The column arrives with a migration. Until then there is nothing waiting.
  if (error) return 0
  let checked = 0
  for (const file of data ?? []) if ((await checkAttachment(admin, file, now)).status !== 'pending') checked += 1
  return checked
}

/** Removes uploads that never received a record. */
export async function removeOrphanUploads(admin: Admin) {
  const { data, error } = await admin.rpc('list_orphan_attachment_objects', { p_limit: 200 })
  if (error || !data?.length) return 0
  const removed = await admin.storage.from('attachments').remove(data)
  return removed.error ? 0 : data.length
}
