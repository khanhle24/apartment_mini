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
  phone ? phone.replace(/^(\d{4})(\d{3})(\d{3})$/, '$1 $2 $3') : '—'
