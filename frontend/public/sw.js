// Service worker: chỉ để nhận Web Push và xử lý khi bấm vào thông báo.
// Cố ý KHÔNG lưu cache trang/API (không có sự kiện fetch) để không bao giờ hiện dữ liệu cũ.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

// Chỉ nhận đường dẫn nội bộ trong app, tránh mở trang lạ nếu nội dung đẩy bị sửa
const safeLink = (link) => (typeof link === 'string' && /^\/(?!\/)/.test(link) ? link : '/')

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = {}
  }
  const title = typeof data.title === 'string' && data.title ? data.title.slice(0, 120) : 'Chung Cư Mini'
  event.waitUntil(
    self.registration.showNotification(title, {
      icon: '/icon-192.png',
      tag: typeof data.tag === 'string' ? data.tag : undefined,
      data: { link: safeLink(data.link) },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const link = safeLink(event.notification.data && event.notification.data.link)
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
      for (const client of clients) {
        if (new URL(client.url).origin === self.location.origin) {
          await client.focus()
          if ('navigate' in client) await client.navigate(link)
          return
        }
      }
      await self.clients.openWindow(link)
    }),
  )
})
