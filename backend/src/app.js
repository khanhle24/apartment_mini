import cookieParser from 'cookie-parser'
import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import { pinoHttp } from 'pino-http'
import { config } from './config.js'
import { logger } from './lib/logger.js'
import { prisma } from './lib/prisma.js'
import { requireAuth } from './middleware/auth.js'
import { errorHandler, notFoundHandler } from './middleware/error.js'
import { createRateLimiters } from './middleware/rateLimit.js'
import { createAuthRouter } from './modules/auth/auth.routes.js'
import { demoGuard } from './modules/demo/demo.guard.js'
import buildingRoutes from './modules/buildings/buildings.routes.js'
import managerRoutes from './modules/managers/managers.routes.js'
import userRoutes from './modules/users/users.routes.js'
import roomRoutes from './modules/rooms/rooms.routes.js'
import { meRouter, staffRouter as contractRoutes } from './modules/contracts/contracts.routes.js'
import { myRouter as myVehicleRoutes, staffRouter as vehicleRoutes } from './modules/vehicles/vehicles.routes.js'
import importRoutes from './modules/imports/imports.routes.js'
import billingRoutes from './modules/billing/billing.routes.js'
import { invoiceRouter, myInvoiceRouter, paymentRouter } from './modules/billing/invoices.routes.js'
import priceRoutes from './modules/billing/prices.routes.js'
import { notificationRouter, pushRouter } from './modules/notifications/notifications.routes.js'
import announcementRoutes from './modules/announcements/announcements.routes.js'
import { mediaDeliveryRouter, mediaRouter } from './modules/media/media.routes.js'
import ticketRoutes from './modules/tickets/tickets.routes.js'
import marketRoutes from './modules/market/market.routes.js'
import { createChatRouter } from './modules/chat/chat.routes.js'
import bankRoutes, { createBankWebhookRouter } from './modules/bank/bank.routes.js'
import dashboardRoutes from './modules/dashboard/dashboard.routes.js'
import { myRouter as myPickupRoutes, staffRouter as pickupRoutes } from './modules/pickups/pickups.routes.js'

export function createApp() {
  const app = express()
  const limiters = createRateLimiters()

  app.disable('x-powered-by')
  // Đứng sau Caddy/Cloudflare thì phải tin proxy để req.ip là IP thật (rate limit, audit log)
  app.set('trust proxy', config.trustProxy)

  // API chỉ trả JSON: chặn mọi nội dung nhúng/ script, không cho đặt trong iframe
  app.use(
    helmet({
      contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
      crossOriginResourcePolicy: { policy: 'same-origin' },
    }),
  )
  app.use(cors({ origin: config.clientOrigin, credentials: true }))
  app.use(
    pinoHttp({
      logger,
      // Không log request kiểm tra sức khỏe cho đỡ rác
      autoLogging: { ignore: (req) => req.url === '/api/health' },
      customLogLevel: (_req, res, err) =>
        err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
    }),
  )
  app.use(express.json({ limit: '1mb' }))
  app.use(cookieParser())
  // Bản demo công khai (DEMO_MODE): chặn đổi mật khẩu, sửa tài khoản, tải tệp. Tắt thì không làm gì.
  app.use(demoGuard)

  app.get('/api/health', async (_req, res) => {
    await prisma.$queryRaw`SELECT 1`
    res.json({ ok: true, time: new Date().toISOString() })
  })

  // Công khai (có giới hạn tần suất riêng)
  app.use('/api/auth', createAuthRouter(limiters))

  // Webhook ngân hàng: nhà cung cấp gọi, không có đăng nhập; xác thực bằng khóa riêng của từng tòa
  app.use('/api/webhooks', createBankWebhookRouter(limiters))

  // Tải ảnh/video: không cần đăng nhập nhưng bắt buộc có chữ ký còn hạn (thẻ <img>/<video> không gửi được token)
  app.use('/api/media', mediaDeliveryRouter)

  // Từ đây trở xuống bắt buộc đăng nhập
  app.use('/api', requireAuth, limiters.perUser)
  app.use('/api/buildings', buildingRoutes)
  app.use('/api/managers', managerRoutes)
  app.use('/api/users', userRoutes)
  // Các module tiếp theo (theo lộ trình trong docs/ROADMAP.md):
  app.use('/api/rooms', roomRoutes)
  app.use('/api/contracts', contractRoutes)
  app.use('/api/me/vehicles', myVehicleRoutes)
  app.use('/api/me/invoices', myInvoiceRouter)
  app.use('/api/me', meRouter)
  app.use('/api/vehicles', vehicleRoutes)
  app.use('/api/imports', importRoutes)
  app.use('/api/prices', priceRoutes)
  app.use('/api/billing', billingRoutes)
  app.use('/api/invoices', invoiceRouter)
  app.use('/api/payments', paymentRouter)
  app.use('/api/notifications', notificationRouter)
  app.use('/api/push', pushRouter)
  app.use('/api/announcements', announcementRoutes)
  app.use('/api/media', mediaRouter)
  app.use('/api/tickets', ticketRoutes)
  app.use('/api/me/pickups', myPickupRoutes)
  app.use('/api/pickups', pickupRoutes)
  app.use('/api/chat', createChatRouter(limiters))
  app.use('/api/market', marketRoutes)
  app.use('/api/bank', bankRoutes)
  app.use('/api/dashboard', dashboardRoutes)

  app.use('/api', notFoundHandler)
  app.use(errorHandler)
  return app
}
