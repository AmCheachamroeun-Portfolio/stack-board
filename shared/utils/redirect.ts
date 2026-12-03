/** Only same-origin relative paths may be used after sign in (prevents open redirects). */
export function safeRedirect(path: unknown, fallback = '/') {
  return typeof path === 'string' && /^\/(?![/\\])/.test(path) && !path.startsWith('/login') ? path : fallback
}
