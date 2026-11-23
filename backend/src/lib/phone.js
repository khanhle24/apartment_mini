/** Chuẩn hóa số điện thoại VN: bỏ ký tự thừa, +84/84 → 0. Trả về null nếu không hợp lệ. */
export function normalizePhone(input) {
  let digits = String(input ?? '').replace(/\D/g, '')
  if (digits.startsWith('84') && digits.length === 11) digits = `0${digits.slice(2)}`
  return /^0\d{9}$/.test(digits) ? digits : null
}

/** Chuẩn hóa biển số xe: in hoa, Đ → D (xe điện "MĐ"), bỏ dấu cách, gạch, chấm. "29-b1 123.45" → "29B112345" */
export function normalizePlate(input) {
  return String(input ?? '')
    .toUpperCase()
    .replace(/Đ/g, 'D')
    .replace(/[^A-Z0-9]/g, '')
}

/** Biển số VN sau chuẩn hóa: 2 số tỉnh + 1–2 chữ seri + 4–6 số. Ví dụ 29B112345, 30A12345, 29MD112345 */
export const isValidPlate = (plate) => /^\d{2}[A-Z]{1,2}\d{4,6}$/.test(plate)
