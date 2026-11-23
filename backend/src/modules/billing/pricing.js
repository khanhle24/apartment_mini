import { badRequest } from '../../lib/errors.js'
import { formatPeriod } from '../../lib/time.js'
import { FEE_LABELS, PRICE_CODES } from './calculate.js'

/**
 * Đơn giá có hiệu lực tại một kỳ: dòng có validFrom ≤ kỳ và (validTo trống hoặc validTo > kỳ).
 * Thiếu khoản nào thì báo rõ để quản lý vào Bảng giá thiết lập.
 * @returns {Promise<Record<string, number>>}
 */
export async function loadPrices(db, buildingId, period) {
  const rows = await db.servicePrice.findMany({
    where: { buildingId, validFrom: { lte: period }, OR: [{ validTo: null }, { validTo: { gt: period } }] },
    orderBy: { validFrom: 'desc' },
  })
  const prices = {}
  for (const row of rows) if (!(row.code in prices)) prices[row.code] = row.unitPrice
  const missing = PRICE_CODES.filter((code) => !(code in prices))
  if (missing.length) {
    throw badRequest(
      `Chưa có đơn giá kỳ ${formatPeriod(period)} cho: ${missing.map((c) => FEE_LABELS[c]).join(', ')}. Hãy vào mục Bảng giá để thiết lập.`,
    )
  }
  return prices
}
