// Chạy trước `npm test`: áp dụng mọi migration vào DB test (không xóa dữ liệu ở bước này;
// mỗi file test tự dọn bảng bằng resetDb() trong test/helpers/db.js).
// An toàn: từ chối chạy nếu DATABASE_URL không phải DB test.
import { execSync } from 'node:child_process'

const url = process.env.DATABASE_URL ?? ''
if (process.env.NODE_ENV !== 'test' || !/_test(\?|$)/.test(url)) {
  console.error('Từ chối: DATABASE_URL phải trỏ tới database có tên kết thúc bằng _test (xem backend/.env.test)')
  process.exit(1)
}

try {
  execSync('npx prisma migrate deploy', { stdio: 'pipe', env: process.env })
  console.log('DB test đã sẵn sàng')
} catch (error) {
  const output = `${error.stdout ?? ''}${error.stderr ?? ''}` || error.message
  if (/P1001|Can't reach database|ECONNREFUSED/i.test(output)) {
    console.error('Không kết nối được PostgreSQL. Bật database trước: npm run db:start')
  } else {
    console.error(output)
  }
  process.exit(1)
}
