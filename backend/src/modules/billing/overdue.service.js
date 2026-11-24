import { audit } from '../../lib/audit.js'
import { notify } from '../../lib/notify.js'
import { prisma } from '../../lib/prisma.js'
import { formatPeriod, vnToday } from '../../lib/time.js'

/**
 * Chuyển hóa đơn Chưa thanh toán / Trả một phần đã quá hạn sang "Quá hạn" và báo người đại diện.
 * Chạy mỗi ngày (xem server.js). Chạy lại nhiều lần vẫn an toàn.
 * @returns {Promise<number>} số hóa đơn vừa chuyển
 */
export async function markOverdueInvoices(now = new Date()) {
  const today = vnToday(now)
  const due = await prisma.invoice.findMany({
    where: { status: { in: ['UNPAID', 'PARTIAL'] }, dueDate: { lt: today } },
    select: { id: true, period: true, recipientId: true, room: { select: { code: true } } },
  })
  if (!due.length) return 0
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.invoice.updateMany({
      where: { id: { in: due.map((d) => d.id) }, status: { in: ['UNPAID', 'PARTIAL'] } },
      data: { status: 'OVERDUE' },
    })
    for (const invoice of due) {
      await notify(tx, [invoice.recipientId], {
        type: 'INVOICE_OVERDUE',
        title: `Hóa đơn tháng ${formatPeriod(invoice.period)} phòng ${invoice.room.code} đã quá hạn`,
        link: `/invoices/${invoice.id}`,
      })
    }
    await audit(null, 'INVOICES_MARKED_OVERDUE', { meta: { count }, tx })
    return count
  })
}

const REMIND_DAYS = 3

/**
 * Nhắc người đại diện khi hóa đơn còn ≤ 3 ngày là đến hạn mà chưa trả đủ. Mỗi hóa đơn chỉ nhắc một lần
 * (chạy lại, hoặc server tắt vài ngày rồi bật, đều không nhắc trùng). Chạy mỗi ngày cùng việc đánh dấu quá hạn.
 * @returns {Promise<number>} số lời nhắc đã tạo
 */
export async function remindDueSoon(now = new Date()) {
  const today = vnToday(now)
  const limit = new Date(today.getTime() + REMIND_DAYS * 86_400_000)
  const soon = await prisma.invoice.findMany({
    where: { status: { in: ['UNPAID', 'PARTIAL'] }, dueDate: { gte: today, lte: limit } },
    select: { id: true, period: true, recipientId: true, room: { select: { code: true } } },
  })
  let created = 0
  for (const invoice of soon) {
    const link = `/invoices/${invoice.id}`
    const already = await prisma.notification.findFirst({
      where: { userId: invoice.recipientId, type: 'INVOICE_DUE_SOON', link },
      select: { id: true },
    })
    if (already) continue
    await notify(prisma, [invoice.recipientId], {
      type: 'INVOICE_DUE_SOON',
      title: `Hóa đơn tháng ${formatPeriod(invoice.period)} phòng ${invoice.room.code} sắp đến hạn thanh toán`,
      link,
    })
    created++
  }
  return created
}
