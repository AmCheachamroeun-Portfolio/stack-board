/*
 * StackBoard's service worker. It exists so the app can be installed and starts quickly.
 *
 * What it keeps: the app's own built files (their names change whenever their contents do), its icons and one
 * offline page. What it never keeps: pages, anything under /api, and anything from another origin, which
 * includes every request to the database, sign-in and file storage. No private data is ever written to a cache,
 * so there is nothing to clear when someone signs out.
 */
const PREFIX = 'stackboard-'
const SHELL = `${PREFIX}shell-v1`
const ASSETS = `${PREFIX}assets-v2`
const SHELL_FILES = ['/offline.html', '/favicon.svg', '/icons/icon-192.png', '/icons/icon-512.png']
/** Built files from earlier releases are dropped, oldest first, past this many. */
const ASSET_LIMIT = 250

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((cache) => cache.addAll(SHELL_FILES)))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys()
      await Promise.all(
        names.filter((n) => n.startsWith(PREFIX) && n !== SHELL && n !== ASSETS).map((n) => caches.delete(n)),
      )
      await self.clients.claim()
    })(),
  )
})

// A new version waits until the page says so, so that nothing changes under someone who is typing.
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting()
})

/** Only bundled code, styles and fonts. Build manifests and JSON payloads always go to the network. */
const isBuilt = (url) =>
  !url.search &&
  url.pathname.startsWith('/_nuxt/') &&
  !url.pathname.startsWith('/_nuxt/builds/') &&
  /(?:^|[/.])[\w-]{8,}\.(?:js|mjs|css|woff2?)$/.test(url.pathname)

async function fromCacheFirst(request) {
  const cache = await caches.open(ASSETS).catch(() => null)
  const hit = cache && (await cache.match(request).catch(() => undefined))
  if (hit) return hit
  const response = await fetch(request, { credentials: 'omit' })
  const cacheControl = response.headers.get('Cache-Control') ?? ''
  if (
    cache &&
    response.ok &&
    !response.redirected &&
    response.type === 'basic' &&
    !/\b(?:private|no-store)\b/i.test(cacheControl)
  ) {
    try {
      await cache.put(request, response.clone())
      const keys = await cache.keys()
      await Promise.all(keys.slice(0, Math.max(0, keys.length - ASSET_LIMIT)).map((key) => cache.delete(key)))
    } catch {
      // A full disk must not stop the file being used.
    }
  }
  return response
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET' || request.headers.has('authorization') || request.headers.has('range')) return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return

  // Pages always come from the network and are never stored; only their absence is answered from here.
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => (await caches.match('/offline.html')) ?? Response.error()))
    return
  }
  if (isBuilt(url)) event.respondWith(fromCacheFirst(request))
  else if (SHELL_FILES.includes(url.pathname))
    event.respondWith(fetch(request).catch(async () => (await caches.match(request)) ?? Response.error()))
})
