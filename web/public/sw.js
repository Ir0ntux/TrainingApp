// Keeps the app's own files on the phone so it opens without a connection.
// Training data is handled separately, in web/src/store.ts.
const CACHE = 'app-v2'

/** Store a page only once every file it refers to is stored, so an update is never half there. */
async function keep(response) {
  const cache = await caches.open(CACHE)
  const html = await response.clone().text()
  const files = [...new Set([...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map((m) => m[1]))]
  const missing = []
  for (const f of files) if (!(await cache.match(f))) missing.push(f)
  await cache.addAll(missing)
  await cache.put('/', response)
  for (const req of await cache.keys()) {
    const path = new URL(req.url).pathname
    if (path.startsWith('/assets/') && !files.includes(path)) await cache.delete(req)
  }
}

self.addEventListener('install', (e) => {
  self.skipWaiting()
  e.waitUntil(fetch('/', { cache: 'no-cache' }).then(keep))
})
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const name of await caches.keys()) if (name !== CACHE) await caches.delete(name)
  await self.clients.claim()
})()))

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return
  if (e.request.mode === 'navigate') {
    e.respondWith((async () => {
      const cached = await caches.match('/')
      const fresh = fetch('/', { cache: 'no-cache', signal: AbortSignal.timeout(4000) }).then((r) => {
        if (r.ok) e.waitUntil(keep(r.clone()).catch(() => {}))
        return r.ok || !cached ? r : cached
      })
      return cached ? fresh.catch(() => cached) : fresh
    })())
    return
  }
  e.respondWith(caches.match(e.request).then((hit) => hit ?? fetch(e.request)))
})
