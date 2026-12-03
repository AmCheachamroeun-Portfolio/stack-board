/** The page policy: scripts only from this origin or carrying this response's nonce; data only to Supabase. */
export function contentSecurityPolicy(nonce: string, supabaseUrl: string) {
  const origin = URL.canParse(supabaseUrl) ? new URL(supabaseUrl).origin : ''
  const sources = (...list: string[]) => list.filter(Boolean).join(' ')
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}'`,
    // Components position themselves with inline styles, and the calendar injects a style sheet.
    "style-src 'self' 'unsafe-inline'",
    `img-src ${sources("'self'", 'data:', 'blob:', origin)}`,
    "font-src 'self' data:",
    `connect-src ${sources("'self'", origin, origin.replace(/^http/, 'ws'))}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "object-src 'none'",
    "form-action 'self'",
  ].join('; ')
}

export const addNonce = (markup: string, nonce: string) =>
  markup.replace(/<script(?=[\s>])/g, `<script nonce="${nonce}"`)
