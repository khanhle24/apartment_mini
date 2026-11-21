import { prisma } from './prisma.js'

/**
 * Ghi nhật ký thao tác quan trọng. Không bao giờ làm hỏng request chính nếu ghi lỗi.
 * Không đưa mật khẩu, token, số tài khoản đầy đủ vào `meta`.
 *
 * @param {import('express').Request | null} req  Request hiện tại (lấy actor, IP, user agent)
 * @param {string} action  Mã thao tác, vd AUTH_LOGIN, INVOICE_ISSUED
 * @param {{ entity?: string, entityId?: string|number, buildingId?: number, actorId?: number, meta?: object, tx?: any }} [options]
 *   Truyền `tx` để ghi trong cùng transaction với thao tác nghiệp vụ.
 */
export async function audit(req, action, options = {}) {
  const { entity, entityId, buildingId, meta, tx } = options
  const data = {
    action,
    actorId: options.actorId ?? req?.access?.userId ?? null,
    entity: entity ?? null,
    entityId: entityId == null ? null : String(entityId),
    buildingId: buildingId ?? null,
    ip: req?.ip ?? null,
    userAgent: req?.get?.('user-agent')?.slice(0, 300) ?? null,
    meta: meta ?? undefined,
  }
  try {
    await (tx ?? prisma).auditLog.create({ data })
  } catch (error) {
    if (tx) throw error // trong transaction: để transaction tự hủy cho nhất quán
    req?.log?.error({ err: error, action }, 'Không ghi được audit log')
  }
}
