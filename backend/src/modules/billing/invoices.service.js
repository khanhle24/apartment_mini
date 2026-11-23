// Hóa đơn hằng tháng: tạo nháp, tính lại, phát hành, hủy, điều chỉnh, xem. docs/SPEC.md mục 3.
import { audit } from '../../lib/audit.js'
import { badRequest, conflict, HttpError, notFound } from '../../lib/errors.js'
import { notify } from '../../lib/notify.js'
import { paginate } from '../../lib/pagination.js'
import { prisma } from '../../lib/prisma.js'
import {
  formatPeriod,
  lastDayOf,
  monthStart,
  periodInstants,
  periodOf,
  presentInPeriod,
  vnToday,
} from '../../lib/time.js'
import { assertBuildingAccess } from '../../middleware/auth.js'
import { calculateInvoice, invoiceCode } from './calculate.js'
import { loadPrices } from './pricing.js'
import { vietQrUrl } from './qr.js'

const ITEM_ORDER = [
  'RENT',
  'ELECTRICITY',
  'WATER',
  'HYGIENE',
  'PARKING',
  'LAUNDRY',
  'INTERNET',
  'ELEVATOR',
  'ADJUSTMENT',
]
const PAYABLE = ['UNPAID', 'PARTIAL', 'OVERDUE']
// Cột tiền là Int 32 bit: tổng vượt mức này là nhập nhầm chỉ số/giá, báo lỗi rõ thay vì lỗi cơ sở dữ liệu
const MAX_TOTAL = 2_000_000_000
const assertTotalInRange = (total) => {
  if (total > MAX_TOTAL) throw badRequest('Tổng hóa đơn quá lớn. Hãy kiểm tra lại chỉ số điện nước và đơn giá.')
}

// ───────────────────────────── Tiện ích ─────────────────────────────

/** Khóa dòng hóa đơn trong transaction: các thao tác tiền trên cùng hóa đơn chạy lần lượt, không chồng nhau. */
export async function lockInvoice(tx, id) {
  await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id = ${id} FOR UPDATE`
}

/**
 * Trạng thái hóa đơn đã phát hành theo số tiền đã thu và hạn:
 * đủ tiền → Đã thanh toán; quá hạn → Quá hạn; đã trả một phần → Trả một phần; còn lại → Chưa thanh toán.
 */
export function statusFor({ total, paid, dueDate }, today = vnToday()) {
  if (paid >= total) return 'PAID'
  if (dueDate < today) return 'OVERDUE'
  return paid > 0 ? 'PARTIAL' : 'UNPAID'
}

const dueDateFor = (period, dueDay) => new Date(Date.UTC(period.getUTCFullYear(), period.getUTCMonth() + 1, dueDay))

/** Hợp đồng có người ở ít nhất một ngày trong kỳ, kèm chỉ số và hóa đơn (chưa hủy) của kỳ đó. */
export function contractsInPeriod(db, buildingId, period) {
  return db.contract.findMany({
    where: {
      buildingId,
      members: { some: { joinedOn: { lte: lastDayOf(period) }, OR: [{ leftOn: null }, { leftOn: { gte: period } }] } },
    },
    include: {
      room: { select: { id: true, code: true } },
      building: { select: { invoiceDueDay: true } },
      representative: { select: { id: true, fullName: true } },
      members: true,
      meterReadings: { where: { period } },
      invoices: {
        where: { period, status: { not: 'CANCELLED' } },
        select: { id: true, code: true, status: true, total: true },
      },
    },
    orderBy: { room: { code: 'asc' } },
  })
}

/** Số người, số người có xe và các dòng tiền của một hợp đồng trong kỳ. */
async function computeParts(db, contract, period, reading, prices) {
  const present = contract.members.filter((m) => presentInPeriod(m, period))
  const { start, end } = periodInstants(period)
  const vehicles = present.length
    ? await db.vehicle.findMany({
        where: {
          memberId: { in: present.map((m) => m.id) },
          approvedAt: { not: null, lt: end },
          OR: [{ deactivatedAt: null }, { deactivatedAt: { gte: start } }],
        },
        select: { ownerId: true },
      })
    : []
  const parkingCount = new Set(vehicles.map((v) => v.ownerId)).size
  const calc = calculateInvoice({ rent: contract.rent, reading, peopleCount: present.length, parkingCount, prices })
  return { ...calc, peopleCount: present.length, parkingCount }
}

async function uniqueCode(tx, period, roomCode) {
  for (let attempt = 1; attempt <= 50; attempt++) {
    const code = invoiceCode(period, roomCode, attempt)
    if (!(await tx.invoice.findUnique({ where: { code }, select: { id: true } }))) return code
  }
  throw conflict('Không tạo được mã hóa đơn duy nhất')
}

const itemData = (invoiceId, items) =>
  items.map(({ code, label, quantity, unitPrice, amount, detail }) => ({
    invoiceId,
    code,
    label,
    quantity,
    unitPrice,
    amount,
    detail: detail ?? null,
  }))

// ───────────────────────── Tạo / tính lại nháp ─────────────────────────

export async function createDraft(tx, contract, period, reading, prices) {
  const parts = await computeParts(tx, contract, period, reading, prices)
  assertTotalInRange(parts.total)
  const code = await uniqueCode(tx, period, contract.room.code)
  const invoice = await tx.invoice.create({
    data: {
      code,
      buildingId: contract.buildingId,
      roomId: contract.roomId,
      contractId: contract.id,
      meterReadingId: reading.id,
      period,
      status: 'DRAFT',
      peopleCount: parts.peopleCount,
      parkingCount: parts.parkingCount,
      total: parts.total,
      dueDate: dueDateFor(period, contract.building.invoiceDueDay),
      recipientId: contract.representativeId,
    },
  })
  await tx.invoiceItem.createMany({ data: itemData(invoice.id, parts.items) })
  return invoice
}

/**
 * Tính lại hóa đơn NHÁP theo dữ liệu hiện tại (chỉ số, đơn giá, người ở, xe, giá phòng, người đại diện).
 * Giữ nguyên các dòng điều chỉnh do quản lý thêm. Trả về tổng mới và người nhận.
 */
export async function rebuildDraft(tx, id) {
  const invoice = await tx.invoice.findUniqueOrThrow({
    where: { id },
    include: {
      items: true,
      meterReading: true,
      contract: { include: { members: true, building: { select: { invoiceDueDay: true } } } },
    },
  })
  if (invoice.status !== 'DRAFT') throw conflict('Hóa đơn đã phát hành, không tính lại được')
  if (!invoice.meterReading) throw badRequest('Hóa đơn nháp chưa có chỉ số điện nước')

  const prices = await loadPrices(tx, invoice.buildingId, invoice.period)
  const parts = await computeParts(tx, invoice.contract, invoice.period, invoice.meterReading, prices)
  const adjustments = invoice.items.filter((i) => i.code === 'ADJUSTMENT').reduce((sum, i) => sum + i.amount, 0)
  const total = parts.total + adjustments
  if (total < 0) throw badRequest('Tổng hóa đơn không được âm. Hãy xem lại các dòng điều chỉnh.')
  assertTotalInRange(total)

  await tx.invoiceItem.deleteMany({ where: { invoiceId: id, code: { not: 'ADJUSTMENT' } } })
  await tx.invoiceItem.createMany({ data: itemData(id, parts.items) })
  const recipientId = invoice.contract.representativeId
  const dueDate = dueDateFor(invoice.period, invoice.contract.building.invoiceDueDay)
  await tx.invoice.update({
    where: { id },
    data: { total, peopleCount: parts.peopleCount, parkingCount: parts.parkingCount, recipientId, dueDate },
  })
  return { total, recipientId, dueDate }
}

/** Tính lại mọi hóa đơn nháp của tòa từ một kỳ trở đi (sau khi đổi bảng giá). */
export async function recalculateDraftsFrom(tx, _req, buildingId, fromPeriod) {
  const drafts = await tx.invoice.findMany({
    where: { buildingId, status: 'DRAFT', period: { gte: fromPeriod } },
    select: { id: true },
  })
  for (const draft of drafts) await rebuildDraft(tx, draft.id)
  return drafts.length
}

/** Tạo hóa đơn nháp cho mọi hợp đồng đã đủ chỉ số và chưa có hóa đơn trong kỳ. */
export async function generateInvoices(req, { buildingId, period }) {
  assertBuildingAccess(req.access, buildingId)
  if (period > periodOf()) throw badRequest('Chưa đến kỳ này')
  return prisma.$transaction(async (tx) => {
    const prices = await loadPrices(tx, buildingId, period)
    const created = []
    const noReading = []
    const failed = []
    let existing = 0
    for (const contract of await contractsInPeriod(tx, buildingId, period)) {
      if (contract.invoices.length) existing++
      else if (!contract.meterReadings.length) noReading.push(contract.room.code)
      else {
        try {
          created.push((await createDraft(tx, contract, period, contract.meterReadings[0], prices)).code)
        } catch (error) {
          // Lỗi dữ liệu của một phòng (vd. nhập nhầm chỉ số) không chặn các phòng còn lại; lỗi hệ thống thì dừng hết
          if (!(error instanceof HttpError)) throw error
          failed.push({ room: contract.room.code, message: error.message })
        }
      }
    }
    await audit(req, 'INVOICES_GENERATED', {
      entity: 'Building',
      entityId: buildingId,
      buildingId,
      meta: { period: formatPeriod(period), created: created.length },
      tx,
    })
    return { created: created.length, existing, noReading, failed }
  })
}

// ───────────────────────── Phát hành / hủy / xóa nháp / điều chỉnh ─────────────────────────

async function loadForStaff(req, tx, id) {
  await lockInvoice(tx, id)
  const invoice = await tx.invoice.findUnique({ where: { id }, include: { room: { select: { code: true } } } })
  if (!invoice) throw notFound('Không tìm thấy hóa đơn')
  assertBuildingAccess(req.access, invoice.buildingId)
  return invoice
}

/**
 * Phát hành một hóa đơn nháp. Luôn tính lại ngay trước khi phát hành; nếu tổng khác số quản lý đã xem
 * (`expectedTotal`) thì KHÔNG phát hành, chỉ cập nhật nháp để xem lại ({ issued: false }).
 */
export async function issueInvoice(req, id, expectedTotal) {
  return prisma.$transaction(async (tx) => {
    const invoice = await loadForStaff(req, tx, id)
    if (invoice.status !== 'DRAFT') throw conflict('Hóa đơn đã được phát hành hoặc đã hủy')
    const { total, recipientId, dueDate } = await rebuildDraft(tx, id)
    if (expectedTotal !== undefined && total !== expectedTotal) return { issued: false, total, id, code: invoice.code }

    await tx.invoice.update({
      where: { id },
      data: {
        status: statusFor({ total, paid: 0, dueDate }),
        issuedAt: new Date(),
        issuedById: req.access.userId,
        recipientId,
      },
    })
    await notify(tx, [recipientId], {
      type: 'INVOICE_ISSUED',
      title: `Hóa đơn tháng ${formatPeriod(invoice.period)} phòng ${invoice.room.code}`,
      link: `/invoices/${id}`,
    })
    await audit(req, 'INVOICE_ISSUED', {
      entity: 'Invoice',
      entityId: id,
      buildingId: invoice.buildingId,
      meta: { code: invoice.code, total },
      tx,
    })
    return { issued: true, total, id, code: invoice.code }
  })
}

/** Phát hành tất cả hóa đơn nháp của kỳ. Hóa đơn nào vừa thay đổi so với bản đã xem thì bỏ qua để xem lại. */
export async function issueAll(req, { buildingId, period }) {
  assertBuildingAccess(req.access, buildingId)
  const drafts = await prisma.invoice.findMany({
    where: { buildingId, period, status: 'DRAFT' },
    select: { id: true, code: true, total: true },
    orderBy: { code: 'asc' },
  })
  const result = { issued: 0, changed: [], failed: [] }
  for (const draft of drafts) {
    try {
      const r = await issueInvoice(req, draft.id, draft.total)
      if (r.issued) result.issued++
      else result.changed.push(draft.code)
    } catch (error) {
      // Không trả nguyên văn lỗi hệ thống (có thể chứa chi tiết truy vấn) cho trình duyệt
      result.failed.push({ code: draft.code, message: error instanceof HttpError ? error.message : 'Lỗi hệ thống' })
    }
  }
  return result
}

/** Hủy hóa đơn đã phát hành khi tạo sai. Không hủy được nếu đã có thanh toán (kể cả đang chờ xác nhận). */
export async function cancelInvoice(req, id, reason) {
  return prisma.$transaction(async (tx) => {
    const invoice = await loadForStaff(req, tx, id)
    if (!PAYABLE.includes(invoice.status)) {
      throw conflict(
        invoice.status === 'PAID' ? 'Hóa đơn đã thanh toán đủ, không hủy được' : 'Hóa đơn không ở trạng thái hủy được',
      )
    }
    const payments = await tx.payment.count({ where: { invoiceId: id, status: { not: 'REJECTED' } } })
    if (payments > 0) {
      throw conflict(
        'Hóa đơn đã có thanh toán (đang chờ xác nhận hoặc đã xác nhận). Hãy từ chối các khoản chờ xác nhận trước, hoặc dùng dòng điều chỉnh ở kỳ sau.',
      )
    }
    await tx.invoice.update({
      where: { id },
      data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: reason },
    })
    await notify(tx, [invoice.recipientId], {
      type: 'INVOICE_CANCELLED',
      title: `Hóa đơn tháng ${formatPeriod(invoice.period)} phòng ${invoice.room.code} đã hủy`,
      body: 'Quản lý sẽ phát hành hóa đơn mới thay thế.',
    })
    await audit(req, 'INVOICE_CANCELLED', {
      entity: 'Invoice',
      entityId: id,
      buildingId: invoice.buildingId,
      meta: { code: invoice.code, total: invoice.total, reason },
      tx,
    })
  })
}

export async function deleteDraft(req, id) {
  return prisma.$transaction(async (tx) => {
    const invoice = await loadForStaff(req, tx, id)
    if (invoice.status !== 'DRAFT') throw conflict('Chỉ xóa được hóa đơn nháp')
    await tx.invoice.delete({ where: { id } })
    await audit(req, 'INVOICE_DRAFT_DELETED', {
      entity: 'Invoice',
      entityId: id,
      buildingId: invoice.buildingId,
      meta: { code: invoice.code },
      tx,
    })
  })
}

export async function recalculateDraft(req, id) {
  return prisma.$transaction(async (tx) => {
    const invoice = await loadForStaff(req, tx, id)
    if (invoice.status !== 'DRAFT') throw conflict('Chỉ tính lại được hóa đơn nháp')
    const { total } = await rebuildDraft(tx, id)
    return { total }
  })
}

const MAX_ADJUSTMENTS = 10

/** Thêm dòng điều chỉnh (số dương hoặc âm) vào hóa đơn NHÁP, ví dụ -1.200.000đ "Ở nửa tháng". */
export async function addAdjustment(req, id, { label, amount }) {
  return prisma.$transaction(async (tx) => {
    const invoice = await loadForStaff(req, tx, id)
    if (invoice.status !== 'DRAFT') throw conflict('Chỉ điều chỉnh được hóa đơn nháp')
    const count = await tx.invoiceItem.count({ where: { invoiceId: id, code: 'ADJUSTMENT' } })
    if (count >= MAX_ADJUSTMENTS) throw badRequest(`Tối đa ${MAX_ADJUSTMENTS} dòng điều chỉnh`)
    const total = invoice.total + amount
    if (total < 0) throw badRequest('Tổng hóa đơn không được âm')
    assertTotalInRange(total)
    await tx.invoiceItem.create({
      data: { invoiceId: id, code: 'ADJUSTMENT', label, quantity: 1, unitPrice: amount, amount },
    })
    await tx.invoice.update({ where: { id }, data: { total } })
    await audit(req, 'INVOICE_ADJUSTED', {
      entity: 'Invoice',
      entityId: id,
      buildingId: invoice.buildingId,
      meta: { code: invoice.code, label, amount },
      tx,
    })
    return { total }
  })
}

export async function removeAdjustment(req, id, itemId) {
  return prisma.$transaction(async (tx) => {
    const invoice = await loadForStaff(req, tx, id)
    if (invoice.status !== 'DRAFT') throw conflict('Chỉ điều chỉnh được hóa đơn nháp')
    const item = await tx.invoiceItem.findFirst({ where: { id: itemId, invoiceId: id, code: 'ADJUSTMENT' } })
    if (!item) throw notFound('Không tìm thấy dòng điều chỉnh')
    const total = invoice.total - item.amount
    if (total < 0) throw badRequest('Tổng hóa đơn không được âm')
    await tx.invoiceItem.delete({ where: { id: itemId } })
    await tx.invoice.update({ where: { id }, data: { total } })
    await audit(req, 'INVOICE_ADJUSTMENT_REMOVED', {
      entity: 'Invoice',
      entityId: id,
      buildingId: invoice.buildingId,
      meta: { code: invoice.code, label: item.label, amount: item.amount },
      tx,
    })
    return { total }
  })
}

// ───────────────────────────── Xem ─────────────────────────────

/** Người thuê xem được hóa đơn của hợp đồng mình từng ở, với các kỳ họ có mặt; không thấy nháp / đã hủy. */
async function tenantCanSee(userId, invoice) {
  if (invoice.status === 'DRAFT' || invoice.status === 'CANCELLED') return false
  const members = await prisma.contractMember.findMany({
    where: { userId, contractId: invoice.contractId },
    select: { joinedOn: true, leftOn: true },
  })
  return members.some((m) => presentInPeriod(m, invoice.period))
}

function shapeInvoice(invoice) {
  const { building, items, payments, ...rest } = invoice
  const remaining = rest.total - rest.paidAmount
  const payable = PAYABLE.includes(rest.status) && remaining > 0
  return {
    ...rest,
    remaining,
    items: [...items].sort((a, b) => ITEM_ORDER.indexOf(a.code) - ITEM_ORDER.indexOf(b.code) || a.id - b.id),
    payments,
    // Thông tin chuyển khoản chỉ hiện khi hóa đơn còn phải trả
    transfer: payable
      ? {
          qrUrl: vietQrUrl({
            bin: building.bankBin,
            accountNo: building.bankAccountNo,
            accountName: building.bankAccountName,
            amount: remaining,
            content: rest.code,
          }),
          bankAccountNo: building.bankAccountNo,
          bankAccountName: building.bankAccountName,
          content: rest.code,
        }
      : null,
  }
}

const DETAIL_INCLUDE = {
  items: true,
  payments: {
    orderBy: { id: 'asc' },
    select: {
      id: true,
      amount: true,
      method: true,
      status: true,
      note: true,
      proofUrl: true,
      createdAt: true,
      confirmedAt: true,
      submittedBy: { select: { id: true, fullName: true } },
      confirmedBy: { select: { id: true, fullName: true } },
    },
  },
  room: { select: { code: true } },
  recipient: { select: { id: true, fullName: true } },
  building: { select: { name: true, bankBin: true, bankAccountNo: true, bankAccountName: true } },
  meterReading: {
    select: { electricOld: true, electricNew: true, waterOld: true, waterNew: true, meterReplaced: true },
  },
}

export async function getInvoice(access, id) {
  const invoice = await prisma.invoice.findUnique({ where: { id }, include: DETAIL_INCLUDE })
  if (!invoice) throw notFound('Không tìm thấy hóa đơn')
  if (access.role === 'TENANT') {
    // Không phân biệt "không có" và "không được xem" để không lộ hóa đơn của người khác
    if (!(await tenantCanSee(access.userId, invoice))) throw notFound('Không tìm thấy hóa đơn')
  } else {
    assertBuildingAccess(access, invoice.buildingId)
  }
  return shapeInvoice(invoice)
}

const LIST_SELECT = {
  id: true,
  code: true,
  period: true,
  status: true,
  total: true,
  paidAmount: true,
  dueDate: true,
  issuedAt: true,
  room: { select: { code: true } },
  recipient: { select: { id: true, fullName: true } },
  _count: { select: { payments: { where: { status: 'PENDING' } } } },
}

/** Danh sách hóa đơn của tòa cho quản lý: lọc theo kỳ, trạng thái, hợp đồng, mã/phòng. */
export async function listInvoices(access, { buildingId, period, status, contractId, q, ...pagination }) {
  assertBuildingAccess(access, buildingId)
  const needle = q?.trim()
  const where = {
    buildingId,
    ...(period && { period }),
    ...(status && { status }),
    ...(contractId && { contractId }),
    ...(needle && {
      OR: [
        { code: { contains: needle.replace(/\s+/g, ''), mode: 'insensitive' } },
        { room: { code: { contains: needle.replace(/\s+/g, ''), mode: 'insensitive' } } },
      ],
    }),
  }
  const [page, totals] = await Promise.all([
    paginate(
      prisma.invoice,
      { where, select: LIST_SELECT, orderBy: [{ period: 'desc' }, { room: { code: 'asc' } }] },
      pagination,
    ),
    prisma.invoice.aggregate({
      where: { ...where, status: { notIn: ['DRAFT', 'CANCELLED'] } },
      _sum: { total: true, paidAmount: true },
    }),
  ])
  return {
    ...page,
    items: page.items.map(({ _count, ...i }) => ({ ...i, pendingPayments: _count.payments })),
    // Chỉ tính hóa đơn đã phát hành (không nháp, không hủy)
    summary: { issuedTotal: totals._sum.total ?? 0, collected: totals._sum.paidAmount ?? 0 },
  }
}

/** Hóa đơn của chính mình (người thuê), kể cả người đã chuyển đi: chỉ các kỳ mình có mặt. */
export async function listMyInvoices(access, pagination) {
  const memberships = await prisma.contractMember.findMany({
    where: { userId: access.userId },
    select: { contractId: true, joinedOn: true, leftOn: true },
  })
  if (!memberships.length) return paginate(prisma.invoice, { where: { id: -1 }, select: LIST_SELECT }, pagination)
  const where = {
    status: { in: ['UNPAID', 'PARTIAL', 'PAID', 'OVERDUE'] },
    OR: memberships.map((m) => ({
      contractId: m.contractId,
      period: { gte: monthStart(m.joinedOn), ...(m.leftOn && { lte: monthStart(m.leftOn) }) },
    })),
  }
  const page = await paginate(
    prisma.invoice,
    { where, select: LIST_SELECT, orderBy: [{ period: 'desc' }, { id: 'desc' }] },
    pagination,
  )
  const owing = await prisma.invoice.aggregate({
    where: { ...where, status: { in: PAYABLE } },
    _sum: { total: true, paidAmount: true },
  })
  return {
    ...page,
    items: page.items.map(({ _count, ...i }) => ({ ...i, pendingPayments: _count.payments })),
    summary: { owed: (owing._sum.total ?? 0) - (owing._sum.paidAmount ?? 0) },
  }
}
