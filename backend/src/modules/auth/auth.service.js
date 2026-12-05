import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'
import { config } from '../../config.js'
import { audit } from '../../lib/audit.js'
import { prisma } from '../../lib/prisma.js'
import { HttpError, badRequest, unauthorized } from '../../lib/errors.js'
import { normalizePhone } from '../../lib/phone.js'
import { createRefreshToken, hashToken, signAccessToken } from '../../lib/tokens.js'
import { loadAccess } from '../../middleware/auth.js'
import { hashPassword } from '../../lib/password.js'
import { sendMail } from '../../lib/mailer.js'
import { DEMO_ACCOUNTS, hasDemoData } from '../demo/demo.accounts.js'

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

/** Che bớt SĐT trước khi ghi log: 0900***003 */
const maskPhone = (phone) => (phone ? `${phone.slice(0, 4)}***${phone.slice(-3)}` : null)

// Băm giả để thời gian phản hồi khi SĐT không tồn tại giống khi sai mật khẩu (chống dò tài khoản).
let dummyHash
const getDummyHash = async () => (dummyHash ??= await hashPassword(crypto.randomUUID()))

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
 * Bản demo: vào thẳng tài khoản demo của vai trò đã chọn, không cần mật khẩu.
 * Route chỉ mở khi DEMO_MODE bật; ở đây kiểm tra thêm DB có dấu của bản demo, để dù lỡ bật DEMO_MODE
 * trên hệ thống thật cũng không vào được tài khoản thật nào (kể cả tài khoản trùng SĐT demo).
 */
export async function demoLogin(role, req) {
  const account = DEMO_ACCOUNTS[role]
  const user =
    account && (await hasDemoData()) ? await prisma.user.findUnique({ where: { phone: account.phone } }) : null
  if (!user || user.role !== role || !user.isActive) {
    throw new HttpError(503, 'Dữ liệu demo đang được tạo lại. Vui lòng thử lại sau ít phút.')
  }
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } })
  await audit(req, 'AUTH_DEMO_LOGIN', { actorId: user.id, meta: { role } })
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
  // Chỉ người có ít nhất một xe đã duyệt mới thấy chức năng đăng ký giờ lấy xe (SPEC mục 4)
  const hasApprovedVehicle =
    access.role === 'TENANT' &&
    Boolean(await prisma.vehicle.findFirst({ where: { ownerId: userId, status: 'APPROVED' }, select: { id: true } }))
  return { user, buildings, residency, readOnly: access.readOnly, hasApprovedVehicle }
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

// ───────────────────── Quên mật khẩu qua email ─────────────────────

const RESET_GENERIC = 'Nếu email có trong hệ thống, bạn sẽ nhận được hướng dẫn đặt lại mật khẩu trong vài phút.'

/**
 * Gửi link đặt lại mật khẩu. Luôn trả cùng một thông điệp (không lộ email nào có tài khoản).
 * Link chứa token ngẫu nhiên; DB chỉ lưu bản băm, hết hạn sau 30 phút, dùng một lần.
 */
export async function forgotPassword(emailInput, req) {
  const email = emailInput.trim().toLowerCase()
  const user = await prisma.user.findUnique({ where: { email } })
  if (!user || !user.isActive) return { message: RESET_GENERIC }

  const token = crypto.randomBytes(32).toString('base64url')
  const expiresAt = new Date(Date.now() + config.passwordResetMinutes * 60_000)
  await prisma.$transaction([
    // Mỗi lúc chỉ một link còn hiệu lực
    prisma.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } }),
    prisma.passwordResetToken.create({ data: { userId: user.id, tokenHash: hashToken(token), expiresAt } }),
  ])
  await audit(req, 'PASSWORD_RESET_REQUESTED', { actorId: user.id })

  const link = `${config.clientOrigin}/reset-password?token=${token}`
  const text = [
    `Chào ${user.fullName},`,
    '',
    'Bạn (hoặc ai đó) vừa yêu cầu đặt lại mật khẩu tài khoản Chung Cư Mini.',
    `Mở link sau trong ${config.passwordResetMinutes} phút để đặt mật khẩu mới:`,
    link,
    '',
    'Nếu không phải bạn yêu cầu, hãy bỏ qua email này — mật khẩu hiện tại vẫn giữ nguyên.',
  ].join('\n')
  const html = `<p>Chào ${escapeHtml(user.fullName)},</p>
<p>Bạn (hoặc ai đó) vừa yêu cầu đặt lại mật khẩu tài khoản <b>Chung Cư Mini</b>.</p>
<p><a href="${link}" style="background:#0ea5e9;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">Đặt mật khẩu mới</a></p>
<p>Link hết hạn sau ${config.passwordResetMinutes} phút và chỉ dùng được một lần.</p>
<p style="color:#64748b">Nếu không phải bạn yêu cầu, hãy bỏ qua email này — mật khẩu hiện tại vẫn giữ nguyên.</p>`

  // Không chờ gửi xong: thời gian phản hồi giống nhau dù email có tồn tại hay không
  sendMail({ to: email, subject: 'Đặt lại mật khẩu Chung Cư Mini', text, html }).catch((error) =>
    req.log?.error({ err: error }, 'Gửi email đặt lại mật khẩu thất bại'),
  )
  return { message: RESET_GENERIC }
}

export async function resetPasswordWithToken(token, newPassword, req) {
  const record = await prisma.passwordResetToken.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true },
  })
  if (!record || record.usedAt || record.expiresAt < new Date() || !record.user.isActive) {
    throw badRequest('Link đặt lại mật khẩu không hợp lệ hoặc đã hết hạn. Hãy yêu cầu link mới.')
  }
  const passwordHash = await hashPassword(newPassword)
  const now = new Date()
  await prisma.$transaction(async (tx) => {
    // Đánh dấu đã dùng có điều kiện usedAt = null: hai request cùng lúc chỉ một cái thành công
    const claimed = await tx.passwordResetToken.updateMany({
      where: { id: record.id, usedAt: null },
      data: { usedAt: now },
    })
    if (claimed.count !== 1) throw badRequest('Link đặt lại mật khẩu đã được dùng')
    await tx.user.update({
      where: { id: record.userId },
      data: { passwordHash, mustChangePassword: false, failedLoginCount: 0, lockedUntil: null },
    })
    // Đăng xuất mọi thiết bị (có thể có kẻ đang dùng mật khẩu cũ)
    await tx.refreshToken.updateMany({ where: { userId: record.userId, revokedAt: null }, data: { revokedAt: now } })
    await audit(req, 'PASSWORD_RESET_BY_EMAIL', { actorId: record.userId, tx })
  })
}

function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
}
