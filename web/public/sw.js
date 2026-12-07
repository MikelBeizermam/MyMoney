// MyMoney service worker – only handles push notifications (no caching).
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { body: event.data ? event.data.text() : '' }
  }
  const title = data.title || 'MyMoney'
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      icon: '/MyMoney/icon-192.png',
      badge: '/MyMoney/icon-192.png',
      tag: data.tag,
      lang: 'he',
      dir: 'rtl',
      data: { url: data.url || '/MyMoney/' },
    }),
  )
})

// Tapping the notification opens (or focuses) the app.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || '/MyMoney/'
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      for (const w of windows) {
        if (w.url.includes('/MyMoney/')) {
          w.navigate(url).catch(() => {})
          return w.focus()
        }
      }
      return self.clients.openWindow(url)
    }),
  )
})
