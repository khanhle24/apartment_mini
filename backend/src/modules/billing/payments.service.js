// Thanh toán hóa đơn: người thuê báo đã chuyển khoản, quản lý xác nhận / từ chối / ghi nhận tiền mặt.
// docs/SPEC.md mục 3.4. Mỗi lần trả là một bản ghi; hỗ trợ trả một phần.
import { audit } from '../../lib/audit.js'
import { badRequest, conflict, notFound } from '../../lib/errors.js'
import { notify } from '../../lib/notify.js'
import { paginate } from '../../lib/pagination.js'
import { prisma } from '../../lib/prisma.js'
import { formatPeriod } from '../../lib/time.js'
import { assertBuildingAccess } from '../../middleware/auth.js'
import { lockInvoice, statusFor } from './invoices.service.js'

const PAYABLE = ['UNPAID', 'PARTIAL', 'OVERDUE']
const MAX_PENDING = 5

const PAYMENT_SELECT = {
  id: true,
  invoiceId: true,
  amount: true,
  method: true,
  status: true,
  note: true,
  createdAt: true,
  confirmedAt: true,
  submittedBy: { select: { id: true, fullName: true } },
  invoice: { select: { code: true, period: true, total: true, paidAmount: true, room: { select: { code: true } } } },
}

/**
 * Ghi một khoản thanh toán cho hóa đơn.
 *  - Người thuê (đang ở đúng hợp đồng): tạo khoản CHỜ XÁC NHẬN.
 *  - Quản lý / admin: ghi nhận và XÁC NHẬN luôn (tiền mặt hoặc đã đối chiếu chuyển khoản).
 */
export async function recordPayment(req, invoiceId, { amount, method, note }) {
  const isStaff = req.access.role !== 'TENANT'
  return prisma.$transaction(async (tx) => {
    await lockInvoice(tx, invoiceId)
    const invoice = await tx.invoice.findUnique({
      where: { id: invoiceId },
      include: { room: { select: { code: true } } },
    })
    if (!invoice) throw notFound('Không tìm thấy hóa đơn')
    if (isStaff) assertBuildingAccess(req.access, invoice.buildingId)
    else if (req.access.residency?.contractId !== invoice.contractId) throw notFound('Không tìm thấy hóa đơn')

    if (!PAYABLE.includes(invoice.status)) {
      throw conflict(invoice.status === 'PAID' ? 'Hóa đơn đã thanh toán đủ' : 'Hóa đơn này không nhận thanh toán')
    }
    const remaining = invoice.total - invoice.paidAmount
    if (amount > remaining) throw badRequest(`Số tiền vượt quá số còn nợ (${remaining.toLocaleString('vi-VN')}đ)`)

    if (!isStaff) {
      const pending = await tx.payment.count({ where: { invoiceId, status: 'PENDING' } })
      if (pending >= MAX_PENDING)
        throw conflict('Đang có nhiều khoản chờ quản lý xác nhận. Vui lòng đợi xác nhận rồi báo tiếp.')
      const payment = await tx.payment.create({
        data: { invoiceId, amount, method: 'BANK_TRANSFER', status: 'PENDING', note, submittedById: req.access.userId },
        select: PAYMENT_SELECT,
      })
      await audit(req, 'PAYMENT_REPORTED', {
        entity: 'Payment',
        entityId: payment.id,
        buildingId: invoice.buildingId,
        meta: { invoice: invoice.code, amount },
        tx,
      })
      // Báo quản lý của tòa có khoản chờ xác nhận (không nêu số tiền)
      const managers = await tx.buildingManager.findMany({
        where: { buildingId: invoice.buildingId },
        select: { userId: true },
      })
      await notify(
        tx,
        managers.map((m) => m.userId),
        {
          type: 'PAYMENT_REPORTED',
          title: `Phòng ${invoice.room.code} báo đã chuyển khoản hóa đơn tháng ${formatPeriod(invoice.period)}`,
          link: '/billing?tab=payments',
        },
      )
      return payment
    }

    const payment = await tx.payment.create({
      data: {
        invoiceId,
        amount,
        method,
        status: 'CONFIRMED',
        note,
        submittedById: req.access.userId,
        confirmedById: req.access.userId,
        confirmedAt: new Date(),
      },
      select: PAYMENT_SELECT,
    })
    await applyConfirmedAmount(tx, invoice, amount)
    await audit(req, 'PAYMENT_RECORDED', {
      entity: 'Payment',
      entityId: payment.id,
      buildingId: invoice.buildingId,
      meta: { invoice: invoice.code, amount, method },
      tx,
    })
    await notify(tx, [invoice.recipientId], {
      type: 'PAYMENT_CONFIRMED',
      title: `Đã ghi nhận thanh toán hóa đơn tháng ${formatPeriod(invoice.period)} phòng ${invoice.room.code}`,
      link: `/invoices/${invoiceId}`,
    })
    return payment
  })
}

/** Cộng tiền đã thu vào hóa đơn và cập nhật trạng thái (đủ → Đã thanh toán, quá hạn → Quá hạn, ...). */
export async function applyConfirmedAmount(tx, invoice, amount) {
  const paid = invoice.paidAmount + amount
  await tx.invoice.update({
    where: { id: invoice.id },
    data: { paidAmount: paid, status: statusFor({ total: invoice.total, paid, dueDate: invoice.dueDate }) },
  })
}

async function loadPending(req, tx, paymentId) {
  const found = await tx.payment.findUnique({ where: { id: paymentId }, select: { invoiceId: true } })
  if (!found) throw notFound('Không tìm thấy khoản thanh toán')
  await lockInvoice(tx, found.invoiceId)
  const payment = await tx.payment.findUnique({
    where: { id: paymentId },
    include: { invoice: { include: { room: { select: { code: true } } } } },
  })
  assertBuildingAccess(req.access, payment.invoice.buildingId)
  if (payment.status !== 'PENDING') throw conflict('Khoản thanh toán này đã được xử lý')
  return payment
}

/** Quản lý xác nhận khoản người thuê báo; có thể nhập lại số tiền thực nhận (khác số người thuê khai). */
export async function confirmPayment(req, paymentId, { amount }) {
  return prisma.$transaction(async (tx) => {
    const payment = await loadPending(req, tx, paymentId)
    const invoice = payment.invoice
    if (!PAYABLE.includes(invoice.status)) throw conflict('Hóa đơn không còn nhận thanh toán')
    const actual = amount ?? payment.amount
    const remaining = invoice.total - invoice.paidAmount
    if (actual > remaining) throw badRequest(`Số tiền vượt quá số còn nợ (${remaining.toLocaleString('vi-VN')}đ)`)

    const note =
      actual !== payment.amount
        ? [
            payment.note,
            `Người thuê báo ${payment.amount.toLocaleString('vi-VN')}đ, thực nhận ${actual.toLocaleString('vi-VN')}đ`,
          ]
            .filter(Boolean)
            .join(' · ')
        : payment.note
    await tx.payment.update({
      where: { id: paymentId },
      data: { status: 'CONFIRMED', amount: actual, note, confirmedById: req.access.userId, confirmedAt: new Date() },
    })
    await applyConfirmedAmount(tx, invoice, actual)
    await audit(req, 'PAYMENT_CONFIRMED', {
      entity: 'Payment',
      entityId: paymentId,
      buildingId: invoice.buildingId,
      meta: { invoice: invoice.code, claimed: payment.amount, amount: actual },
      tx,
    })
    await notify(tx, [payment.submittedById, invoice.recipientId], {
      type: 'PAYMENT_CONFIRMED',
      title: `Đã xác nhận thanh toán hóa đơn tháng ${formatPeriod(invoice.period)} phòng ${invoice.room.code}`,
      link: `/invoices/${invoice.id}`,
    })
    return { amount: actual }
  })
}

export async function rejectPayment(req, paymentId, { reason }) {
  return prisma.$transaction(async (tx) => {
    const payment = await loadPending(req, tx, paymentId)
    await tx.payment.update({
      where: { id: paymentId },
      data: {
        status: 'REJECTED',
        note: [payment.note, `Từ chối: ${reason}`].filter(Boolean).join(' · '),
        confirmedById: req.access.userId,
        confirmedAt: new Date(),
      },
    })
    await audit(req, 'PAYMENT_REJECTED', {
      entity: 'Payment',
      entityId: paymentId,
      buildingId: payment.invoice.buildingId,
      meta: { invoice: payment.invoice.code, amount: payment.amount, reason },
      tx,
    })
    await notify(tx, [payment.submittedById], {
      type: 'PAYMENT_REJECTED',
      title: `Khoản thanh toán hóa đơn tháng ${formatPeriod(payment.invoice.period)} chưa được xác nhận`,
      body: reason,
      link: `/invoices/${payment.invoiceId}`,
    })
  })
}

/** Hàng chờ cho quản lý: các khoản thanh toán theo trạng thái (mặc định chờ xác nhận). */
export async function listPayments(access, { buildingId, status, ...pagination }) {
  assertBuildingAccess(access, buildingId)
  return paginate(
    prisma.payment,
    { where: { invoice: { buildingId }, status }, select: PAYMENT_SELECT, orderBy: { id: 'desc' } },
    pagination,
  )
}
