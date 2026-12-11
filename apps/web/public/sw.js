/* global self */
// Service worker viết tay: chỉ nhận Web Push và xử lý bấm thông báo. Không cache offline.
self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : {}
  event.waitUntil(
    self.registration.showNotification(data.title || 'Quảng Ninh Edu', {
      body: data.body || '',
      tag: data.tag,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      data: { url: data.url || '/' }
    })
  )
})

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || '/'
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const client = list.find((c) => c.url.startsWith(self.location.origin))
      if (client) {
        return client
          .focus()
          .then(() => client.navigate(url))
          .catch(() => self.clients.openWindow(url))
      }
      return self.clients.openWindow(url)
    })
  )
})
