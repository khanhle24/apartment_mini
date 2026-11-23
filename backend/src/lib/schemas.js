// Các schema zod dùng chung cho nhiều module.
import { z } from 'zod'
import { normalizePhone } from './phone.js'
import { parsePeriod } from './time.js'

export const idParam = z.object({ id: z.coerce.number().int().positive() })

export const fullName = z.string().trim().min(2, 'Nhập họ tên').max(100, 'Họ tên quá dài')

/** SĐT Việt Nam, tự chuẩn hóa về dạng 0xxxxxxxxx */
export const phone = z
  .string()
  .trim()
  .transform((value, ctx) => {
    const normalized = normalizePhone(value)
    if (!normalized) {
      ctx.addIssue({ code: 'custom', message: 'Số điện thoại không hợp lệ (10 số, bắt đầu bằng 0)' })
      return z.NEVER
    }
    return normalized
  })

/** Email tùy chọn: chuỗi rỗng / null => null, còn lại chuyển chữ thường */
export const optionalEmail = z
  .union([z.literal(''), z.null(), z.string().trim().toLowerCase().email('Email không hợp lệ').max(150)])
  .optional()
  .transform((value) => (value === '' ? null : value))

/** Ngày dạng YYYY-MM-DD => Date 00:00 UTC (cột @db.Date) */
export const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày phải có dạng YYYY-MM-DD')
  .transform((value) => new Date(`${value}T00:00:00.000Z`))
  .refine((date) => !Number.isNaN(date.getTime()), 'Ngày không hợp lệ')

export const money = z.coerce
  .number()
  .int('Số tiền phải là số nguyên')
  .min(0, 'Số tiền không được âm')
  .max(2_000_000_000)

/** Kỳ dạng "YYYY-MM" → Date 00:00 UTC ngày 1 của tháng */
export const periodParam = z
  .string()
  .regex(/^\d{4}-\d{2}$/, 'Kỳ phải có dạng YYYY-MM')
  .transform((value, ctx) => {
    const period = parsePeriod(value)
    if (!period) {
      ctx.addIssue({ code: 'custom', message: 'Kỳ không hợp lệ' })
      return z.NEVER
    }
    return period
  })
