import { attachmentCheckSchema } from '#shared/schemas'

/** Releases a newly uploaded file after the server has read it. Until then only its uploader can open it. */
export default defineEventHandler(async (event) => {
  requireSameOrigin(event)
  const user = await requireUser(event)
  if (!rateLimit(`verify:${user.id}`, 30, 60_000))
    throw createError({ statusCode: 429, statusMessage: 'Too many file checks. Wait a minute and retry.' })
  const { id } = await readValidated(event, attachmentCheckSchema)

  // Read as the signed-in user, so row level security decides whether the record exists for them.
  const { data: file, error } = await user.client
    .from('attachments')
    .select('id, uploader_id, storage_path, file_name, mime_type, created_at, check_status')
    .eq('id', id)
    .maybeSingle()
  // 42703: the database has not received the verification migration, so there is nothing to release.
  if (error?.code === '42703') return { status: 'unchecked' as const }
  if (error) throw createError({ statusCode: 500, statusMessage: 'The file could not be checked' })
  if (!file) throw createError({ statusCode: 404, statusMessage: 'That file no longer exists' })
  if (file.uploader_id !== user.id)
    throw createError({ statusCode: 403, statusMessage: 'Only the person who uploaded a file can ask for its check' })
  if (file.check_status !== 'pending')
    return { status: file.check_status === 'passed' ? ('passed' as const) : ('unchecked' as const) }
  if (!hasSecretKey(event))
    throw createError({ statusCode: 503, statusMessage: 'File checks are not set up on this server' })

  const result = await checkAttachment(serviceClient(event), file)
  if (result.status === 'rejected') throw createError({ statusCode: 422, statusMessage: result.reason })
  return { status: result.status }
})
