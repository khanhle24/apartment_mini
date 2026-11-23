// Bảng giá dịch vụ của tòa: có ngày hiệu lực, hóa đơn đã phát hành giữ giá cũ. docs/SPEC.md mục 3.1.
import { audit } from '../../lib/audit.js'
import { badRequest } from '../../lib/errors.js'
import { prisma } from '../../lib/prisma.js'
import { addMonths, formatPeriod, periodOf } from '../../lib/time.js'
import { assertBuildingAccess } from '../../middleware/auth.js'
import { PRICE_CODES } from './calculate.js'
import { recalculateDraftsFrom } from './invoices.service.js'

const rowsToMap = (rows) => Object.fromEntries(rows.map((r) => [r.code, r.unitPrice]))

/** Kỳ gần nhất đã có hóa đơn phát hành (không tính nháp / đã hủy): giá không được đổi từ kỳ này trở về trước. */
async function latestIssuedPeriod(db, buildingId) {
  const row = await db.invoice.findFirst({
    where: { buildingId, status: { notIn: ['DRAFT', 'CANCELLED'] } },
    orderBy: { period: 'desc' },
    select: { period: true },
  })
  return row?.period ?? null
}

export async function getPrices(access, buildingId) {
  assertBuildingAccess(access, buildingId)
  const currentPeriod = periodOf()
  const rows = await prisma.servicePrice.findMany({ where: { buildingId }, orderBy: { validFrom: 'asc' } })
  const active = rows.filter((r) => r.validFrom <= currentPeriod && (!r.validTo || r.validTo > currentPeriod))
  const scheduled = new Map()
  for (const r of rows.filter((x) => x.validFrom > currentPeriod)) {
    const key = r.validFrom.toISOString()
    scheduled.set(key, {
      validFrom: r.validFrom,
      prices: { ...(scheduled.get(key)?.prices ?? {}), [r.code]: r.unitPrice },
    })
  }
  const issued = await latestIssuedPeriod(prisma, buildingId)
  return {
    currentPeriod,
    current: rowsToMap(active),
    upcoming: [...scheduled.values()],
    // Giá mới chỉ áp dụng được từ kỳ này trở đi (null = chưa có hóa đơn nào, chọn kỳ nào cũng được)
    minEffectiveFrom: issued ? addMonths(issued, 1) : null,
  }
}

/**
 * Đặt bảng giá mới áp dụng từ kỳ `effectiveFrom` trở đi (thay mọi giá đã hẹn từ kỳ đó về sau).
 * Hóa đơn nháp từ kỳ đó được tính lại; hóa đơn đã phát hành không đổi.
 */
export async function setPrices(req, { buildingId, effectiveFrom, prices }) {
  assertBuildingAccess(req.access, buildingId)
  for (const code of PRICE_CODES) {
    if (!Number.isInteger(prices[code]) || prices[code] < 0)
      throw badRequest('Cần nhập đủ đơn giá cho tất cả các khoản')
  }
  return prisma.$transaction(async (tx) => {
    const issued = await latestIssuedPeriod(tx, buildingId)
    if (issued && effectiveFrom <= issued) {
      throw badRequest(
        `Đã phát hành hóa đơn đến kỳ ${formatPeriod(issued)}, giá mới chỉ áp dụng được từ kỳ ${formatPeriod(addMonths(issued, 1))} trở đi.`,
      )
    }
    const before = rowsToMap(
      await tx.servicePrice.findMany({
        where: {
          buildingId,
          validFrom: { lte: effectiveFrom },
          OR: [{ validTo: null }, { validTo: { gt: effectiveFrom } }],
        },
        orderBy: { validFrom: 'asc' },
      }),
    )
    for (const code of PRICE_CODES) {
      // Đóng giá đang chạy tại thời điểm đó, xóa giá đã hẹn từ đó về sau, mở giá mới
      await tx.servicePrice.updateMany({
        where: {
          buildingId,
          code,
          validFrom: { lt: effectiveFrom },
          OR: [{ validTo: null }, { validTo: { gt: effectiveFrom } }],
        },
        data: { validTo: effectiveFrom },
      })
      await tx.servicePrice.deleteMany({ where: { buildingId, code, validFrom: { gte: effectiveFrom } } })
      await tx.servicePrice.create({ data: { buildingId, code, unitPrice: prices[code], validFrom: effectiveFrom } })
    }
    const redrafted = await recalculateDraftsFrom(tx, req, buildingId, effectiveFrom)
    await audit(req, 'PRICES_CHANGED', {
      entity: 'Building',
      entityId: buildingId,
      buildingId,
      meta: { effectiveFrom: formatPeriod(effectiveFrom), before, after: prices, draftsRecalculated: redrafted },
      tx,
    })
    return { redrafted }
  })
}
