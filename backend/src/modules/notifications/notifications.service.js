// Thông báo trong app của chính người dùng. userId luôn lấy từ token, không bao giờ từ body/query.
import { notFound } from '../../lib/errors.js'
import { paginate } from '../../lib/pagination.js'
import { prisma } from '../../lib/prisma.js'

const SELECT = { id: true, type: true, title: true, body: true, link: true, readAt: true, createdAt: true }

export async function listMine(access, { unread, ...pagination }) {
  const where = { userId: access.userId, ...(unread && { readAt: null }) }
  return paginate(prisma.notification, { where, select: SELECT, orderBy: { id: 'desc' } }, pagination)
}

export const unreadCount = (access) => prisma.notification.count({ where: { userId: access.userId, readAt: null } })

export async function markRead(access, id) {
  const { count } = await prisma.notification.updateMany({
    where: { id, userId: access.userId, readAt: null },
    data: { readAt: new Date() },
  })
  if (!count) {
    // Đã đọc rồi vẫn là thành công; chỉ báo lỗi khi không phải của mình / không tồn tại
    const own = await prisma.notification.findFirst({ where: { id, userId: access.userId }, select: { id: true } })
    if (!own) throw notFound('Không tìm thấy thông báo')
  }
}

export async function markAllRead(access) {
  const { count } = await prisma.notification.updateMany({
    where: { userId: access.userId, readAt: null },
    data: { readAt: new Date() },
  })
  return { count }
}
