interface Failure {
  code?: string
  message?: string
  status?: number
  name?: string
}

/** Turns any thrown value into wording that is safe and useful to show. Raw database text is never surfaced. */
export function toMessage(error: unknown, fallback = 'Something went wrong. Please try again.') {
  const e = (error ?? {}) as Failure & { data?: { statusMessage?: string } }
  if (e.data?.statusMessage) return e.data.statusMessage
  const message = e.message ?? ''
  if (/failed to fetch|networkerror|load failed|fetch failed/i.test(message))
    return 'You appear to be offline. Check your connection and retry.'
  // Raised by the app itself, already worded for people.
  if (e.code === 'ACCOUNT_SETUP') return message
  // P0001 is raised deliberately by our own database functions with user-facing text.
  if (e.code === 'P0001') return message
  if (e.code === '42501') return 'You do not have permission to do that.'
  if (e.code === '23505') return 'That already exists.'
  if (e.code === '23514') return 'Some values are not allowed. Check the form and retry.'
  if (e.code === '23503') return 'That item references something that no longer exists.'
  if (e.code === 'PGRST116') return 'That item could not be found.'
  // The function or table arrives with a migration that has not been applied to this database.
  if (e.code === 'PGRST202' || e.code === 'PGRST205')
    return 'This feature needs a database update that has not been applied yet.'
  if (e.name === 'AuthApiError' || e.name === 'AuthWeakPasswordError') return message
  return fallback
}
