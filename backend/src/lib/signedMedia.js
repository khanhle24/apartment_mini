// Đường dẫn tải tệp có chữ ký và hạn dùng ngắn. Thẻ <img>/<video> không gửi được header đăng nhập, nên API chi tiết
// (đã kiểm tra quyền) trả về đường dẫn này; ai có đường dẫn mới xem được trong vài phút, và chỉ xem đúng một tệp.
import crypto from 'node:crypto'
import { config } from '../config.js'

const TTL_SECONDS = 10 * 60
// Khóa riêng cho việc ký tệp, suy ra từ secret JWT nhưng không dùng được để giả mạo token đăng nhập
const key = () => crypto.createHash('sha256').update(`media-url:${config.jwt.accessSecret}`).digest()

const mac = (id, exp) => crypto.createHmac('sha256', key()).update(`${id}.${exp}`).digest('base64url')

export function signMediaPath(id, now = Date.now()) {
  const exp = Math.floor(now / 1000) + TTL_SECONDS
  return `/api/media/${id}?exp=${exp}&sig=${mac(id, exp)}`
}

export function verifyMediaSignature(id, exp, sig, now = Date.now()) {
  const expNum = Number(exp)
  if (!Number.isInteger(expNum) || expNum * 1000 < now || typeof sig !== 'string') return false
  const expected = Buffer.from(mac(id, expNum))
  const given = Buffer.from(sig)
  return expected.length === given.length && crypto.timingSafeEqual(expected, given)
}
