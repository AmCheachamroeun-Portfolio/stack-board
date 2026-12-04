import { fileURLToPath } from 'node:url'
import { fetch, setup, url } from '@nuxt/test-utils/e2e'
import { describe, expect, it } from 'vitest'

/**
 * The server routes, without a Supabase project: everything here must be refused or answered before any
 * database call. The address below is a closed local port, so an accidental call fails loudly.
 */
const CRON_SECRET = 'integration-cron-secret-0123456789'

await setup({
  rootDir: fileURLToPath(new URL('../..', import.meta.url)),
  server: true,
  browser: false,
  env: {
    NUXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:9',
    NUXT_PUBLIC_SUPABASE_KEY: 'placeholder-publishable-key',
    NUXT_SUPABASE_SECRET_KEY: '',
    NUXT_CRON_SECRET: CRON_SECRET,
    CRON_SECRET: '',
    NUXT_RESEND_API_KEY: '',
  },
})

const post = (path: string, origin: string | null, body: unknown = {}) =>
  fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}) },
    body: JSON.stringify(body),
  })
const sameOrigin = () => new URL(url('/')).origin

describe('mutating routes', () => {
  it.each(['/api/invitations', '/api/account/delete', '/api/attachments/verify'])(
    '%s refuses other origins',
    async (path) => {
      expect((await post(path, 'https://evil.example')).status).toBe(403)
      expect((await post(path, null)).status).toBe(403)
    },
  )

  it.each(['/api/invitations', '/api/account/delete', '/api/attachments/verify'])(
    '%s requires a session',
    async (path) => {
      expect((await post(path, sameOrigin())).status).toBe(401)
    },
  )
})

describe('scheduled maintenance', () => {
  it('rejects a missing or wrong secret', async () => {
    expect((await fetch('/api/cron/maintenance')).status).toBe(401)
    const wrong = await fetch('/api/cron/maintenance', { headers: { authorization: 'Bearer wrong' } })
    expect(wrong.status).toBe(401)
  })

  it('says plainly when the server key is missing', async () => {
    const response = await fetch('/api/cron/maintenance', { headers: { authorization: `Bearer ${CRON_SECRET}` } })
    expect(response.status).toBe(503)
  })
})

describe('deployment surface', () => {
  it('reports optional integrations as off without exposing configuration', async () => {
    const response = await fetch('/api/capabilities')
    const text = await response.text()
    expect(JSON.parse(text)).toEqual({ email: false, accountDeletion: false })
    expect(text).not.toContain(CRON_SECRET)
  })

  it('sends security headers and never ships server secrets in the page', async () => {
    const response = await fetch('/login')
    expect(response.headers.get('x-frame-options')).toBe('DENY')
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(response.headers.get('content-security-policy')).toContain("frame-ancestors 'none'")
    const html = await response.text()
    expect(html).toContain('StackBoard')
    expect(html).not.toContain(CRON_SECRET)
  })
})
