import { prisma } from '../lib/prisma.js'
import { forbidden, unauthorized } from '../lib/errors.js'
import { verifyAccessToken } from '../lib/tokens.js'

/**
 * Xác thực access token và nạp "phạm vi truy cập" của người dùng vào req.access:
 *   - userId, role, fullName
 *   - buildingIds: 'ALL' (admin) | mảng id tòa (quản lý / người thuê)
 *   - residency: lượt ở hiện tại của người thuê (null nếu không có)
 *   - readOnly: true khi người thuê đã chuyển đi (chỉ được xem hóa đơn cũ)
 */
export async function requireAuth(req, _res, next) {
  const header = req.headers.authorization || ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : null
  if (!token) return next(unauthorized())

  let claims
  try {
    claims = verifyAccessToken(token)
  } catch {
    return next(unauthorized('Phiên đăng nhập đã hết hạn'))
  }

  const user = await prisma.user.findUnique({
    where: { id: claims.userId },
    select: { id: true, role: true, fullName: true, isActive: true, mustChangePassword: true, privacyAcceptedAt: true },
  })
  if (!user || !user.isActive) return next(unauthorized('Tài khoản không còn hoạt động'))

  req.access = await loadAccess(user)
  next()
}

export async function loadAccess(user) {
  const base = {
    userId: user.id,
    role: user.role,
    fullName: user.fullName,
    mustChangePassword: user.mustChangePassword,
    privacyAccepted: Boolean(user.privacyAcceptedAt),
    buildingIds: [],
    residency: null,
    readOnly: false,
  }

  if (user.role === 'ADMIN') return { ...base, buildingIds: 'ALL' }

  if (user.role === 'MANAGER') {
    const rows = await prisma.buildingManager.findMany({ where: { userId: user.id }, select: { buildingId: true } })
    return { ...base, buildingIds: rows.map((row) => row.buildingId) }
  }

  // TENANT: lượt ở chưa kết thúc (ACTIVE hoặc LEAVING)
  const current = await prisma.contractMember.findFirst({
    where: { userId: user.id, status: { not: 'LEFT' } },
    include: { contract: { select: { id: true, buildingId: true, roomId: true, representativeId: true } } },
  })
  if (current) {
    return {
      ...base,
      buildingIds: [current.contract.buildingId],
      residency: {
        memberId: current.id,
        contractId: current.contract.id,
        buildingId: current.contract.buildingId,
        roomId: current.contract.roomId,
        status: current.status,
        isRepresentative: current.contract.representativeId === user.id,
        plannedLeaveOn: current.plannedLeaveOn,
      },
    }
  }

  // Đã chuyển đi: không còn tòa nào, chỉ được xem lại hóa đơn cũ.
  return { ...base, readOnly: true }
}

/** Chỉ cho các vai trò được liệt kê. Ví dụ: requireRole('ADMIN', 'MANAGER') */
export function requireRole(...roles) {
  return (req, _res, next) => (roles.includes(req.access.role) ? next() : next(forbidden()))
}

/** Người thuê phải đang ở (ACTIVE hoặc LEAVING). Quản lý/admin đi qua. */
export function requireActiveResident(req, _res, next) {
  if (req.access.role !== 'TENANT') return next()
  if (!req.access.residency) return next(forbidden('Chức năng chỉ dành cho người đang thuê phòng'))
  next()
}

/**
 * Bắt hoàn tất bước đầu (đồng ý quyền riêng tư + đổi mật khẩu tạm) trước khi dùng chức năng nghiệp vụ.
 * Gắn vào mọi router nghiệp vụ.
 */
export function requireOnboarded(req, _res, next) {
  if (!req.access.privacyAccepted) return next(forbidden('Vui lòng đọc và đồng ý Thông báo quyền riêng tư'))
  if (req.access.mustChangePassword) return next(forbidden('Vui lòng đổi mật khẩu trước khi tiếp tục'))
  next()
}

export function canAccessBuilding(access, buildingId) {
  return access.buildingIds === 'ALL' || access.buildingIds.includes(Number(buildingId))
}

export function assertBuildingAccess(access, buildingId) {
  if (!canAccessBuilding(access, buildingId)) throw forbidden('Bạn không có quyền với tòa nhà này')
}

/** Điều kiện Prisma `where` giới hạn theo các tòa người dùng được phép. */
export function buildingScope(access) {
  return access.buildingIds === 'ALL' ? {} : { buildingId: { in: access.buildingIds } }
}
