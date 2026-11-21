import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'
import { config } from '../../config.js'
import { audit } from '../../lib/audit.js'
import { prisma } from '../../lib/prisma.js'
import { HttpError, badRequest, unauthorized } from '../../lib/errors.js'
import { normalizePhone } from '../../lib/phone.js'
import { createRefreshToken, hashToken, signAccessToken } from '../../lib/tokens.js'
import { loadAccess } from '../../middleware/auth.js'

const BCRYPT_COST = 11
const PUBLIC_USER = {
  id: true,
  phone: true,
  fullName: true,
  email: true,
  role: true,
  avatarUrl: true,
  mustChangePassword: true,
  privacyAcceptedAt: true,
}

export const hashPassword = (password) => bcrypt.hash(password, BCRYPT_COST)

/** Che bớt SĐT trước khi ghi log: 0900***003 */
const maskPhone = (phone) => (phone ? `${phone.slice(0, 4)}***${phone.slice(-3)}` : null)

// Băm giả để thời gian phản hồi khi SĐT không tồn tại giống khi sai mật khẩu (chống dò tài khoản).
let dummyHash
const getDummyHash = async () => (dummyHash ??= await bcrypt.hash(crypto.randomUUID(), BCRYPT_COST))

/**
 * Thông báo khi bị chặn đăng nhập. CỐ Ý giống hệt thông báo của bộ giới hạn theo IP+SĐT
 * (middleware/rateLimit.js) để kẻ dò không phân biệt được "SĐT có tài khoản bị khóa" với "SĐT không tồn tại".
 */
export const TOO_MANY_ATTEMPTS_MESSAGE = 'Đăng nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.'
const tooManyAttempts = () => new HttpError(429, TOO_MANY_ATTEMPTS_MESSAGE)

/** Tạo cặp token. `familyId` mới khi đăng nhập, giữ nguyên khi làm mới. */
async function issueTokens(user, { familyId = crypto.randomUUID(), req, db = prisma } = {}) {
  const refresh = createRefreshToken()
  const record = await db.refreshToken.create({
    data: {
      userId: user.id,
      familyId,
      tokenHash: refresh.tokenHash,
      expiresAt: refresh.expiresAt,
      userAgent: req?.get?.('user-agent')?.slice(0, 300),
    },
  })
  return {
    accessToken: signAccessToken(user),
    refreshToken: refresh.token,
    refreshExpiresAt: refresh.expiresAt,
    recordId: record.id,
  }
}

export async function login(phoneInput, password, req) {
  const phone = normalizePhone(phoneInput)
  const user = phone ? await prisma.user.findUnique({ where: { phone } }) : null
  const now = new Date()

  if (!user) {
    await bcrypt.compare(password, await getDummyHash())
    await audit(req, 'AUTH_LOGIN_FAILED', { meta: { phone: maskPhone(phone), reason: 'unknown_phone' } })
    throw unauthorized('Số điện thoại hoặc mật khẩu không đúng')
  }

  if (user.lockedUntil && user.lockedUntil > now) {
    await audit(req, 'AUTH_LOGIN_BLOCKED', { actorId: user.id })
    throw tooManyAttempts()
  }

  const passwordOk = await bcrypt.compare(password, user.passwordHash)
  if (!passwordOk) {
    // Tăng nguyên tử: nhiều request sai gửi song song vẫn được đếm đủ, không lách được giới hạn
    const { failedLoginCount: failed } = await prisma.user.update({
      where: { id: user.id },
      data: { failedLoginCount: { increment: 1 } },
      select: { failedLoginCount: true },
    })
    const lock = failed >= config.auth.maxFailedLogins
    if (lock) {
      await prisma.user.update({
        where: { id: user.id },
        data: { failedLoginCount: 0, lockedUntil: new Date(now.getTime() + config.auth.lockMinutes * 60000) },
      })
    }
    await audit(req, lock ? 'AUTH_ACCOUNT_LOCKED' : 'AUTH_LOGIN_FAILED', {
      actorId: user.id,
      meta: { attempt: failed },
    })
    // Lần sai vừa gây khóa vẫn trả 401 như mọi lần sai khác; từ lần sau mới trả 429 — giống hệt SĐT không tồn tại
    // (bộ giới hạn IP+SĐT chặn từ lần thứ 6), nên không suy ra được SĐT nào có tài khoản.
    throw unauthorized('Số điện thoại hoặc mật khẩu không đúng')
  }

  if (!user.isActive) {
    await audit(req, 'AUTH_LOGIN_FAILED', { actorId: user.id, meta: { reason: 'inactive' } })
    throw unauthorized('Tài khoản đã bị khóa. Vui lòng liên hệ quản lý.')
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: now },
  })
  await audit(req, 'AUTH_LOGIN', { actorId: user.id })
  return issueTokens(user, { req })
}

/**
 * Đổi refresh token lấy cặp mới (xoay vòng). Nếu một token ĐÃ THU HỒI bị gửi lại:
 *   - trong vài giây sau khi xoay vòng (2 tab làm mới cùng lúc): coi là bình thường, cấp token mới cùng họ;
 *   - còn lại: nghi token bị đánh cắp → thu hồi mọi phiên của người dùng.
 */
export async function refresh(refreshToken, req) {
  if (!refreshToken) throw unauthorized()
  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashToken(refreshToken) },
    include: { user: true },
  })
  if (!stored) throw unauthorized('Phiên đăng nhập đã hết hạn')

  const now = new Date()
  if (stored.revokedAt) {
    // Thu hồi do đăng xuất / đổi mật khẩu (không có token thay thế): chỉ là phiên đã hết, không phải đánh cắp
    if (!stored.replacedById) throw unauthorized('Phiên đăng nhập đã hết hạn')
    const graceMs = config.auth.reuseGraceSeconds * 1000
    const benign = now.getTime() - stored.revokedAt.getTime() < graceMs
    if (!benign) {
      await prisma.refreshToken.updateMany({
        where: { userId: stored.userId, revokedAt: null },
        data: { revokedAt: now },
      })
      await audit(req, 'AUTH_REFRESH_REUSE', { actorId: stored.userId, meta: { familyId: stored.familyId } })
      throw unauthorized('Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.')
    }
  }
  if (stored.expiresAt < now || !stored.user.isActive) throw unauthorized('Phiên đăng nhập đã hết hạn')

  return prisma.$transaction(async (tx) => {
    const tokens = await issueTokens(stored.user, { familyId: stored.familyId, req, db: tx })
    if (!stored.revokedAt) {
      await tx.refreshToken.update({
        where: { id: stored.id },
        data: { revokedAt: now, replacedById: tokens.recordId },
      })
    }
    return tokens
  })
}

/** Đăng xuất: thu hồi cả họ token của thiết bị này. */
export async function logout(refreshToken, req) {
  if (!refreshToken) return
  const stored = await prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(refreshToken) } })
  if (!stored) return
  await prisma.refreshToken.updateMany({
    where: { familyId: stored.familyId, revokedAt: null },
    data: { revokedAt: new Date() },
  })
  await audit(req, 'AUTH_LOGOUT', { actorId: stored.userId })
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

export async function changePassword(userId, currentPassword, newPassword, req) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } })
  if (!(await bcrypt.compare(currentPassword, user.passwordHash))) throw badRequest('Mật khẩu hiện tại không đúng')
  if (currentPassword === newPassword) throw badRequest('Mật khẩu mới phải khác mật khẩu cũ')

  const passwordHash = await hashPassword(newPassword)
  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: { passwordHash, mustChangePassword: false, failedLoginCount: 0, lockedUntil: null },
    }),
    // Đăng xuất mọi thiết bị, kể cả thiết bị đang dùng (sẽ nhận phiên mới bên dưới)
    prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } }),
  ])
  await audit(req, 'AUTH_PASSWORD_CHANGED', { actorId: userId })
  return issueTokens(user, { req })
}

export async function acceptPrivacy(userId, req) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { privacyAcceptedAt: true } })
  if (user.privacyAcceptedAt) return
  await prisma.user.update({ where: { id: userId }, data: { privacyAcceptedAt: new Date() } })
  await audit(req, 'PRIVACY_ACCEPTED', { actorId: userId })
}
