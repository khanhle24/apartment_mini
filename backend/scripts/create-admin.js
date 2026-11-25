// Tạo tài khoản ADMIN đầu tiên trên hệ thống thật (production KHÔNG chạy db:seed vì seed tạo tài khoản mẫu).
// In mật khẩu tạm MỘT lần; lần đăng nhập đầu bắt buộc đồng ý quyền riêng tư và đổi mật khẩu.
// Chạy trên VPS:
//   docker compose exec api node scripts/create-admin.js --phone 0912345678 --name "Nguyễn Văn A" [--email a@b.vn]
// Chạy trên máy phát triển: npm run admin:create -w backend -- --phone ... --name "..."
import { parseArgs } from 'node:util'
import { audit } from '../src/lib/audit.js'
import { normalizePhone } from '../src/lib/phone.js'
import { prisma } from '../src/lib/prisma.js'
import { createAccount } from '../src/modules/users/users.service.js'

const { values } = parseArgs({
  options: { phone: { type: 'string' }, name: { type: 'string' }, email: { type: 'string' } },
})

const phone = normalizePhone(values.phone)
const fullName = values.name?.trim()
const email = values.email?.trim().toLowerCase() || null

if (!phone || !fullName || fullName.length < 2) {
  console.error('Cách dùng: node scripts/create-admin.js --phone 09xxxxxxxx --name "Họ tên" [--email email@vd.vn]')
  process.exit(1)
}

try {
  const { user, tempPassword } = await prisma.$transaction(async (tx) => {
    const created = await createAccount(tx, { fullName, phone, email, role: 'ADMIN' })
    await audit(null, 'ADMIN_CREATED_BY_SCRIPT', { entity: 'User', entityId: created.user.id, tx })
    return created
  })
  console.log(`Đã tạo admin "${user.fullName}" (SĐT ${user.phone}).`)
  console.log(`Mật khẩu tạm: ${tempPassword}`)
  console.log('Đăng nhập rồi đổi mật khẩu ngay. Mật khẩu tạm này không được lưu ở đâu khác.')
} catch (error) {
  console.error(error?.message ?? error)
  process.exitCode = 1
} finally {
  await prisma.$disconnect()
}
