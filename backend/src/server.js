import { createApp } from './app.js'
import { config } from './config.js'
import { logger } from './lib/logger.js'
import cron from 'node-cron'
import { prisma } from './lib/prisma.js'
import { markOverdueInvoices, remindDueSoon } from './modules/billing/overdue.service.js'
import { anonymizeFormerResidents } from './modules/users/anonymize.service.js'
import { initRealtime, closeRealtime } from './lib/realtime.js'
import { startDispatcher } from './modules/notifications/dispatcher.js'
import { cleanupOrphans } from './modules/media/media.service.js'
import { runMarketMaintenance } from './modules/market/market.jobs.js'
import { announceLockedLists } from './modules/pickups/pickups.service.js'
import { ensureStorage } from './lib/storage.js'
import { hasDemoData } from './modules/demo/demo.accounts.js'
import { resetDemo } from './modules/demo/demo.service.js'

const app = createApp()
const server = app.listen(config.port, () => {
  logger.info(`API đang chạy tại http://localhost:${config.port}/api/health (${config.env})`)
})

// Mỗi ngày 08:00 giờ Việt Nam: chuyển hóa đơn quá hạn và nhắc hóa đơn sắp đến hạn. Đặt buổi sáng để thông báo đẩy
// không làm phiền giữa đêm. Chạy thêm một lần lúc khởi động để bù trường hợp server tắt đúng giờ đó.
const runOverdue = () =>
  markOverdueInvoices()
    .then((count) => count && logger.info(`Đã chuyển ${count} hóa đơn sang Quá hạn`))
    .then(() => remindDueSoon())
    .then((count) => count && logger.info(`Đã nhắc ${count} hóa đơn sắp đến hạn`))
    .catch((error) => logger.error({ err: error }, 'Đánh dấu hóa đơn quá hạn thất bại'))
cron.schedule('0 8 * * *', runOverdue, { timezone: 'Asia/Ho_Chi_Minh' })
runOverdue()

// Mỗi ngày 00:20 giờ Việt Nam: ẩn danh người đã chuyển đi quá 2 tháng (SPEC 2.7). Chạy thêm lúc khởi động.
const runAnonymize = () =>
  anonymizeFormerResidents()
    .then((r) => (r.anonymized || r.waiting || r.failed) && logger.info(r, 'Ẩn danh tài khoản người đã chuyển đi'))
    .catch((error) => logger.error({ err: error }, 'Ẩn danh tài khoản thất bại'))
cron.schedule('20 0 * * *', runAnonymize, { timezone: 'Asia/Ho_Chi_Minh' })
runAnonymize()

// Mỗi phút: sau giờ chốt của từng tòa (mặc định 21:30) báo quản lý "danh sách xe sáng mai đã chốt". Không báo trùng.
const runPickupLock = () =>
  announceLockedLists().catch((error) => logger.error({ err: error }, 'Báo chốt danh sách xe thất bại'))
cron.schedule('* * * * *', runPickupLock, { timezone: 'Asia/Ho_Chi_Minh' })
runPickupLock()

// Mỗi ngày 03:30: dọn tệp tải lên nhưng không được gắn vào phiếu / thông báo quá 24 giờ.
const runMediaCleanup = () =>
  cleanupOrphans()
    .then((count) => count && logger.info(`Đã dọn ${count} tệp tải lên bỏ dở`))
    .catch((error) => logger.error({ err: error }, 'Dọn tệp bỏ dở thất bại'))
cron.schedule('30 3 * * *', runMediaCleanup, { timezone: 'Asia/Ho_Chi_Minh' })
runMediaCleanup()
// Mỗi 10 phút: bài chợ hết hạn, đặt giữ quá 48 giờ tự hủy; dọn ảnh bài đã kết thúc từ lâu.
const runMarket = () =>
  runMarketMaintenance()
    .then(
      (r) => (r.expiredListings || r.expiredReservations || r.removedMedia) && logger.info(r, 'Bảo trì chợ chung cư'),
    )
    .catch((error) => logger.error({ err: error }, 'Bảo trì chợ chung cư thất bại'))
cron.schedule('*/10 * * * *', runMarket, { timezone: 'Asia/Ho_Chi_Minh' })
runMarket()
// Bản demo: tạo dữ liệu giả lần đầu, rồi xóa và tạo lại mỗi đêm 03:00 (xóa những gì người xem đã thử trong ngày)
if (config.demo.enabled) {
  const runDemoReset = () =>
    resetDemo()
      .then((r) => logger.info(r, 'Đã làm mới dữ liệu demo'))
      .catch((error) => logger.error({ err: error }, 'Làm mới dữ liệu demo thất bại'))
  cron.schedule('0 3 * * *', runDemoReset, { timezone: 'Asia/Ho_Chi_Minh' })
  hasDemoData()
    .then((ready) => ready || runDemoReset())
    .catch((error) => logger.error({ err: error }, 'Không kiểm tra được dữ liệu demo lúc khởi động'))
}
ensureStorage().catch((error) => logger.error({ err: error }, 'Không tạo được thư mục lưu tệp'))

// Realtime + bộ gửi thông báo (app và Web Push)
initRealtime(server)
const stopDispatcher = startDispatcher()

async function shutdown(signal) {
  logger.info(`Nhận ${signal}, đang tắt server...`)
  stopDispatcher()
  await closeRealtime()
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
