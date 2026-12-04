import { createHash, timingSafeEqual } from 'node:crypto'

const digest = (value: string) => createHash('sha256').update(value).digest()

/** Daily upkeep, triggered by a scheduler that knows the shared secret. */
export default defineEventHandler(async (event) => {
  const secret = String(useRuntimeConfig(event).cronSecret || process.env.CRON_SECRET || '')
  if (secret.length < 16)
    throw createError({ statusCode: 503, statusMessage: 'Scheduled maintenance is not configured' })
  const given = getHeader(event, 'authorization') ?? ''
  if (!timingSafeEqual(digest(given), digest(`Bearer ${secret}`)))
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  if (!hasSecretKey(event))
    throw createError({ statusCode: 503, statusMessage: 'The server secret key is not configured' })

  const admin = serviceClient(event)
  // Idempotent: the database de-duplicates, so overlapping with pg_cron is harmless.
  const deadlines = await admin.rpc('run_deadline_notifications')
  if (deadlines.error) throw createError({ statusCode: 500, statusMessage: 'Deadline notifications failed' })
  const filesChecked = await checkWaitingAttachments(admin)
  const orphansRemoved = await removeOrphanUploads(admin)
  return {
    deadlines: deadlines.data,
    filesChecked,
    orphansRemoved,
    filesRemoved: await drainStorageQueue(admin),
    digestsSent: await sendDigests(event, admin),
  }
})
