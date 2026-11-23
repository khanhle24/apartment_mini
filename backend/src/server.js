import { createApp } from './app.js'
import { config } from './config.js'
import { logger } from './lib/logger.js'
import cron from 'node-cron'
import { prisma } from './lib/prisma.js'
import { markOverdueInvoices } from './modules/billing/overdue.service.js'

const app = createApp()
const server = app.listen(config.port, () => {
  logger.info(`API đang chạy tại http://localhost:${config.port}/api/health (${config.env})`)
})

// Mỗi ngày 00:05 giờ Việt Nam: chuyển hóa đơn quá hạn. Chạy thêm một lần lúc khởi động
// để bù trường hợp server tắt đúng giờ đó.
const runOverdue = () =>
  markOverdueInvoices()
    .then((count) => count && logger.info(`Đã chuyển ${count} hóa đơn sang Quá hạn`))
    .catch((error) => logger.error({ err: error }, 'Đánh dấu hóa đơn quá hạn thất bại'))
cron.schedule('5 0 * * *', runOverdue, { timezone: 'Asia/Ho_Chi_Minh' })
runOverdue()

async function shutdown(signal) {
  logger.info(`Nhận ${signal}, đang tắt server...`)
  server.close(async () => {
    await prisma.$disconnect()
    process.exit(0)
  })
  // Quá 10 giây chưa tắt xong thì buộc thoát
  setTimeout(() => process.exit(1), 10_000).unref()
}

process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('unhandledRejection', (error) => logger.error({ err: error }, 'Promise bị từ chối mà không xử lý'))
