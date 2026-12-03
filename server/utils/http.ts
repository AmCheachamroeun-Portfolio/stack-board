import type { H3Event } from 'h3'
import type { z } from 'zod'
import { serverSupabaseClient, serverSupabaseServiceRole, serverSupabaseUser } from '#supabase/server'
import type { Database } from '#shared/types/database.types'

/** Every mutating route is same-origin only: the session travels in a cookie. */
export function requireSameOrigin(event: H3Event) {
  const origin = getHeader(event, 'origin')
  const host = getRequestHost(event, { xForwardedHost: true })
  if (!origin || !URL.canParse(origin) || new URL(origin).host !== host)
    throw createError({ statusCode: 403, statusMessage: 'Cross-origin request refused' })
}

export async function requireUser(event: H3Event) {
  const claims = await serverSupabaseUser(event).catch(() => null)
  if (!claims?.sub) throw createError({ statusCode: 401, statusMessage: 'Sign in to continue' })
  return { id: claims.sub, email: String(claims.email ?? ''), client: await serverSupabaseClient<Database>(event) }
}

export async function readValidated<T extends z.ZodType>(event: H3Event, schema: T): Promise<z.output<T>> {
  const parsed = schema.safeParse(await readBody(event).catch(() => null))
  if (!parsed.success)
    throw createError({ statusCode: 400, statusMessage: parsed.error.issues[0]?.message ?? 'Invalid request' })
  return parsed.data
}

export const hasSecretKey = (event: H3Event) => {
  const config = useRuntimeConfig(event).supabase
  return !!(config.secretKey || config.serviceKey)
}

export const serviceClient = (event: H3Event) => serverSupabaseServiceRole<Database>(event)
