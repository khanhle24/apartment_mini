import { api } from '../api/client'

/** Trạng thái Web Push trên thiết bị này. */
export type PushState =
  | 'unsupported' // trình duyệt không hỗ trợ
  | 'needs-install' // iPhone/iPad: phải "Thêm vào màn hình chính" trước
  | 'server-off' // máy chủ chưa cấu hình khóa Web Push
  | 'blocked' // người dùng đã chặn quyền thông báo
  | 'off' // chưa bật
  | 'on' // đã bật

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as unknown as { standalone?: boolean }).standalone === true

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

async function registration() {
  return (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register('/sw.js'))
}

async function currentSubscription() {
  const reg = await registration()
  return reg.pushManager.getSubscription()
}

export async function getPushState(): Promise<PushState> {
  if (!supported()) return isIos() && !isStandalone() ? 'needs-install' : 'unsupported'
  const { data } = await api.get<{ publicKey: string | null }>('/push/public-key')
  if (!data.publicKey) return 'server-off'
  if (Notification.permission === 'denied') return 'blocked'
  return (await currentSubscription()) && Notification.permission === 'granted' ? 'on' : 'off'
}

function toUint8Array(base64Url: string) {
  const padded = base64Url + '='.repeat((4 - (base64Url.length % 4)) % 4)
  const raw = atob(padded.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

/** Xin quyền, đăng ký thiết bị này với trình duyệt và gửi lên máy chủ. Ném lỗi tiếng Việt nếu không được. */
export async function enablePush() {
  if (!supported()) throw new Error('Trình duyệt này chưa hỗ trợ thông báo đẩy')
  const { data } = await api.get<{ publicKey: string | null }>('/push/public-key')
  if (!data.publicKey) throw new Error('Máy chủ chưa bật thông báo đẩy')
  const permission = await Notification.requestPermission()
  if (permission !== 'granted')
    throw new Error('Bạn chưa cho phép thông báo. Hãy bật quyền thông báo trong cài đặt trình duyệt.')
  const reg = await registration()
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toUint8Array(data.publicKey) }))
  await api.post('/push/subscriptions', sub.toJSON())
}

/** Tắt thông báo đẩy trên thiết bị này (cả ở trình duyệt và ở máy chủ). */
export async function disablePush() {
  const sub = supported() ? await currentSubscription() : null
  if (!sub) return
  await api.post('/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => undefined)
  await sub.unsubscribe()
}
