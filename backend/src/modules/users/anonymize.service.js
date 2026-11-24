// Ẩn danh tài khoản người đã chuyển đi quá 2 tháng. docs/SPEC.md mục 2.7.
import { randomBytes } from 'node:crypto'
import { audit } from '../../lib/audit.js'
import { logger } from '../../lib/logger.js'
import { hashPassword } from '../../lib/password.js'
import { prisma } from '../../lib/prisma.js'
import { subtractMonths, vnToday } from '../../lib/time.js'
import { removeFiles } from '../media/media.service.js'

/** Số tháng giữ tài khoản sau ngày chuyển đi (chỉ xem hóa đơn cũ và kết quả hoàn cọc). */
export const RETENTION_MONTHS = 2
export const ANONYMIZED_NAME = 'Người đã chuyển đi'

/**
 * Người đã chuyển đi đủ hạn nhưng còn việc tiền chưa xong thì chưa ẩn danh, vì quản lý còn cần liên lạc:
 * hợp đồng do họ đại diện còn hóa đơn nháp / chưa trả đủ, hoặc tiền cọc chưa quyết toán.
 */
async function hasOpenMoney(db, userId) {
  const open = await db.contract.findFirst({
    where: {
      representativeId: userId,
      OR: [
        { invoices: { some: { status: { in: ['DRAFT', 'UNPAID', 'PARTIAL', 'OVERDUE'] } } } },
        { deposit: { is: { status: 'HOLDING' } } },
      ],
    },
    select: { id: true },
  })
  return Boolean(open)
}

/**
 * Ẩn danh một tài khoản: xóa họ tên, SĐT, email, mật khẩu, ảnh, biển số và mô tả xe, thông báo;
 * đăng xuất mọi thiết bị. Hóa đơn, thanh toán, cọc chỉ còn số tiền và gắn với tài khoản đã ẩn danh.
 * SĐT và email được giải phóng nên người đó thuê lại sẽ có tài khoản mới.
 */
export async function anonymizeUser(userId, now = new Date()) {
  const cutoff = subtractMonths(vnToday(now), RETENTION_MONTHS)
  const passwordHash = await hashPassword(randomBytes(32).toString('hex')) // không ai biết mật khẩu này
  const mediaKeys = []
  const anonymized = await prisma.$transaction(async (tx) => {
    // Kiểm tra lại ngay trong transaction: nếu vừa được thêm vào một hợp đồng thì không ẩn danh
    const again = await tx.contractMember.findFirst({
      where: { userId, OR: [{ leftOn: null }, { leftOn: { gt: cutoff } }] },
      select: { id: true },
    })
    if (again) return false
    await tx.user.update({
      where: { id: userId },
      data: {
        fullName: ANONYMIZED_NAME,
        phone: `da-an-danh-${userId}`,
        email: null,
        avatarUrl: null,
        passwordHash,
        isActive: false,
        mustChangePassword: true,
        failedLoginCount: 0,
        lockedUntil: null,
        anonymizedAt: now,
      },
    })
    // Ghi chú gõ tay có thể chứa tên, SĐT: xóa ở hợp đồng do người đó đại diện, tiền cọc, và các khoản thanh toán
    // liên quan. Số tiền và lý do khấu trừ cọc được giữ lại để đối soát.
    const asRepresentative = { representativeId: userId }
    await tx.contract.updateMany({ where: asRepresentative, data: { note: null } })
    await tx.deposit.updateMany({ where: { contract: asRepresentative }, data: { note: null } })
    await tx.payment.updateMany({
      where: { OR: [{ submittedById: userId }, { invoice: { contract: asRepresentative } }] },
      data: { note: null },
    })
    // Nội dung chuyển khoản ngân hàng thường có họ tên người chuyển: xóa ở giao dịch gắn với hóa đơn của hợp đồng này
    await tx.bankTransaction.updateMany({
      where: { invoice: { contract: asRepresentative } },
      data: { content: '', referenceCode: null },
    })
    // Ảnh / video người đó đã tải lên (phiếu hỗ trợ, thông báo) và nội dung họ viết ở phiếu hỗ trợ
    const files = await tx.mediaFile.findMany({ where: { uploadedById: userId }, select: { storageKey: true } })
    mediaKeys.push(...files.map((f) => f.storageKey))
    await tx.mediaFile.deleteMany({ where: { uploadedById: userId } })
    await tx.ticketComment.updateMany({ where: { authorId: userId }, data: { body: 'Nội dung đã được xóa' } })
    await tx.ticket.updateMany({ where: { createdById: userId }, data: { ratingComment: null } })
    // Tin nhắn chat đã gửi: xóa nội dung (giữ dòng để thứ tự hội thoại của người khác không bị lệch)
    await tx.message.updateMany({ where: { senderId: userId }, data: { body: '' } })
    await tx.chatBlock.deleteMany({ where: { OR: [{ blockerId: userId }, { blockedId: userId }] } })
    // Mô tả bài chợ và lý do báo cáo là văn bản tự do có thể chứa tên, SĐT: xóa (tiêu đề món đồ giữ lại)
    await tx.listing.updateMany({ where: { sellerId: userId }, data: { description: '' } })
    await tx.listingReport.updateMany({ where: { reporterId: userId }, data: { reason: 'Nội dung đã được xóa' } })
    // Địa chỉ IP và trình duyệt trong nhật ký đăng nhập cũng là dữ liệu cá nhân; giữ lại hành động, bỏ dấu vết thiết bị
    await tx.auditLog.updateMany({ where: { actorId: userId }, data: { ip: null, userAgent: null } })
    await tx.refreshToken.deleteMany({ where: { userId } })
    await tx.pushSubscription.deleteMany({ where: { userId } })
    await tx.passwordResetToken.deleteMany({ where: { userId } })
    await tx.notification.deleteMany({ where: { userId } })
    // Xe của họ đều đã hủy khi bàn giao nên không vướng ràng buộc trùng biển số đang đăng ký
    await tx.$executeRaw`UPDATE "Vehicle" SET "plate" = 'AN-DANH-' || "id", "description" = NULL WHERE "ownerId" = ${userId}`
    await audit(null, 'USER_ANONYMIZED', { entity: 'User', entityId: userId, tx })
    return true
  })
  await removeFiles(mediaKeys) // xóa tệp trên đĩa sau khi bản ghi đã xóa
  return anonymized
}

/**
 * Tác vụ hằng ngày: ẩn danh mọi người thuê đã chuyển đi từ 2 tháng trở lên và không còn ở tòa nào.
 * Chạy lại nhiều lần vẫn an toàn. Lỗi ở một tài khoản không chặn các tài khoản khác.
 * @returns {Promise<{ anonymized: number, waiting: number, failed: number }>} `waiting` = đủ hạn nhưng còn việc tiền chưa xong
 */
export async function anonymizeFormerResidents(now = new Date()) {
  const cutoff = subtractMonths(vnToday(now), RETENTION_MONTHS)
  const candidates = await prisma.user.findMany({
    where: {
      role: 'TENANT',
      anonymizedAt: null,
      memberships: {
        some: {},
        // Không còn lượt ở nào đang mở, và lượt ở gần nhất đã kết thúc từ 2 tháng trước
        none: { OR: [{ leftOn: null }, { leftOn: { gt: cutoff } }] },
      },
    },
    select: { id: true },
    orderBy: { id: 'asc' },
  })
  const result = { anonymized: 0, waiting: 0, failed: 0 }
  for (const { id } of candidates) {
    try {
      if (await hasOpenMoney(prisma, id)) result.waiting++
      else if (await anonymizeUser(id, now)) result.anonymized++
      else result.waiting++
    } catch (error) {
      result.failed++
      logger.error({ err: error, userId: id }, 'Ẩn danh tài khoản thất bại')
    }
  }
  return result
}
