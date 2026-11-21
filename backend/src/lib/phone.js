/** Chuẩn hóa số điện thoại VN: bỏ ký tự thừa, +84/84 → 0. Trả về null nếu không hợp lệ. */
export function normalizePhone(input) {
  let digits = String(input ?? '').replace(/\D/g, '')
  if (digits.startsWith('84') && digits.length === 11) digits = `0${digits.slice(2)}`
  return /^0\d{9}$/.test(digits) ? digits : null
}

/** Chuẩn hóa biển số xe: in hoa, bỏ dấu cách, gạch, chấm. */
export function normalizePlate(input) {
  return String(input ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
}
