import path from 'node:path'
import { z } from 'zod'

/**
 * Kiểm tra biến môi trường ngay khi khởi động. Thiếu hoặc sai => dừng server với thông báo rõ ràng.
 * Ở production còn chặn các secret mặc định/yếu (xem backend/.env.example).
 */
const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3001),
    DATABASE_URL: z.string().url('DATABASE_URL không hợp lệ'),
    CLIENT_ORIGIN: z.string().url().default('http://localhost:5173'),
    // Số proxy đứng trước app (Caddy/Cloudflare) để lấy đúng IP người dùng. 0 khi chạy local.
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),
    JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET quá ngắn'),
    JWT_REFRESH_SECRET: z.string().min(16, 'JWT_REFRESH_SECRET quá ngắn'),
    JWT_ACCESS_TTL: z.string().default('15m'),
    JWT_REFRESH_DAYS: z.coerce.number().int().min(1).max(90).default(7),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional(),
    // Gửi email (đặt lại mật khẩu). Bỏ trống khi phát triển: email được in ra log thay vì gửi thật.
    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z.coerce.number().int().positive().default(587),
    SMTP_USER: z.string().optional(),
    SMTP_PASS: z.string().optional(),
    MAIL_FROM: z.string().default('Chung Cư Mini <no-reply@localhost>'),
    // Thư mục lưu ảnh/video tải lên. Production: ổ đĩa có sao lưu, ngoài thư mục mã nguồn.
    UPLOAD_DIR: z.string().default('./storage'),
    // Web Push: đủ cả ba biến thì bật, bỏ trống thì tắt thông báo đẩy (thông báo trong app vẫn chạy)
    VAPID_PUBLIC_KEY: z.string().optional(),
    VAPID_PRIVATE_KEY: z.string().optional(),
    VAPID_SUBJECT: z.string().optional(),
    // Bản demo công khai (giới thiệu dự án): nút "Dùng thử" theo vai trò, dữ liệu giả làm mới mỗi đêm.
    // KHÔNG bật trên hệ thống có người dùng thật.
    DEMO_MODE: z.enum(['true', 'false']).default('false'),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== 'production') return
    for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET']) {
      const value = env[key]
      // Chặn giá trị mẫu trong .env.example / .env.test (bắt đầu bằng dev- hoặc test-, hoặc chứa change-me)
      const isSample = /^(dev|test)-/i.test(value) || /change-me/i.test(value)
      if (value.length < 32 || isSample) {
        ctx.addIssue({ code: 'custom', path: [key], message: 'Production cần secret ngẫu nhiên dài ≥ 32 ký tự' })
      }
    }
    if (env.TRUST_PROXY < 1) {
      ctx.addIssue({
        code: 'custom',
        path: ['TRUST_PROXY'],
        message: 'Production chạy sau Caddy/Cloudflare: đặt TRUST_PROXY ≥ 1 để lấy đúng IP người dùng',
      })
    }
    if (env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
      ctx.addIssue({ code: 'custom', path: ['JWT_REFRESH_SECRET'], message: 'Hai secret JWT phải khác nhau' })
    }
    if (!env.CLIENT_ORIGIN.startsWith('https://')) {
      ctx.addIssue({ code: 'custom', path: ['CLIENT_ORIGIN'], message: 'Production phải dùng https' })
    }
  })

export function loadConfig(env = process.env) {
  const parsed = schema.safeParse(env)
  if (!parsed.success) {
    const lines = parsed.error.issues.map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
    throw new Error(`Cấu hình môi trường không hợp lệ:\n${lines.join('\n')}`)
  }
  const e = parsed.data
  return {
    env: e.NODE_ENV,
    isProduction: e.NODE_ENV === 'production',
    isTest: e.NODE_ENV === 'test',
    port: e.PORT,
    clientOrigin: e.CLIENT_ORIGIN,
    trustProxy: e.TRUST_PROXY,
    logLevel: e.LOG_LEVEL ?? (e.NODE_ENV === 'test' ? 'silent' : 'info'),
    jwt: {
      accessSecret: e.JWT_ACCESS_SECRET,
      refreshSecret: e.JWT_REFRESH_SECRET,
      accessTtl: e.JWT_ACCESS_TTL,
      refreshDays: e.JWT_REFRESH_DAYS,
    },
    auth: {
      maxFailedLogins: 5, // Sai liên tiếp bao nhiêu lần thì khóa tạm
      lockMinutes: 15,
      reuseGraceSeconds: 20, // Hai tab cùng làm mới token gần như đồng thời không bị coi là đánh cắp
    },
    mail: {
      host: e.SMTP_HOST || null,
      port: e.SMTP_PORT,
      user: e.SMTP_USER,
      pass: e.SMTP_PASS,
      from: e.MAIL_FROM,
    },
    vapid:
      e.VAPID_PUBLIC_KEY && e.VAPID_PRIVATE_KEY && e.VAPID_SUBJECT
        ? { publicKey: e.VAPID_PUBLIC_KEY, privateKey: e.VAPID_PRIVATE_KEY, subject: e.VAPID_SUBJECT }
        : null,
    uploadDir: path.resolve(e.UPLOAD_DIR),
    demo: { enabled: e.DEMO_MODE === 'true' },
    passwordResetMinutes: 30,
    timezone: 'Asia/Ho_Chi_Minh',
  }
}

export const config = loadConfig()
