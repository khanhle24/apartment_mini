// Web Push: đăng ký thiết bị và gửi thông báo đẩy. docs/SPEC.md mục 9.
import { sendNotification, setVapidDetails } from 'web-push'
import { config } from '../../config.js'
import { badRequest } from '../../lib/errors.js'
import { logger } from '../../lib/logger.js'
import { prisma } from '../../lib/prisma.js'

const MAX_DEVICES_PER_USER = 10

if (config.vapid) setVapidDetails(config.vapid.subject, config.vapid.publicKey, config.vapid.privateKey)

export const pushEnabled = () => Boolean(config.vapid)
export const publicKey = () => config.vapid?.publicKey ?? null

/**
 * Chỉ nhận địa chỉ của các dịch vụ đẩy của trình duyệt. Địa chỉ này do người dùng gửi lên và server sẽ POST tới nó,
 * nên nếu không chặn thì có thể bị lợi dụng để gọi vào mạng nội bộ hoặc dịch vụ bất kỳ (SSRF).
 */
const PUSH_HOSTS = [
  /(^|\.)fcm\.googleapis\.com$/, // Chrome, Edge, Opera, Samsung
  /(^|\.)push\.services\.mozilla\.com$/, // Firefox
  /(^|\.)push\.apple\.com$/, // Safari / iOS
  /(^|\.)notify\.windows\.com$/, // Windows (Edge cũ)
]

export function isAllowedEndpoint(endpoint) {
  let url
  try {
    url = new URL(endpoint)
  } catch {
    return false
  }
  return (
    url.protocol === 'https:' &&
    !url.username &&
    !url.password &&
    (url.port === '' || url.port === '443') &&
    PUSH_HOSTS.some((re) => re.test(url.hostname))
  )
}

/**
 * Lưu đăng ký của thiết bị cho người dùng hiện tại. Một thiết bị (endpoint) chỉ thuộc một người dùng:
 * nếu người khác đăng nhập trên cùng thiết bị và bật lại thì chuyển sang người đó, người cũ không còn nhận thông báo.
 */
export async function subscribe(access, { endpoint, keys }, userAgent) {
  if (!isAllowedEndpoint(endpoint)) throw badRequest('Địa chỉ nhận thông báo đẩy không hợp lệ')
  const data = {
    userId: access.userId,
    p256dh: keys.p256dh,
    auth: keys.auth,
    userAgent: userAgent?.slice(0, 200) ?? null,
  }
  await prisma.$transaction(async (tx) => {
    await tx.pushSubscription.upsert({ where: { endpoint }, create: { endpoint, ...data }, update: data })
    const all = await tx.pushSubscription.findMany({
      where: { userId: access.userId },
      orderBy: { id: 'desc' },
      select: { id: true },
    })
    if (all.length > MAX_DEVICES_PER_USER) {
      await tx.pushSubscription.deleteMany({ where: { id: { in: all.slice(MAX_DEVICES_PER_USER).map((s) => s.id) } } })
    }
  })
}

/** Hủy đăng ký của thiết bị (chỉ hủy được thiết bị của chính mình). */
export async function unsubscribe(access, endpoint) {
  await prisma.pushSubscription.deleteMany({ where: { endpoint, userId: access.userId } })
}

/**
 * Gửi một thông báo đẩy tới mọi thiết bị của người dùng. Nội dung chỉ gồm tiêu đề và đường dẫn:
 * không đưa số tiền hay chi tiết riêng tư vào thông báo đẩy. Thiết bị đã hủy (404/410) thì xóa khỏi DB.
 * @returns {Promise<number>} số thiết bị gửi thành công
 */
export async function sendPush(userId, { title, link, tag }, send = sendNotification) {
  if (!pushEnabled()) return 0
  const subs = await prisma.pushSubscription.findMany({ where: { userId } })
  if (!subs.length) return 0
  const payload = JSON.stringify({ title, link: link ?? '/', tag })
  let delivered = 0
  await Promise.all(
    subs.map(async (sub) => {
      try {
        await send({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, {
          TTL: 24 * 60 * 60,
          timeout: 10_000,
        })
        delivered++
        await prisma.pushSubscription
          .update({ where: { id: sub.id }, data: { lastUsedAt: new Date() } })
          .catch(() => {})
      } catch (error) {
        if (error.statusCode === 404 || error.statusCode === 410) {
          await prisma.pushSubscription.deleteMany({ where: { id: sub.id } })
        } else {
          logger.warn({ status: error.statusCode, userId }, 'Gửi thông báo đẩy thất bại')
        }
      }
    }),
  )
  return delivered
}
