const CACHE_NAME = 'cnc-tool-library-v55'
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './favicon.svg',
  './apple-touch-icon.png',
  './icon-192.png',
  './icon-512.png',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  // Never cache local PDFs (can be 265MB+ / Range streamed) or dynamic local backend /api/ routes
  if (url.pathname.includes('/local-pdfs/') || url.pathname.includes('/api/')) {
    return
  }

  // Cloud catalog version manifest: always network-first, fallback to cache when offline
  if (url.pathname.endsWith('/catalog-updates.json')) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        try {
          const fresh = await fetch(request)
          if (fresh && fresh.ok && fresh.type === 'basic') {
            cache.put('./catalog-updates.json', fresh.clone())
          }
          return fresh
        } catch {
          const cached = await cache.match('./catalog-updates.json')
          return cached || Response.error()
        }
      }),
    )
    return
  }

  // Content-hashed immutable JS/CSS bundles & vendored Mozilla PDF.js viewer: cache-first for instant 0ms opens
  if (url.pathname.includes('/assets/') || url.pathname.includes('/pdfjs/')) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request)
        if (cached) return cached
        const response = await fetch(request)
        if (response && response.ok && response.type === 'basic') {
          cache.put(request, response.clone())
        }
        return response
      }),
    )
    return
  }

  // App shell (HTML / manifest / icons): stale-while-revalidate for instant open + fresh background update
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(request)
      const networkPromise = fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            cache.put(request, response.clone())
          }
          return response
        })
        .catch(() => null)

      if (cached) {
        event.waitUntil(networkPromise)
        return cached
      }

      const fresh = await networkPromise
      if (fresh) return fresh
      if (request.mode === 'navigate') {
        const fallback = await cache.match('./index.html')
        if (fallback) return fallback
      }
      return Response.error()
    }),
  )
})
