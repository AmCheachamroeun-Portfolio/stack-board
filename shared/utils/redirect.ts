/** Only same-origin relative paths may be used after sign in (prevents open redirects). */
export function safeRedirect(path: unknown, fallback = '/') {
  return typeof path === 'string' && /^\/(?![/\\])/.test(path) && !path.startsWith('/login') ? path : fallback
}

/** Pages that work without a session. */
export const isPublicPath = (path: string) =>
  /^\/(login|register|forgot-password|reset-password|confirm|invite\/[^/]+)\/?$/.test(path)

/** Where to send someone whose session ended while they were working. */
export const sessionEndedPath = (from: string) => `/login?reason=session&next=${encodeURIComponent(safeRedirect(from))}`
