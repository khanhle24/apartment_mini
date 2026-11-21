import dayjs from 'dayjs'
import timezone from 'dayjs/plugin/timezone.js'
import utc from 'dayjs/plugin/utc.js'

dayjs.extend(utc)
dayjs.extend(timezone)

/** Mọi giờ nghiệp vụ (chốt xe 21:30, hạn thanh toán, kỳ hóa đơn) tính theo giờ Việt Nam. */
export const VN_TZ = 'Asia/Ho_Chi_Minh'

/** Thời điểm hiện tại theo giờ Việt Nam (đối tượng dayjs). */
export const vnNow = (now = new Date()) => dayjs(now).tz(VN_TZ)

/**
 * Ngày theo lịch Việt Nam, trả về Date lúc 00:00 UTC — đúng định dạng cột @db.Date của Prisma.
 * Ví dụ 23:30 ngày 31/12 giờ VN vẫn là ngày 31/12 (dù UTC đã sang ngày khác hoặc chưa).
 */
export function vnToday(now = new Date()) {
  const d = vnNow(now)
  return new Date(Date.UTC(d.year(), d.month(), d.date()))
}

/** Ngày 1 của tháng (kỳ hóa đơn) chứa thời điểm `now` theo giờ VN, dạng Date 00:00 UTC. */
export function periodOf(now = new Date()) {
  const d = vnNow(now)
  return new Date(Date.UTC(d.year(), d.month(), 1))
}

/** Cộng/trừ số tháng cho một kỳ (Date ngày 1, 00:00 UTC). */
export function addMonths(period, months) {
  return new Date(Date.UTC(period.getUTCFullYear(), period.getUTCMonth() + months, 1))
}

/** Đã qua mốc giờ "HH:mm" (giờ VN) của ngày hôm nay chưa. Dùng cho giờ chốt danh sách xe. */
export function isPastTimeOfDay(hhmm, now = new Date()) {
  const [h, m] = hhmm.split(':').map(Number)
  const d = vnNow(now)
  return d.hour() * 60 + d.minute() >= h * 60 + m
}

/** Định dạng ngày cho hiển thị/ghi chú: DD/MM/YYYY theo giờ VN. */
export const formatVnDate = (date) => dayjs(date).tz(VN_TZ).format('DD/MM/YYYY')
