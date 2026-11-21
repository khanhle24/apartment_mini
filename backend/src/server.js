import { createApp } from './app.js'
import { config } from './config.js'
import { logger } from './lib/logger.js'
import { prisma } from './lib/prisma.js'

const app = createApp()
const server = app.listen(config.port, () => {
  logger.info(`API đang chạy tại http://localhost:${config.port}/api/health (${config.env})`)
})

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
