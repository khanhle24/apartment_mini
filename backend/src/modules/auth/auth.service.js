import bcrypt from 'bcryptjs'
import { prisma } from '../../lib/prisma.js'
import { badRequest, unauthorized } from '../../lib/errors.js'
import { normalizePhone } from '../../lib/phone.js'
import { createRefreshToken, hashToken, signAccessToken } from '../../lib/tokens.js'
import { loadAccess } from '../../middleware/auth.js'

const PUBLIC_USER = { id: true, phone: true, fullName: true, email: true, role: true, avatarUrl: true, mustChangePassword: true }

async function issueTokens(user) {
  const refresh = createRefreshToken()
  await prisma.refreshToken.create({ data: { userId: user.id, tokenHash: refresh.tokenHash, expiresAt: refresh.expiresAt } })
  return { accessToken: signAccessToken(user), refreshToken: refresh.token, refreshExpiresAt: refresh.expiresAt }
}

export async function login(phoneInput, password) {
  const phone = normalizePhone(phoneInput)
  const user = phone && (await prisma.user.findUnique({ where: { phone } }))
  // Cùng một thông báo cho sai SĐT hay sai mật khẩu để không lộ tài khoản tồn tại.
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    throw unauthorized('Số điện thoại hoặc mật khẩu không đúng')
  }
  if (!user.isActive) throw unauthorized('Tài khoản đã bị khóa')
  return issueTokens(user)
}

/** Đổi refresh token cũ lấy cặp token mới (xoay vòng: token cũ bị thu hồi). */
export async function refresh(refreshToken) {
  if (!refreshToken) throw unauthorized()
  const stored = await prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(refreshToken) }, include: { user: true } })
  if (!stored || stored.revokedAt || stored.expiresAt < new Date() || !stored.user.isActive) {
    throw unauthorized('Phiên đăng nhập đã hết hạn')
  }
  await prisma.refreshToken.update({ where: { id: stored.id }, data: { revokedAt: new Date() } })
  return issueTokens(stored.user)
}

export async function logout(refreshToken) {
  if (!refreshToken) return
  await prisma.refreshToken.updateMany({
    where: { tokenHash: hashToken(refreshToken), revokedAt: null },
    data: { revokedAt: new Date() },
  })
}

export async function getProfile(userId) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: PUBLIC_USER })
  const access = await loadAccess(user)
  const buildings = await prisma.building.findMany({
    where: access.buildingIds === 'ALL' ? {} : { id: { in: access.buildingIds } },
    select: { id: true, name: true },
    orderBy: { id: 'asc' },
  })
  let residency = null
  if (access.residency) {
    const room = await prisma.room.findUnique({ where: { id: access.residency.roomId }, select: { code: true } })
    residency = { ...access.residency, roomCode: room?.code }
  }
  return { user, buildings, residency, readOnly: access.readOnly }
}

export async function changePassword(userId, currentPassword, newPassword) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } })
  if (!(await bcrypt.compare(currentPassword, user.passwordHash))) throw badRequest('Mật khẩu hiện tại không đúng')
  if (currentPassword === newPassword) throw badRequest('Mật khẩu mới phải khác mật khẩu cũ')

  const passwordHash = await bcrypt.hash(newPassword, 10)
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { passwordHash, mustChangePassword: false } }),
    // Đăng xuất các thiết bị khác
    prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } }),
  ])
  return issueTokens(user)
}

export const hashPassword = (password) => bcrypt.hash(password, 10)
