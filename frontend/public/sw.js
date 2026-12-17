// Service worker da Casinha: só web push. Sem handler de fetch nem cache
// offline, para nunca servir uma versão velha do app.

self.addEventListener('install', () => {
  self.skipWaiting()
})

// assume as janelas abertas já, para o notificationclick poder navegá-las
self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = (event.data && event.data.json()) || {}
  } catch {
    data = {}
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'Casinha', {
      body: data.body || '',
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      data: { url: data.url || '/' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || '/'
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const win = windows.find((w) => new URL(w.url).origin === self.location.origin)
      if (win) {
        try {
          await win.focus()
          await win.navigate(url)
          return
        } catch {
          // janela não controlada por este worker: abre outra
        }
      }
      await self.clients.openWindow(url)
    })(),
  )
})
