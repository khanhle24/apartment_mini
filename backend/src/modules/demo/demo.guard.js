import { config } from '../../config.js'
import { forbidden } from '../../lib/errors.js'

/**
 * Bản demo ai cũng vào được: chặn các thao tác làm hỏng trải nghiệm của người xem sau hoặc bị lạm dụng.
 * - Đổi / đặt lại mật khẩu, sửa hồ sơ, tạo / khóa tài khoản quản lý: một người có thể khóa tài khoản demo của mọi người.
 * - Tải ảnh, video: không để người lạ dùng máy chủ làm chỗ chứa tệp.
 * Đường dẫn so khớp không phân biệt hoa thường như router của Express.
 */
const BLOCKED = [
  [
    'POST',
    /^\/api\/auth\/(change-password|forgot-password|reset-password)\/?$/i,
    'Bản demo không cho đổi hay đặt lại mật khẩu',
  ],
  ['PATCH', /^\/api\/users\/me\/?$/i, 'Bản demo không cho sửa hồ sơ'],
  ['POST', /^\/api\/users\/\d+\/reset-password\/?$/i, 'Bản demo không cho đặt lại mật khẩu'],
  ['POST', /^\/api\/managers\/?$/i, 'Bản demo không cho tạo tài khoản quản lý'],
  ['PATCH', /^\/api\/managers\/\d+\/?$/i, 'Bản demo không cho sửa hay khóa tài khoản quản lý'],
  ['POST', /^\/api\/media\/?$/i, 'Bản demo không cho tải ảnh, video lên'],
]

export function demoGuard(req, _res, next) {
  if (!config.demo.enabled) return next()
  const hit = BLOCKED.find(([method, pattern]) => req.method === method && pattern.test(req.path))
  next(hit ? forbidden(hit[2]) : undefined)
}
