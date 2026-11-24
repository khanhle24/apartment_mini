// Bộ gửi nền: đẩy thông báo mới ra realtime và Web Push SAU KHI transaction tạo ra chúng đã ghi xong.
// Cách làm: nơi tạo thông báo (lib/notify.js) chỉ ghi vào DB; bộ này quét các dòng chưa gửi (dispatchedAt trống)
// mỗi vài giây. Nhờ vậy client không bao giờ nhận thông báo của transaction chưa commit, và khởi động lại
// server không làm mất lượt gửi. Mỗi thông báo được nhận bởi đúng một lần quét (FOR UPDATE SKIP LOCKED).
import { logger } from '../../lib/logger.js'
import { prisma } from '../../lib/prisma.js'
import { emitToUser } from '../../lib/realtime.js'
import { sendPush } from './push.service.js'

const BATCH = 200
const PARALLEL = 20

const toClient = ({ id, type, title, body, link, readAt, createdAt }) => ({
  id,
  type,
  title,
  body,
  link,
  readAt,
  createdAt,
})

/**
 * Gửi một lô thông báo chưa gửi. Truyền `deps` để thay thế kênh gửi khi kiểm thử.
 * @returns {Promise<number>} số thông báo đã xử lý
 */
export async function dispatchPending(deps = { emit: emitToUser, push: sendPush }) {
  const rows = await prisma.$transaction(async (tx) => {
    const ids = (
      await tx.$queryRaw`SELECT id FROM "Notification" WHERE "dispatchedAt" IS NULL ORDER BY id LIMIT ${BATCH} FOR UPDATE SKIP LOCKED`
    ).map((r) => r.id)
    if (!ids.length) return []
    const found = await tx.notification.findMany({ where: { id: { in: ids } }, orderBy: { id: 'asc' } })
    await tx.notification.updateMany({ where: { id: { in: ids } }, data: { dispatchedAt: new Date() } })
    return found
  })

  // Gửi theo từng nhóm nhỏ chạy song song: một thông báo gửi chậm (đẩy tới trình duyệt có thể mất vài giây)
  // không làm chậm cả lô, ví dụ khi báo một thông báo chung cho cả trăm cư dân.
  for (let i = 0; i < rows.length; i += PARALLEL) {
    await Promise.all(
      rows.slice(i, i + PARALLEL).map(async (row) => {
        try {
          deps.emit(row.userId, 'notification', toClient(row))
          // Thông báo đẩy chỉ có tiêu đề và đường dẫn, không có nội dung chi tiết (body)
          await deps.push(row.userId, { title: row.title, link: row.link, tag: `n${row.id}` })
        } catch (error) {
          logger.warn({ err: error, notificationId: row.id }, 'Không gửi được thông báo')
        }
      }),
    )
  }
  return rows.length
}

/** Chạy bộ gửi nền theo chu kỳ; không chạy chồng nhau. Trả về hàm dừng. */
export function startDispatcher(intervalMs = 2000) {
  let running = false
  const timer = setInterval(async () => {
    if (running) return
    running = true
    try {
      while ((await dispatchPending()) >= BATCH) {
        // còn nhiều thì gửi tiếp ngay
      }
    } catch (error) {
      logger.error({ err: error }, 'Bộ gửi thông báo lỗi')
    } finally {
      running = false
    }
  }, intervalMs)
  timer.unref()
  return () => clearInterval(timer)
}
