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

/** "2026-11" → Date 00:00 UTC ngày 1/11/2026 (định dạng cột kỳ hóa đơn). null nếu sai định dạng. */
export function parsePeriod(text) {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(String(text ?? ''))
  return m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1)) : null
}

/** Date kỳ → "11/2026" để hiển thị và ghi vào thông báo. */
export const formatPeriod = (period) =>
  `${String(period.getUTCMonth() + 1).padStart(2, '0')}/${period.getUTCFullYear()}`

/** Ngày cuối cùng của kỳ (00:00 UTC). */
export const lastDayOf = (period) => new Date(Date.UTC(period.getUTCFullYear(), period.getUTCMonth() + 1, 0))

/** Ngày 1 của tháng chứa một ngày thuần (00:00 UTC). */
export const monthStart = (date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1))

/**
 * Khoảng thời gian thực [start, end) của một kỳ theo giờ Việt Nam (UTC+7, không có giờ mùa hè),
 * dùng để so với các mốc thời điểm như approvedAt / deactivatedAt của xe.
 */
export function periodInstants(period) {
  const VN_OFFSET_MS = 7 * 60 * 60 * 1000
  return {
    start: new Date(period.getTime() - VN_OFFSET_MS),
    end: new Date(addMonths(period, 1).getTime() - VN_OFFSET_MS),
  }
}

/** Người ở có mặt ít nhất một ngày trong kỳ không? (vào ở / rời đi là ngày thuần) */
export const presentInPeriod = (member, period) =>
  member.joinedOn <= lastDayOf(period) && (!member.leftOn || member.leftOn >= period)

/** Lùi `months` tháng từ một ngày (Date 00:00 UTC); ngày không có trong tháng đích thì lấy cuối tháng. */
export const subtractMonths = (date, months) => dayjs.utc(date).subtract(months, 'month').startOf('day').toDate()
