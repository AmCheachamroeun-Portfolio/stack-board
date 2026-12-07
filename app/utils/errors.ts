import { msg, t } from '#shared/utils/i18n'

interface Failure {
  code?: string
  message?: string
  details?: string
  status?: number
  name?: string
}

/** Turns any thrown value into wording that is safe and useful to show. Raw database text is never surfaced. */
export function toMessage(error: unknown, fallback: string = msg('Something went wrong. Please try again.')) {
  const e = (error ?? {}) as Failure & { data?: { statusMessage?: string } }
  // Messages from our own server and database are English; the dictionary translates the ones it knows.
  if (e.data?.statusMessage) return t(e.data.statusMessage)
  const message = e.message ?? ''
  if (/failed to fetch|networkerror|load failed|fetch failed/i.test(message))
    return t('You appear to be offline. Check your connection and retry.')
  // Raised by the app itself, already worded for people.
  if (e.code === 'ACCOUNT_SETUP') return t(message)
  // P0001 is raised deliberately by our own database functions with user-facing text.
  if (e.code === 'P0001') return t(message, message.includes('{field}') && e.details ? { field: e.details } : undefined)
  if (e.code === '42501') return t('You do not have permission to do that.')
  if (e.code === '23505') return t('That already exists.')
  if (e.code === '23514') return t('Some values are not allowed. Check the form and retry.')
  if (e.code === '23503') return t('That item references something that no longer exists.')
  if (e.code === 'PGRST116') return t('That item could not be found.')
  // The function or table arrives with a migration that has not been applied to this database.
  if (e.code === 'PGRST202' || e.code === 'PGRST205')
    return t('This feature needs a database update that has not been applied yet.')
  if (e.name === 'AuthApiError' || e.name === 'AuthWeakPasswordError') return t(message)
  return t(fallback)
}

/** The table, column or function arrives with a migration that this database has not received. */
export const isMissingFeature = (error: unknown) =>
  ['PGRST202', 'PGRST204', 'PGRST205', '42P01', '42703'].includes((error as { code?: string } | null)?.code ?? '')
