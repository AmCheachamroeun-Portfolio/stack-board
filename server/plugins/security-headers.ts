import { randomBytes } from 'node:crypto'
import { addNonce, contentSecurityPolicy } from '#shared/utils/csp'

/** Gives every rendered page a fresh nonce and a policy that refuses any other inline or third-party script. */
export default defineNitroPlugin((nitro) => {
  // The development server relies on inline scripts and a hot-reload socket.
  if (import.meta.dev) return
  nitro.hooks.hook('render:html', (html, { event }) => {
    const nonce = randomBytes(16).toString('base64')
    for (const part of ['head', 'bodyPrepend', 'body', 'bodyAppend'] as const)
      html[part] = html[part].map((markup) => addNonce(markup, nonce))
    setResponseHeader(
      event,
      'Content-Security-Policy',
      contentSecurityPolicy(nonce, useRuntimeConfig(event).public.supabase.url),
    )
    // A cached copy would carry a nonce that no longer matches its header.
    setResponseHeader(event, 'Cache-Control', 'no-store')
  })
})
