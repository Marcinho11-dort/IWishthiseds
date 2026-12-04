const CACHE_VERSION = 'agropulse-uz-v12-offline'
// Derive the deployment base (e.g. '/hacakton/') so the worker also works from a sub-path host.
const BASE = new URL(self.registration.scope).pathname
const SHELL_URLS = [BASE, `${BASE}index.html`, `${BASE}manifest.webmanifest`]
const API_OFFLINE_PREFIXES = ['/api/pastures', '/api/health', '/api/visits', '/api/fx/cbu']
const STATIC_PREFIXES = ['assets/', 'panoramas/', 'samples/', 'models/', 'textures/', 'audio/']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(SHELL_URLS).catch(() => {})),
  )
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  // Network-first with offline cache fallback for navigation requests
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const copy = res.clone()
          caches.open(CACHE_VERSION).then((c) => c.put(request, copy)).catch(() => {})
          return res
        })
        .catch(() => caches.match(`${BASE}index.html`).then((r) => r || caches.match(BASE))),
    )
    return
  }

  // Offline fallback ONLY for cached read-only pasture/health JSON endpoints (never hijack online page requests)
  if (API_OFFLINE_PREFIXES.some((p) => url.pathname.startsWith(p))) {
    if (!self.navigator.onLine) {
      event.respondWith(
        caches.match(request).then(
          (cached) =>
            cached ||
            new Response(JSON.stringify({ ok: false, error: 'offline', message: 'Offline cache miss' }), {
              status: 503,
              headers: { 'Content-Type': 'application/json' },
            }),
        ),
      )
    }
    return
  }

  // Static JS/CSS/images: cache-first / network fallback and populate cache
  if (STATIC_PREFIXES.some((p) => url.pathname.startsWith(`${BASE}${p}`))) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((res) => {
            if (res.ok) {
              const copy = res.clone()
              caches.open(CACHE_VERSION).then((c) => c.put(request, copy)).catch(() => {})
            }
            return res
          }),
      ),
    )
  }
})
