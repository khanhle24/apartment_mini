import { prisma } from '../../lib/prisma.js'

/**
 * Tài khoản của bản demo công khai: mỗi vai trò một tài khoản, vào bằng nút "Dùng thử" (không cần mật khẩu).
 * SĐT thuộc dải 09000001xx chỉ dùng cho dữ liệu giả.
 */
export const DEMO_ACCOUNTS = {
  MANAGER: { phone: '0900000102', fullName: 'Trần Thu Hương', description: 'Quản lý tòa: hóa đơn, phòng, người thuê' },
  TENANT: {
    phone: '0900000103',
    fullName: 'Nguyễn Minh Anh',
    description: 'Người thuê phòng P201: hóa đơn, xe, phiếu',
  },
  ADMIN: { phone: '0900000101', fullName: 'Lê Quản Trị', description: 'Admin hệ thống: tòa nhà, tài khoản quản lý' },
}

export const DEMO_ROLES = /** @type {const} */ (['MANAGER', 'TENANT', 'ADMIN'])

/** Dấu hiệu trong nhật ký cho biết DB này do bản demo tạo ra (chỉ khi có dấu này mới được xóa / đăng nhập demo) */
export const DEMO_MARKER = 'DEMO_SEEDED'

/** DB đã có dữ liệu do bản demo tạo chưa */
export async function hasDemoData() {
  return Boolean(await prisma.auditLog.findFirst({ where: { action: DEMO_MARKER }, select: { id: true } }))
}
