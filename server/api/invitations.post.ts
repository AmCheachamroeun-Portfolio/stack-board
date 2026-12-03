import { invitationSchema } from '#shared/schemas'

export default defineEventHandler(async (event) => {
  requireSameOrigin(event)
  const user = await requireUser(event)
  if (!rateLimit(`invite:${user.id}`, 10, 60_000))
    throw createError({ statusCode: 429, statusMessage: 'Too many invitations. Wait a minute and retry.' })
  const input = await readValidated(event, invitationSchema)
  const base = appUrl(event)

  // Runs as the signed-in user: the database decides whether they may invite, and with which role.
  const { data, error } = await user.client.rpc('create_invitation', {
    p_workspace: input.workspaceId,
    p_email: input.email,
    p_role: input.role,
  })
  if (error) {
    const statusMessage =
      error.code === 'P0001'
        ? error.message
        : error.code === '42501'
          ? 'You do not have permission to invite people.'
          : 'The invitation could not be created.'
    throw createError({ statusCode: error.code === '42501' ? 403 : 400, statusMessage })
  }
  const invite = data as { id: string; token: string; email: string }
  const link = `${base}/invite/${invite.token}`
  const emailed = await sendEmail(event, {
    to: invite.email,
    subject: 'You have been invited to a StackBoard workspace',
    heading: 'Join your team on StackBoard',
    lines: [
      `${user.email} invited you to collaborate.`,
      'The link works once, for this email address, and expires in 7 days.',
    ],
    action: { label: 'View invitation', url: link },
    idempotencyKey: `invite-${invite.id}`,
  })
  return { link, emailed, email: invite.email }
})
