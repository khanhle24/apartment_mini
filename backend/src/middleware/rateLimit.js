import { ipKeyGenerator, rateLimit } from 'express-rate-limit'
import { normalizePhone } from '../lib/phone.js'
import { TOO_MANY_ATTEMPTS_MESSAGE } from '../modules/auth/auth.service.js'

/**
 * Bộ giới hạn tần suất. Tạo mới mỗi lần gọi createApp() để mỗi app (và mỗi bài test) có bộ đếm riêng.
 * Lưu bộ đếm trong RAM: đủ cho 1 server. Khi chạy nhiều instance cần chuyển sang Redis store.
 *
 * LƯU Ý: cả tòa nhà thường dùng chung một IP (Wi-Fi tòa). Vì vậy:
 *   - đăng nhập chỉ đếm lần THẤT BẠI, và đếm theo cặp IP + SĐT (người khác cùng Wi-Fi không bị ảnh hưởng);
 *   - API sau đăng nhập đếm theo TÀI KHOẢN, không theo IP.
 */
function limiter({ windowMinutes, limit, message, ...rest }) {
  return rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: message },
    ...rest,
  })
}

export function createRateLimiters() {
  return {
    // Dò mật khẩu một SĐT: 5 lần sai / 15 phút cho mỗi cặp IP + SĐT (kể cả SĐT không tồn tại → chống dò tài khoản)
    loginPerPhone: limiter({
      windowMinutes: 15,
      limit: 5,
      skipSuccessfulRequests: true,
      message: TOO_MANY_ATTEMPTS_MESSAGE,
      keyGenerator: (req) => `${ipKeyGenerator(req.ip)}|${normalizePhone(req.body?.phone) ?? 'invalid'}`,
    }),
    // Dò hàng loạt SĐT từ một IP: 50 lần sai / 15 phút (người dùng thật gần như không bao giờ chạm tới)
    loginPerIp: limiter({
      windowMinutes: 15,
      limit: 50,
      skipSuccessfulRequests: true,
      message: 'Có quá nhiều lần đăng nhập sai từ mạng của bạn. Vui lòng thử lại sau 15 phút.',
    }),
    // Nút "Dùng thử" của bản demo: mỗi lần bấm tạo một phiên mới, nên đếm cả lần thành công
    demoLogin: limiter({
      windowMinutes: 15,
      limit: 20,
      message: 'Bạn đã mở bản dùng thử quá nhiều lần. Vui lòng thử lại sau 15 phút.',
    }),
    // Quên mật khẩu: tối đa 5 yêu cầu / giờ cho mỗi cặp IP + email (chống spam hộp thư người khác)
    forgotPassword: limiter({
      windowMinutes: 60,
      limit: 5,
      message: 'Bạn đã yêu cầu quá nhiều lần. Vui lòng thử lại sau 1 giờ.',
      keyGenerator: (req) =>
        `${ipKeyGenerator(req.ip)}|${String(req.body?.email ?? '')
          .trim()
          .toLowerCase()}`,
    }),
    // Làm mới token, đăng xuất, đổi mật khẩu (theo IP, ngưỡng rộng cho cả tòa)
    authOther: limiter({ windowMinutes: 15, limit: 1000, message: 'Quá nhiều yêu cầu. Vui lòng thử lại sau.' }),
    // Gửi tin nhắn chat: 20 tin / phút cho mỗi tài khoản (chống spam nhóm tòa). Phải đặt SAU requireAuth.
    chatSend: limiter({
      windowMinutes: 1,
      limit: 20,
      message: 'Bạn gửi tin quá nhanh. Vui lòng chờ một chút.',
      keyGenerator: (req) => `chat:${req.access.userId}`,
    }),
    // Webhook ngân hàng (công khai, nhà cung cấp gọi): theo IP + tòa. Ngưỡng rộng cho nhà cung cấp gửi lại,
    // vẫn đủ chặn kẻ dò khóa.
    bankWebhook: limiter({
      windowMinutes: 1,
      limit: 120,
      message: 'Quá nhiều yêu cầu.',
      keyGenerator: (req) => `bank:${ipKeyGenerator(req.ip)}|${Number(req.params.buildingId)}`,
    }),
    // API sau khi đăng nhập: theo tài khoản. Phải đặt SAU requireAuth.
    perUser: limiter({
      windowMinutes: 1,
      limit: 300,
      message: 'Quá nhiều yêu cầu. Vui lòng chậm lại.',
      keyGenerator: (req) => `user:${req.access.userId}`,
    }),
  }
}
