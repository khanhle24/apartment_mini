/**
 * Tính các dòng hóa đơn của một hợp đồng trong một kỳ — hàm thuần, không đụng DB.
 * Quy tắc theo docs/SPEC.md mục 3.1:
 *   - Tiền phòng: giá hợp đồng, TRỌN THÁNG kể cả tháng vào/ra giữa chừng (giảm thì thêm dòng điều chỉnh)
 *   - Điện/nước: lượng dùng × đơn giá (lượng dùng = số mới − số cũ, có tính thay đồng hồ)
 *   - Vệ sinh, giặt sấy, thang máy: × số người có mặt trong tháng
 *   - Gửi xe: × số người có xe đã duyệt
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
  ADJUSTMENT: 'Điều chỉnh',
}

/** Các khoản có đơn giá do quản lý đặt trong Bảng giá (không gồm tiền phòng và điều chỉnh). */
export const PRICE_CODES = ['ELECTRICITY', 'WATER', 'HYGIENE', 'PARKING', 'LAUNDRY', 'INTERNET', 'ELEVATOR']

/** Đơn giá gợi ý khi tòa chưa có bảng giá (quản lý chỉnh lại được). */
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
 * Lượng dùng của một đồng hồ. Không thay đồng hồ: mới − cũ. Có thay: phần đồng hồ cũ dùng nốt
 * (số cuối − số cũ) cộng phần đồng hồ mới (số mới − số đầu). Ném Error với thông báo tiếng Việt nếu vô lý.
 */
export function meterUsage({ label, oldValue, newValue, replacement }) {
  if (replacement) {
    const { oldFinal, newStart } = replacement
    if (oldFinal < oldValue) throw new Error(`Số cuối đồng hồ ${label} cũ (${oldFinal}) nhỏ hơn số cũ (${oldValue})`)
    if (newValue < newStart) throw new Error(`Số ${label} mới (${newValue}) nhỏ hơn số đầu đồng hồ mới (${newStart})`)
    return oldFinal - oldValue + (newValue - newStart)
  }
  if (newValue < oldValue) {
    throw new Error(
      `Số ${label} mới (${newValue}) nhỏ hơn số cũ (${oldValue}). Nếu đã thay đồng hồ, hãy bật "Thay đồng hồ".`,
    )
  }
  return newValue - oldValue
}

const describe = (oldValue, newValue, replacement) =>
  replacement
    ? `${oldValue} → ${replacement.oldFinal} (đồng hồ cũ) + ${replacement.newStart} → ${newValue} (đồng hồ mới)`
    : `${oldValue} → ${newValue}`

/**
 * @param {object} input
 * @param {number} input.rent
 * @param {object} input.reading  { electricOld, electricNew, waterOld, waterNew, electricUsed?, waterUsed?, replacement? }
 * @param {number} input.peopleCount
 * @param {number} input.parkingCount
 * @param {Record<string, number>} input.prices Đơn giá theo mã khoản (PRICE_CODES)
 * @returns {{ items: Array<{code:string,label:string,quantity:number,unitPrice:number,amount:number,detail?:string}>, total:number }}
 */
export function calculateInvoice({ rent, reading, peopleCount, parkingCount, prices }) {
  const electricUsed =
    reading.electricUsed ?? meterUsage({ label: 'điện', oldValue: reading.electricOld, newValue: reading.electricNew })
  const waterUsed =
    reading.waterUsed ?? meterUsage({ label: 'nước', oldValue: reading.waterOld, newValue: reading.waterNew })
  if (electricUsed < 0 || waterUsed < 0) throw new Error('Lượng điện nước dùng không được âm')

  for (const code of PRICE_CODES) {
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
    line(
      'ELECTRICITY',
      electricUsed,
      prices.ELECTRICITY,
      describe(reading.electricOld, reading.electricNew, reading.replacement?.electric),
    ),
    line('WATER', waterUsed, prices.WATER, describe(reading.waterOld, reading.waterNew, reading.replacement?.water)),
    line('HYGIENE', peopleCount, prices.HYGIENE, `${peopleCount} người`),
    line('PARKING', parkingCount, prices.PARKING, `${parkingCount} người có xe`),
    line('LAUNDRY', peopleCount, prices.LAUNDRY, `${peopleCount} người`),
    line('INTERNET', 1, prices.INTERNET),
    line('ELEVATOR', peopleCount, prices.ELEVATOR, `${peopleCount} người`),
  ]

  return { items, total: items.reduce((sum, item) => sum + item.amount, 0) }
}

/** Mã hóa đơn: HD + yymm + mã phòng (chỉ chữ số/chữ cái, an toàn làm nội dung chuyển khoản). Lập lại: thêm R2, R3… */
export function invoiceCode(period, roomCode, attempt = 1) {
  const yy = String(period.getUTCFullYear()).slice(2)
  const mm = String(period.getUTCMonth() + 1).padStart(2, '0')
  const room = roomCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
  return `HD${yy}${mm}${room}${attempt > 1 ? `R${attempt}` : ''}`
}
