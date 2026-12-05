// Xóa sạch và tạo lại dữ liệu bản demo ngay (bình thường API tự làm lúc 03:00 mỗi đêm khi DEMO_MODE=true).
// Chỉ chạy được khi DEMO_MODE=true VÀ DB trống hoặc do bản demo tạo — không bao giờ xóa DB có người dùng thật.
// VPS:  docker compose exec api node scripts/demo-reset.js
// Máy:  npm run demo:reset -w backend   (dùng DB trong backend/.env, đặt DEMO_MODE=true ở đó trước)
import { prisma } from '../src/lib/prisma.js'
import { resetDemo } from '../src/modules/demo/demo.service.js'

try {
  const result = await resetDemo()
  console.log(`Đã tạo lại dữ liệu demo (${result.invoices} hóa đơn).`)
} catch (error) {
  console.error(`LỖI: ${error.message}`)
  process.exitCode = 1
} finally {
  await prisma.$disconnect()
}
