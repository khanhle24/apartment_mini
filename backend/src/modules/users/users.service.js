import { audit } from '../../lib/audit.js'
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js'
import { generateTempPassword, hashPassword, verifyPassword } from '../../lib/password.js'
import { prisma } from '../../lib/prisma.js'

export const ACCOUNT_SELECT = {
  id: true,
  phone: true,
  fullName: true,
  email: true,
  role: true,
  isActive: true,
  mustChangePassword: true,
  lastLoginAt: true,
  createdAt: true,
}

/** Báo lỗi rõ ràng nếu SĐT hoặc email đã thuộc tài khoản khác. */
export async function assertUnique(db, { phone, email }, exceptUserId) {
  if (phone) {
    const found = await db.user.findUnique({ where: { phone }, select: { id: true } })
    if (found && found.id !== exceptUserId) throw conflict('Số điện thoại này đã có tài khoản')
  }
  if (email) {
    const found = await db.user.findUnique({ where: { email }, select: { id: true } })
    if (found && found.id !== exceptUserId) throw conflict('Email này đã được dùng cho tài khoản khác')
  }
}

/**
 * Tạo tài khoản mới với mật khẩu tạm (bắt đổi ở lần đăng nhập đầu).
 * Trả về mật khẩu tạm DUY NHẤT một lần để người tạo đưa cho chủ tài khoản — không lưu ở đâu khác.
 * `db` có thể là transaction.
 */
export async function createAccount(db, { fullName, phone, email = null, role }) {
  await assertUnique(db, { phone, email })
  const tempPassword = generateTempPassword()
  const user = await db.user.create({
    data: { fullName, phone, email, role, passwordHash: await hashPassword(tempPassword), mustChangePassword: true },
    select: ACCOUNT_SELECT,
  })
  return { user, tempPassword }
}

/**
 * Tòa đang "giữ" một người thuê — chỉ quản lý tòa này mới quản trị được tài khoản đó:
 *   - đang ở (ACTIVE / LEAVING) → tòa đang ở;
 *   - đã chuyển đi hẳn → tòa của lượt ở gần nhất;
 *   - chưa từng ở → không tòa nào.
 * KHÔNG dùng mọi tòa từng ở: người đã sang tòa B thì quản lý tòa A cũ không còn quyền.
 */
async function owningBuildingOfTenant(userId) {
  const membership =
    (await prisma.contractMember.findFirst({
      where: { userId, status: { not: 'LEFT' } },
      select: { contract: { select: { buildingId: true } } },
    })) ??
    (await prisma.contractMember.findFirst({
      where: { userId },
      orderBy: [{ leftOn: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }],
      select: { contract: { select: { buildingId: true } } },
    }))
  return membership?.contract.buildingId ?? null
}

/**
 * Ai được quản trị tài khoản `target` (đặt lại mật khẩu, sửa thông tin):
 *   - Admin: quản lý và người thuê (không tác động admin khác);
 *   - Quản lý: chỉ người thuê đang ở tòa mình, hoặc đã chuyển đi mà lần ở gần nhất là tòa mình;
 *   - Không ai dùng chức năng này cho chính mình.
 */
export async function assertCanManageUser(access, target) {
  if (target.id === access.userId) throw badRequest('Hãy dùng chức năng Đổi mật khẩu / Hồ sơ của bạn')
  if (target.anonymizedAt) throw badRequest('Tài khoản này đã được ẩn danh sau khi chuyển đi')
  if (access.role === 'ADMIN') {
    if (target.role === 'ADMIN') throw forbidden()
    return
  }
  if (access.role === 'MANAGER' && target.role === 'TENANT') {
    const buildingId = await owningBuildingOfTenant(target.id)
    if (buildingId && access.buildingIds.includes(buildingId)) return
  }
  throw forbidden()
}

export async function resetPasswordByStaff(req, userId) {
  const target = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, anonymizedAt: true },
  })
  if (!target) throw notFound('Không tìm thấy tài khoản')
  await assertCanManageUser(req.access, target)

  const tempPassword = generateTempPassword()
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: {
        passwordHash: await hashPassword(tempPassword),
        mustChangePassword: true,
        failedLoginCount: 0,
        lockedUntil: null,
      },
    })
    // Đăng xuất mọi thiết bị của tài khoản đó
    await tx.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } })
    await tx.pushSubscription.deleteMany({ where: { userId } })
    await audit(req, 'PASSWORD_RESET_BY_STAFF', { entity: 'User', entityId: userId, tx })
  })
  return { tempPassword }
}

/** Người dùng tự sửa hồ sơ: chỉ họ tên và email. Đổi SĐT phải nhờ quản lý. */
export async function updateMyProfile(req, { fullName, email, currentPassword }) {
  const userId = req.access.userId
  if (email !== undefined) {
    const me = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { email: true, passwordHash: true },
    })
    // Email dùng để đặt lại mật khẩu nên đổi email phải nhập lại mật khẩu: máy đang đăng nhập bị người khác cầm cũng không chiếm được tài khoản
    if ((email ?? '') !== (me.email ?? '')) {
      if (!currentPassword) throw badRequest('Nhập mật khẩu hiện tại để đổi email')
      if (!(await verifyPassword(currentPassword, me.passwordHash))) throw badRequest('Mật khẩu hiện tại không đúng')
    }
    await assertUnique(prisma, { email }, userId)
  }
  const user = await prisma.user.update({
    where: { id: userId },
    data: { ...(fullName !== undefined && { fullName }), ...(email !== undefined && { email }) },
    select: ACCOUNT_SELECT,
  })
  await audit(req, 'PROFILE_UPDATED', {
    entity: 'User',
    entityId: userId,
    meta: { fields: [fullName !== undefined && 'fullName', email !== undefined && 'email'].filter(Boolean) },
  })
  return user
}

/** Khóa/mở tài khoản. Khóa thì đăng xuất mọi thiết bị. */
export async function setActive(db, req, userId, isActive) {
  await db.user.update({ where: { id: userId }, data: { isActive } })
  if (!isActive) {
    await db.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } })
    await db.pushSubscription.deleteMany({ where: { userId } })
  }
  await audit(req, isActive ? 'ACCOUNT_UNLOCKED' : 'ACCOUNT_LOCKED', { entity: 'User', entityId: userId, tx: db })
}
