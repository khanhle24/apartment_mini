import dayjs from 'dayjs'

/** 3500000 → "3.500.000đ" */
export const formatMoney = (value: number | null | undefined) =>
  value == null ? '—' : `${new Intl.NumberFormat('vi-VN').format(value)}đ`

/** ISO / Date → "DD/MM/YYYY" */
export const formatDate = (value: string | Date | null | undefined) => (value ? dayjs(value).format('DD/MM/YYYY') : '—')

/** ISO / Date → "DD/MM/YYYY HH:mm" */
export const formatDateTime = (value: string | Date | null | undefined) =>
  value ? dayjs(value).format('DD/MM/YYYY HH:mm') : '—'

/** "0912345678" → "0912 345 678" cho dễ đọc */
export const formatPhone = (phone: string | null | undefined) =>
  // Tài khoản đã ẩn danh có SĐT giữ chỗ (không phải số) nên hiện gạch ngang
  phone && /^\d+$/.test(phone) ? phone.replace(/^(\d{4})(\d{3})(\d{3})$/, '$1 $2 $3') : '—'

/** dayjs/Date → "YYYY-MM-DD" để gửi API (ngày thuần, không giờ) */
export const toApiDate = (value: { format: (f: string) => string } | null | undefined) =>
  value ? value.format('YYYY-MM-DD') : null

/** Ô nhập tiền: hiển thị 3.500.000, lưu số nguyên */
export const moneyInputProps = {
  formatter: (v?: string | number) => `${v ?? ''}`.replace(/\B(?=(\d{3})+(?!\d))/g, '.'),
  parser: (v?: string) => Number((v ?? '').replace(/\D/g, '')) as unknown as number,
}

/** "29B112345" → "29B1-123.45", "30A12345" → "30A-123.45" (dạng in trên biển) */
export function formatPlate(plate: string) {
  const m = plate.match(/^(\d{2}[A-Z]{1,2}\d?)(\d{3})(\d{2})$/)
  return m ? `${m[1]}-${m[2]}.${m[3]}` : plate
}

/** "2026-11-01T00:00:00.000Z" → "11/2026" (kỳ hóa đơn) */
export const formatPeriod = (value: string | Date) => {
  const d = dayjs(value)
  return `${d.format('MM')}/${d.year()}`
}

/** Giá bán trong chợ: 0đ hiển thị "Miễn phí" */
export const priceLabel = (price: number) => (price === 0 ? 'Miễn phí' : formatMoney(price))
