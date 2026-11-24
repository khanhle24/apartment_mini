// Đối chiếu chuyển khoản ngân hàng (webhook SePay) với hóa đơn. docs/SPEC.md mục 3.4.
// Quy tắc an toàn: chỉ tự ghi nhận khi khớp RÕ RÀNG một hóa đơn còn nợ và số tiền không vượt số còn nợ;
// mọi trường hợp còn lại vào hàng chờ cho quản lý, không tự ý ghi tiền.
import crypto from 'node:crypto'
import { z } from 'zod'
import { audit } from '../../lib/audit.js'
import { badRequest, conflict, HttpError, notFound, unauthorized } from '../../lib/errors.js'
import { notify } from '../../lib/notify.js'
import { paginate } from '../../lib/pagination.js'
import { prisma } from '../../lib/prisma.js'
import { formatPeriod } from '../../lib/time.js'
import { assertBuildingAccess } from '../../middleware/auth.js'
import { lockInvoice } from '../billing/invoices.service.js'
import { applyConfirmedAmount } from '../billing/payments.service.js'
import { matchInvoice, mayContainInvoiceCode } from './match.js'

const PROVIDER = 'SEPAY'
const PAYABLE = ['UNPAID', 'PARTIAL', 'OVERDUE']
const MAX_AMOUNT = 2_000_000_000

const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex')

const TXN_SELECT = {
  id: true,
  amount: true,
  content: true,
  occurredAt: true,
  status: true,
  reason: true,
  wrongAccount: true,
  handledAt: true,
  createdAt: true,
  invoice: { select: { id: true, code: true, room: { select: { code: true } } } },
}

// ───────────────────────────── Khóa webhook ─────────────────────────────

export async function getWebhookInfo(access, buildingId) {
  assertBuildingAccess(access, buildingId)
  const hook = await prisma.bankWebhook.findUnique({
    where: { buildingId },
    select: { createdAt: true, lastUsedAt: true },
  })
  return { configured: Boolean(hook), createdAt: hook?.createdAt ?? null, lastUsedAt: hook?.lastUsedAt ?? null }
}

/** Tạo khóa mới (khóa cũ hết hiệu lực). Khóa gốc chỉ trả về MỘT lần, DB chỉ giữ bản băm. */
export async function rotateWebhookKey(req, buildingId) {
  assertBuildingAccess(req.access, buildingId)
  const key = `whk_${crypto.randomBytes(32).toString('base64url')}`
  await prisma.$transaction(async (tx) => {
    await tx.bankWebhook.upsert({
      where: { buildingId },
      create: { buildingId, keyHash: sha256(key) },
      update: { keyHash: sha256(key), createdAt: new Date(), lastUsedAt: null },
    })
    await audit(req, 'BANK_WEBHOOK_KEY_ROTATED', { entity: 'Building', entityId: buildingId, buildingId, tx })
  })
  return { key }
}

export async function disableWebhook(req, buildingId) {
  assertBuildingAccess(req.access, buildingId)
  await prisma.$transaction(async (tx) => {
    await tx.bankWebhook.deleteMany({ where: { buildingId } })
    await audit(req, 'BANK_WEBHOOK_DISABLED', { entity: 'Building', entityId: buildingId, buildingId, tx })
  })
}

// ───────────────────────────── Nhận webhook (công khai, xác thực bằng khóa) ─────────────────────────────

/** Dữ liệu SePay gửi (chỉ lấy trường cần dùng; trường lạ bị bỏ). */
const sepayBody = z.object({
  id: z.union([z.number().int().nonnegative(), z.string().min(1).max(64)]),
  transferType: z.string().max(10),
  transferAmount: z.number().int().positive().max(MAX_AMOUNT),
  accountNumber: z.string().max(40).nullish(),
  content: z.string().max(1000).nullish(),
  transactionDate: z.string().max(30).nullish(),
  referenceCode: z.string().max(100).nullish(),
})

/** SePay gửi giờ Việt Nam dạng "YYYY-MM-DD HH:mm:ss". Sai định dạng thì lấy giờ nhận. */
function parseOccurredAt(text) {
  const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})$/.exec(text ?? '')
  const date = match ? new Date(`${match[1]}T${match[2]}+07:00`) : null
  return date && !Number.isNaN(date.getTime()) ? date : new Date()
}

/** Kiểm tra khóa webhook của tòa. Mọi lỗi trả cùng một thông báo để không lộ tòa nào tồn tại. */
async function authenticate(buildingId, presentedKey) {
  const hook = await prisma.bankWebhook.findUnique({ where: { buildingId } })
  // Luôn băm và so sánh dù không có tòa → thời gian phản hồi như nhau
  const given = Buffer.from(sha256(presentedKey ?? ''), 'hex')
  const expected = Buffer.from(hook?.keyHash ?? sha256('khong-co-khoa'), 'hex')
  const ok = crypto.timingSafeEqual(given, expected) && Boolean(hook)
  if (!ok) throw unauthorized('Khóa webhook không đúng')
  await prisma.bankWebhook.update({ where: { buildingId }, data: { lastUsedAt: new Date() } })
}

/**
 * Xử lý một giao dịch SePay báo về. Idempotent theo (tòa, nhà cung cấp, mã giao dịch):
 * gửi lại cùng giao dịch (SePay thử lại khi chưa nhận được phản hồi) không ghi tiền lần hai.
 * @returns {Promise<{ result: 'matched'|'unmatched'|'duplicate'|'ignored' }>}
 */
export async function receiveSepay(req, buildingId, presentedKey, rawBody) {
  await authenticate(buildingId, presentedKey)
  const parsed = sepayBody.safeParse(rawBody)
  if (!parsed.success) throw badRequest('Dữ liệu webhook không hợp lệ')
  const data = parsed.data
  if (data.transferType.toLowerCase() !== 'in') return { result: 'ignored' } // tiền ra: không liên quan

  const building = await prisma.building.findUnique({ where: { id: buildingId }, select: { bankAccountNo: true } })
  const base = {
    buildingId,
    provider: PROVIDER,
    externalId: String(data.id),
    amount: data.transferAmount,
    content: (data.content ?? '').trim().slice(0, 300),
    referenceCode: data.referenceCode?.slice(0, 100) ?? null,
    occurredAt: parseOccurredAt(data.transactionDate),
  }

  // Tài khoản nhận phải đúng tài khoản đã khai trong Cài đặt tòa
  const digits = (text) => String(text ?? '').replace(/\s+/g, '')
  const sameAccount =
    building?.bankAccountNo && data.accountNumber && digits(building.bankAccountNo) === digits(data.accountNumber)

  try {
    return await prisma.$transaction(async (tx) => {
      const txn = await tx.bankTransaction.create({
        data: { ...base, status: 'UNMATCHED', wrongAccount: !sameAccount },
      })
      const outcome = sameAccount
        ? await tryMatch(req, tx, txn)
        : { reason: 'Số tài khoản nhận không khớp với cài đặt tòa' }
      if (outcome.matched) return { result: 'matched' }
      await tx.bankTransaction.update({ where: { id: txn.id }, data: { reason: outcome.reason } })
      // Chỉ báo khi nội dung trông như thanh toán hóa đơn. Khoản khác (tiền cá nhân của chủ tài khoản) vẫn lưu
      // để đối soát nhưng không báo từng lần, tránh làm phiền và lộ giao dịch riêng tư cho mọi quản lý.
      if (mayContainInvoiceCode(txn.content)) await notifyManagers(tx, buildingId)
      return { result: 'unmatched' }
    })
  } catch (error) {
    // Cùng giao dịch gửi lại (kể cả hai lần gửi đồng thời): đã xử lý, báo thành công để nhà cung cấp ngừng thử lại
    if (error?.code === 'P2002') return { result: 'duplicate' }
    throw error
  }
}

async function tryMatch(req, tx, txn) {
  if (!mayContainInvoiceCode(txn.content)) return { reason: 'Nội dung chuyển khoản không có mã hóa đơn' }
  // Mã hóa đơn đã phát hành — kể cả đã trả đủ để báo đúng lý do
  const candidates = await tx.invoice.findMany({
    where: { buildingId: txn.buildingId, status: { in: [...PAYABLE, 'PAID'] } },
    select: { id: true, code: true },
  })
  const found = matchInvoice(txn.content, candidates)
  if (!found) return { reason: 'Không tìm thấy hóa đơn khớp với nội dung chuyển khoản' }
  if (found.ambiguous) return { reason: 'Nội dung chuyển khoản khớp nhiều hóa đơn' }
  return applyToInvoice(req, tx, txn, found.invoice.id)
}

/**
 * Ghi nhận giao dịch vào hóa đơn (tự động hoặc do quản lý chọn tay).
 * Trả { matched: true } hoặc { reason } nếu không ghi được (vd. vượt số còn nợ).
 */
async function applyToInvoice(req, tx, txn, invoiceId, { actorId = null } = {}) {
  await lockInvoice(tx, invoiceId)
  const invoice = await tx.invoice.findUnique({
    where: { id: invoiceId },
    include: { room: { select: { code: true } } },
  })
  if (!invoice || invoice.buildingId !== txn.buildingId) return { reason: 'Không tìm thấy hóa đơn' }
  if (!PAYABLE.includes(invoice.status)) {
    return { reason: invoice.status === 'PAID' ? 'Hóa đơn đã thanh toán đủ' : 'Hóa đơn không còn nhận thanh toán' }
  }
  const remaining = invoice.total - invoice.paidAmount
  if (txn.amount > remaining) return { reason: `Số tiền vượt số còn nợ của hóa đơn ${invoice.code}` }

  const payment = await tx.payment.create({
    data: {
      invoiceId,
      amount: txn.amount,
      method: 'BANK_TRANSFER',
      status: 'CONFIRMED',
      bankTxnRef: `${txn.provider}:${txn.buildingId}:${txn.externalId}`,
      note: actorId ? 'Quản lý gán từ giao dịch ngân hàng' : 'Tự động đối chiếu từ ngân hàng',
      confirmedById: actorId,
      confirmedAt: new Date(),
    },
    select: { id: true },
  })
  await applyConfirmedAmount(tx, invoice, txn.amount)
  // Hóa đơn đã trả đủ: các khoản người thuê báo trước đó không còn ý nghĩa, đóng lại để không treo ở hàng chờ
  if (txn.amount === remaining) {
    const pendings = await tx.payment.findMany({
      where: { invoiceId, status: 'PENDING' },
      select: { id: true, note: true },
    })
    for (const pending of pendings) {
      // Giữ ghi chú của người thuê, nối thêm lý do đóng
      const note = [pending.note, 'Đã gộp vào khoản ngân hàng: hóa đơn đã được thanh toán đủ qua ngân hàng']
        .filter(Boolean)
        .join(' — ')
      await tx.payment.update({
        where: { id: pending.id },
        data: { status: 'REJECTED', note: note.slice(0, 500), confirmedAt: new Date() },
      })
    }
  }
  await tx.bankTransaction.update({
    where: { id: txn.id },
    data: {
      status: 'MATCHED',
      reason: null,
      invoiceId,
      paymentId: payment.id,
      handledById: actorId,
      handledAt: actorId ? new Date() : null,
    },
  })
  await audit(req, actorId ? 'BANK_TXN_ASSIGNED' : 'PAYMENT_AUTO_CONFIRMED', {
    entity: 'Payment',
    entityId: payment.id,
    buildingId: invoice.buildingId,
    meta: { invoice: invoice.code, amount: txn.amount, provider: txn.provider },
    tx,
  })
  await notify(tx, [invoice.recipientId], {
    type: 'PAYMENT_CONFIRMED',
    title: `Đã ghi nhận thanh toán hóa đơn tháng ${formatPeriod(invoice.period)} phòng ${invoice.room.code}`,
    link: `/invoices/${invoiceId}`,
  })
  return { matched: true }
}

async function notifyManagers(tx, buildingId) {
  const managers = await tx.buildingManager.findMany({ where: { buildingId }, select: { userId: true } })
  await notify(
    tx,
    managers.map((m) => m.userId),
    { type: 'BANK_TXN_UNMATCHED', title: 'Có giao dịch chuyển khoản chưa khớp hóa đơn', link: '/billing?tab=bank' },
  )
}

// ───────────────────────────── Hàng chờ cho quản lý ─────────────────────────────

export function listTransactions(access, { buildingId, status, ...pagination }) {
  assertBuildingAccess(access, buildingId)
  return paginate(
    prisma.bankTransaction,
    { where: { buildingId, status }, select: TXN_SELECT, orderBy: { id: 'desc' } },
    pagination,
  )
}

async function loadTransaction(req, tx, id) {
  const txn = await tx.bankTransaction.findUnique({ where: { id } })
  if (!txn) throw notFound('Không tìm thấy giao dịch')
  assertBuildingAccess(req.access, txn.buildingId)
  return txn
}

/** Quản lý chọn hóa đơn cho giao dịch chưa khớp. Lỗi (vượt số nợ, đã trả đủ...) báo rõ và không ghi gì. */
export async function assignTransaction(req, id, invoiceId) {
  return prisma.$transaction(async (tx) => {
    await loadTransaction(req, tx, id)
    await tx.$queryRaw`SELECT id FROM "BankTransaction" WHERE id = ${id} FOR UPDATE`
    const txn = await tx.bankTransaction.findUniqueOrThrow({ where: { id } })
    if (txn.status !== 'UNMATCHED') throw conflict('Giao dịch này đã được xử lý')
    if (txn.wrongAccount) {
      throw conflict(
        'Giao dịch này không vào tài khoản đã khai của tòa nên không thể gán vào hóa đơn. Hãy kiểm tra số tài khoản trong Cài đặt tòa, hoặc bấm "Bỏ qua".',
      )
    }
    const outcome = await applyToInvoice(req, tx, txn, invoiceId, { actorId: req.access.userId })
    if (!outcome.matched) throw new HttpError(409, outcome.reason)
    return { ok: true }
  })
}

/** Quản lý đánh dấu đã xử lý ngoài hệ thống (vd. hoàn tiền, tiền không phải của hóa đơn). */
export async function dismissTransaction(req, id) {
  return prisma.$transaction(async (tx) => {
    const txn = await loadTransaction(req, tx, id)
    const { count } = await tx.bankTransaction.updateMany({
      where: { id, status: 'UNMATCHED' },
      data: { status: 'DISMISSED', handledById: req.access.userId, handledAt: new Date() },
    })
    if (!count) throw conflict('Giao dịch này đã được xử lý')
    await audit(req, 'BANK_TXN_DISMISSED', {
      entity: 'BankTransaction',
      entityId: id,
      buildingId: txn.buildingId,
      meta: { amount: txn.amount },
      tx,
    })
    return { ok: true }
  })
}
