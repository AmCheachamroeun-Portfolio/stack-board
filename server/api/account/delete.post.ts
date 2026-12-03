import { deleteAccountSchema } from '#shared/schemas'

export default defineEventHandler(async (event) => {
  requireSameOrigin(event)
  const user = await requireUser(event)
  if (!rateLimit(`delete:${user.id}`, 5, 60_000))
    throw createError({ statusCode: 429, statusMessage: 'Too many attempts. Wait a minute and retry.' })
  const { confirmation } = await readValidated(event, deleteAccountSchema)

  // Re-check against the auth server, not just the token claims, before an irreversible action.
  const { data: auth, error: authError } = await user.client.auth.getUser()
  if (authError || auth.user?.id !== user.id)
    throw createError({ statusCode: 401, statusMessage: 'Sign in again to continue' })
  if (confirmation !== auth.user.email?.toLowerCase())
    throw createError({ statusCode: 400, statusMessage: 'The email address does not match your account' })
  if (!hasSecretKey(event))
    throw createError({ statusCode: 503, statusMessage: 'Account deletion is not configured on this server' })

  const admin = serviceClient(event)

  // Runs as the user: refuses while they own shared workspaces, otherwise removes their solo ones.
  const { error } = await user.client.rpc('prepare_account_deletion')
  if (error)
    throw createError({
      statusCode: 400,
      statusMessage: error.code === 'P0001' ? error.message : 'The account could not be prepared for deletion',
    })

  const removal = await admin.auth.admin.deleteUser(user.id)
  if (removal.error) {
    console.error('Auth user deletion failed', removal.error.status)
    throw createError({ statusCode: 502, statusMessage: 'Your account could not be deleted. Please retry.' })
  }
  // Attachments, logos and the profile photo were queued by database triggers; failures are retried daily.
  await drainStorageQueue(admin).catch(() => 0)
  return { deleted: true }
})
