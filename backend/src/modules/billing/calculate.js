/**
 * Tính các dòng hóa đơn của một phòng trong một kỳ — hàm thuần, không đụng DB.
 * Quy tắc theo docs/SPEC.md mục 3.1:
 *   - Điện/nước: (số mới − số cũ) × đơn giá
 *   - Vệ sinh, giặt sấy, thang máy: × số người ở trong tháng
 *   - Gửi xe: × số người có đăng ký gửi xe
 *   - Internet: × 1 phòng
 */

export const FEE_LABELS = {
  RENT: 'Tiền phòng',
  ELECTRICITY: 'Tiền điện',
  WATER: 'Tiền nước',
  HYGIENE: 'Vệ sinh',
  PARKING: 'Gửi xe',
  LAUNDRY: 'Máy giặt sấy',
  INTERNET: 'Internet',
  ELEVATOR: 'Thang máy',
}

/** Đơn giá mặc định khi tạo tòa mới (quản lý chỉnh lại được). */
export const DEFAULT_PRICES = {
  ELECTRICITY: 3800,
  WATER: 30000,
  HYGIENE: 25000,
  PARKING: 75000,
  LAUNDRY: 50000,
  INTERNET: 75000,
  ELEVATOR: 25000,
}

/**
 * @param {object} input
 * @param {number} input.rent           Giá phòng theo hợp đồng
 * @param {{electricOld:number, electricNew:number, waterOld:number, waterNew:number}} input.reading
 * @param {number} input.peopleCount    Số người ở trong tháng
 * @param {number} input.parkingCount   Số người có gửi xe
 * @param {Record<string, number>} input.prices Đơn giá theo FeeCode
 * @returns {{ items: Array<{code:string,label:string,quantity:number,unitPrice:number,amount:number,detail?:string}>, total:number }}
 */
export function calculateInvoice({ rent, reading, peopleCount, parkingCount, prices }) {
  const electricUsed = reading.electricNew - reading.electricOld
  const waterUsed = reading.waterNew - reading.waterOld
  if (electricUsed < 0 || waterUsed < 0) throw new Error('Chỉ số mới không được nhỏ hơn chỉ số cũ')

  for (const code of Object.keys(DEFAULT_PRICES)) {
    if (!Number.isInteger(prices[code])) throw new Error(`Chưa có đơn giá cho ${FEE_LABELS[code]}`)
  }

  const line = (code, quantity, unitPrice, detail) => ({
    code,
    label: FEE_LABELS[code],
    quantity,
    unitPrice,
    amount: quantity * unitPrice,
    ...(detail ? { detail } : {}),
  })

  const items = [
    line('RENT', 1, rent),
    line('ELECTRICITY', electricUsed, prices.ELECTRICITY, `${reading.electricOld} → ${reading.electricNew}`),
    line('WATER', waterUsed, prices.WATER, `${reading.waterOld} → ${reading.waterNew}`),
    line('HYGIENE', peopleCount, prices.HYGIENE),
    line('PARKING', parkingCount, prices.PARKING),
    line('LAUNDRY', peopleCount, prices.LAUNDRY),
    line('INTERNET', 1, prices.INTERNET),
    line('ELEVATOR', peopleCount, prices.ELEVATOR),
  ]

  return { items, total: items.reduce((sum, item) => sum + item.amount, 0) }
}

/** Mã hóa đơn: HD + yymm + mã phòng, vd HD2611P301 */
export function invoiceCode(period, roomCode) {
  const yy = String(period.getUTCFullYear()).slice(2)
  const mm = String(period.getUTCMonth() + 1).padStart(2, '0')
  return `HD${yy}${mm}${roomCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase()}`
}
