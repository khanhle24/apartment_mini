import cookieParser from 'cookie-parser'
import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import { config } from './config.js'
import { prisma } from './lib/prisma.js'
import { requireAuth } from './middleware/auth.js'
import { errorHandler, notFoundHandler } from './middleware/error.js'
import authRoutes from './modules/auth/auth.routes.js'
import buildingRoutes from './modules/buildings/buildings.routes.js'

export function createApp() {
  const app = express()

  app.disable('x-powered-by')
  app.use(helmet())
  app.use(cors({ origin: config.clientOrigin, credentials: true }))
  app.use(express.json({ limit: '1mb' }))
  app.use(cookieParser())

  app.get('/api/health', async (_req, res) => {
    await prisma.$queryRaw`SELECT 1`
    res.json({ ok: true, time: new Date().toISOString() })
  })

  // Công khai
  app.use('/api/auth', authRoutes)

  // Từ đây trở xuống bắt buộc đăng nhập
  app.use('/api', requireAuth)
  app.use('/api/buildings', buildingRoutes)
  // Các module tiếp theo (theo lộ trình trong docs/SPEC.md):
  // app.use('/api/rooms', roomRoutes)
  // app.use('/api/contracts', contractRoutes)
  // app.use('/api/invoices', invoiceRoutes)
  // app.use('/api/pickups', pickupRoutes)
  // app.use('/api/tickets', ticketRoutes)
  // app.use('/api/announcements', announcementRoutes)
  // app.use('/api/market', marketRoutes)
  // app.use('/api/chat', chatRoutes)

  app.use('/api', notFoundHandler)
  app.use(errorHandler)
  return app
}
