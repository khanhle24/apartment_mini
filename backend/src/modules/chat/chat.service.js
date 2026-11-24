// Chat: nhóm chung của tòa và chat 1-1. Chỉ người đang ở và quản lý của tòa tham gia (admin không vào chat).
// Quyền đọc / gửi luôn tính theo tình trạng hiện tại (đang ở tòa nào), không dựa vào bảng thành viên cũ.
import { Prisma } from '@prisma/client'
import { audit } from '../../lib/audit.js'
import { badRequest, forbidden, notFound } from '../../lib/errors.js'
import { logger } from '../../lib/logger.js'
import { prisma } from '../../lib/prisma.js'
import { emitToUsers } from '../../lib/realtime.js'
import { assertBuildingAccess, canAccessBuilding } from '../../middleware/auth.js'
import { MEDIA_SELECT, mediaView } from '../media/media.service.js'

export const MAX_BODY = 2000
export const PAGE_SIZE = 30
/** Số cuộc chat riêng mới một người thuê được mở trong 24 giờ. */
export const MAX_NEW_DIRECT_PER_DAY = 10
/** Số người một tài khoản được chặn. */
const MAX_BLOCKS = 200

const USER_BRIEF = { id: true, fullName: true, role: true }
/** Thẻ bài đăng chợ đính kèm tin nhắn. */
const LISTING_CARD = {
  select: {
    id: true,
    title: true,
    price: true,
    status: true,
    media: { where: { kind: 'IMAGE' }, orderBy: { id: 'asc' }, take: 1, select: MEDIA_SELECT },
  },
}
const cardOf = (listing) =>
  listing
    ? {
        id: listing.id,
        title: listing.title,
        price: listing.price,
        status: listing.status,
        cover: listing.media[0] ? mediaView(listing.media[0]) : null,
      }
    : null

// ───────────────────────── Tiện ích ─────────────────────────

/** Tòa mà thao tác diễn ra: người thuê lấy từ lượt ở; quản lý phải chỉ rõ (hoặc chỉ có một tòa). */
export function resolveBuilding(access, buildingId) {
  if (access.role === 'TENANT') {
    if (!access.residency) throw forbidden('Chức năng chỉ dành cho người đang thuê phòng')
    return access.residency.buildingId
  }
  if (access.role !== 'MANAGER') throw forbidden()
  const id = buildingId ?? (access.buildingIds.length === 1 ? access.buildingIds[0] : null)
  if (!id) throw badRequest('Cần chọn tòa nhà')
  assertBuildingAccess(access, id)
  return id
}

/** Xóa ký tự điều khiển (giữ xuống dòng, tab); tin nhắn luôn là văn bản thuần. */
export function cleanBody(raw) {
  let out = ''
  for (const ch of String(raw).replace(/\r\n?/g, '\n')) {
    const code = ch.codePointAt(0)
    const control = (code < 32 && code !== 9 && code !== 10) || code === 127
    // Bỏ ký tự ẩn / đảo chiều chữ; giữ U+200C và U+200D vì cần để ghép emoji (👨‍👩‍👧)
    const invisible =
      (code >= 0x200b && code <= 0x200f && code !== 0x200c && code !== 0x200d) ||
      (code >= 0x202a && code <= 0x202e) ||
      (code >= 0x2066 && code <= 0x2069)
    if (!control && !invisible) out += ch
  }
  return out.trim()
}

/** Người này đang là thành viên của tòa (đang ở hoặc quản lý) và tài khoản còn hoạt động? */
async function isInBuilding(userId, buildingId) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { isActive: true, role: true } })
  if (!user?.isActive) return false
  if (user.role === 'MANAGER') {
    return Boolean(await prisma.buildingManager.findUnique({ where: { buildingId_userId: { buildingId, userId } } }))
  }
  if (user.role !== 'TENANT') return false
  return Boolean(
    await prisma.contractMember.findFirst({
      where: { userId, status: { not: 'LEFT' }, contract: { buildingId } },
      select: { id: true },
    }),
  )
}

/** Mọi người đang nằm trong nhóm chung của tòa: người đang ở + quản lý. */
export async function groupRecipientIds(buildingId) {
  const [residents, managers] = await Promise.all([
    prisma.contractMember.findMany({
      where: { status: { not: 'LEFT' }, contract: { buildingId }, user: { isActive: true } },
      select: { userId: true },
    }),
    prisma.buildingManager.findMany({ where: { buildingId, user: { isActive: true } }, select: { userId: true } }),
  ])
  return [...new Set([...residents, ...managers].map((row) => row.userId))]
}

/** Mã phòng đang ở của một nhóm người (chỉ người thuê đang ở). */
async function roomCodesOf(userIds, buildingId) {
  if (!userIds.length) return new Map()
  const rows = await prisma.contractMember.findMany({
    where: { userId: { in: userIds }, status: { not: 'LEFT' }, contract: { buildingId } },
    select: { userId: true, contract: { select: { room: { select: { code: true } } } } },
  })
  return new Map(rows.map((row) => [row.userId, row.contract.room.code]))
}

/** Nhóm chung của tòa; tạo khi chưa có. Khóa duy nhất chống tạo trùng khi hai người mở cùng lúc. */
async function ensureGroup(buildingId) {
  const found = await prisma.conversation.findFirst({ where: { buildingId, type: 'BUILDING' }, select: { id: true } })
  if (found) return found
  try {
    return await prisma.conversation.create({
      data: { buildingId, type: 'BUILDING', key: `B:${buildingId}` },
      select: { id: true },
    })
  } catch (error) {
    if (error?.code !== 'P2002') throw error
    return prisma.conversation.findFirstOrThrow({ where: { buildingId, type: 'BUILDING' }, select: { id: true } })
  }
}

/** Bản ghi "đọc đến đâu" của người dùng trong nhóm; quyền vào nhóm đã được kiểm tra trước đó. */
async function ensureGroupMember(conversationId, userId) {
  const where = { conversationId_userId: { conversationId, userId } }
  const found = await prisma.conversationMember.findUnique({ where, select: { leftAt: true } })
  if (found && !found.leftAt) return // đã có: không ghi lại (hàm này chạy mỗi lần người dùng thăm dò số tin chưa đọc)
  // Quay lại sau khi đã rời: tính từ bây giờ, tin lúc vắng mặt không thành "chưa đọc"
  await prisma.conversationMember.upsert({
    where,
    update: { leftAt: null, joinedAt: new Date(), lastReadMessageId: null },
    create: { conversationId, userId },
  })
}

const BLOCKED_BY_ME = 'Bạn đã chặn người này. Hãy bỏ chặn để nhắn tin.'
const BLOCKED_ME = 'Bạn không thể nhắn tin cho người này.'

/** Quan hệ chặn giữa mình và một người khác. */
async function blockState(userId, otherId) {
  const rows = await prisma.chatBlock.findMany({
    where: {
      OR: [
        { blockerId: userId, blockedId: otherId },
        { blockerId: otherId, blockedId: userId },
      ],
    },
    select: { blockerId: true },
  })
  return { byMe: rows.some((r) => r.blockerId === userId), me: rows.some((r) => r.blockerId === otherId) }
}

/** Cuộc trò chuyện mà người dùng được phép xem; không thì "không tìm thấy" (không lộ cuộc trò chuyện có tồn tại). */
async function loadConversation(access, id) {
  const conversation = await prisma.conversation.findUnique({
    where: { id },
    select: { id: true, type: true, buildingId: true },
  })
  if (!conversation || !canAccessBuilding(access, conversation.buildingId)) {
    throw notFound('Không tìm thấy cuộc trò chuyện')
  }
  if (conversation.type === 'DIRECT') {
    const member = await prisma.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId: id, userId: access.userId } },
      select: { leftAt: true },
    })
    // Quản lý của tòa cũng không đọc được chat riêng của người khác
    if (!member || member.leftAt) throw notFound('Không tìm thấy cuộc trò chuyện')
  }
  return conversation
}

const messageView = (m, { staff, rooms }) => {
  const hidden = Boolean(m.hiddenAt)
  return {
    id: m.id,
    conversationId: m.conversationId,
    senderId: m.senderId,
    senderName: m.sender.fullName,
    senderRole: m.sender.role,
    senderRoom: rooms?.get(m.senderId) ?? null,
    // Tin bị ẩn: chỉ quản lý còn thấy nội dung gốc (để xử lý); người thuê chỉ thấy là đã bị ẩn
    body: hidden && !staff ? null : m.body,
    hidden,
    removed: m.body === '', // tài khoản đã ẩn danh
    listing: hidden && !staff ? null : cardOf(m.listing),
    createdAt: m.createdAt,
  }
}

// ───────────────────────── Danh sách ─────────────────────────

/** Số tin chưa đọc theo từng cuộc trò chuyện trong các tòa cho trước. */
async function unreadByConversation(userId, buildingIds) {
  if (!buildingIds.length) return []
  return prisma.$queryRaw`
    SELECT m."conversationId" AS "conversationId", COUNT(*)::int AS "count"
    FROM "Message" m
    JOIN "Conversation" c ON c."id" = m."conversationId"
    JOIN "ConversationMember" cm ON cm."conversationId" = m."conversationId" AND cm."userId" = ${userId} AND cm."leftAt" IS NULL
    WHERE c."buildingId" IN (${Prisma.join(buildingIds)})
      AND m."id" > COALESCE(cm."lastReadMessageId", 0)
      AND m."createdAt" >= cm."joinedAt"
      AND m."senderId" <> ${userId}
      AND m."hiddenAt" IS NULL
    GROUP BY m."conversationId"`
}

export async function unreadTotal(access) {
  if (access.role === 'ADMIN') return 0
  const buildingIds = access.buildingIds === 'ALL' ? [] : access.buildingIds
  for (const buildingId of buildingIds) {
    const group = await ensureGroup(buildingId)
    await ensureGroupMember(group.id, access.userId)
  }
  const rows = await unreadByConversation(access.userId, buildingIds)
  return rows.reduce((sum, row) => sum + row.count, 0)
}

export async function listConversations(access, buildingId) {
  const id = resolveBuilding(access, buildingId)
  const group = await ensureGroup(id)
  await ensureGroupMember(group.id, access.userId)

  const direct = await prisma.conversation.findMany({
    where: { buildingId: id, type: 'DIRECT', members: { some: { userId: access.userId, leftAt: null } } },
    select: { id: true, members: { select: { userId: true, user: { select: USER_BRIEF } } } },
    orderBy: [{ lastMessageAt: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }],
    take: 100,
  })
  const ids = [group.id, ...direct.map((c) => c.id)]

  const others = direct.map((c) => c.members.find((m) => m.userId !== access.userId)).filter(Boolean)
  const [unread, building, lasts, rooms, blocks] = await Promise.all([
    unreadByConversation(access.userId, [id]),
    prisma.building.findUnique({ where: { id }, select: { name: true } }),
    // Tin cuối của từng cuộc trò chuyện trong MỘT truy vấn
    prisma.$queryRaw`
      SELECT DISTINCT ON ("conversationId") "id", "conversationId", "senderId", "body", "hiddenAt", "createdAt"
      FROM "Message"
      WHERE "conversationId" IN (${Prisma.join(ids)})
      ORDER BY "conversationId", "id" DESC`,
    roomCodesOf(
      others.map((m) => m.userId),
      id,
    ),
    prisma.chatBlock.findMany({
      where: { blockerId: access.userId, blockedId: { in: others.map((m) => m.userId) } },
      select: { blockedId: true },
    }),
  ])
  const unreadOf = new Map(unread.map((row) => [row.conversationId, row.count]))
  const lastOf = new Map(lasts.map((m) => [m.conversationId, m]))
  const blockedByMe = new Set(blocks.map((b) => b.blockedId))

  const preview = (conversationId) => {
    const last = lastOf.get(conversationId)
    if (!last) return null
    return {
      senderId: last.senderId,
      body: last.hiddenAt || last.body === '' ? null : last.body,
      createdAt: last.createdAt,
    }
  }

  const items = [
    {
      id: group.id,
      type: 'BUILDING',
      title: `Nhóm chung ${building?.name ?? 'tòa nhà'}`,
      subtitle: null,
      unread: unreadOf.get(group.id) ?? 0,
      last: preview(group.id),
    },
    ...direct.map((c) => {
      const other = c.members.find((m) => m.userId !== access.userId)
      return {
        id: c.id,
        type: 'DIRECT',
        title: other?.user.fullName ?? 'Người dùng',
        otherUserId: other?.userId ?? null,
        otherRole: other?.user.role ?? null,
        blockedByMe: other ? blockedByMe.has(other.userId) : false,
        subtitle: other
          ? other.user.role === 'MANAGER'
            ? 'Quản lý'
            : rooms.get(other.userId)
              ? `Phòng ${rooms.get(other.userId)}`
              : null
          : null,
        unread: unreadOf.get(c.id) ?? 0,
        last: preview(c.id),
      }
    }),
  ]
  return { buildingId: id, items }
}

/** Những người có thể nhắn riêng: người đang ở và quản lý cùng tòa (chỉ tên, mã phòng, không có SĐT). */
export async function people(access, { buildingId, q }) {
  const id = resolveBuilding(access, buildingId)
  const search = q?.trim()
  const [managers, residents] = await Promise.all([
    prisma.buildingManager.findMany({
      where: {
        buildingId: id,
        userId: { not: access.userId },
        user: { isActive: true, ...(search && { fullName: { contains: search, mode: 'insensitive' } }) },
      },
      select: { user: { select: USER_BRIEF } },
      take: 20,
    }),
    prisma.contractMember.findMany({
      where: {
        status: { not: 'LEFT' },
        contract: { buildingId: id },
        userId: { not: access.userId },
        user: { isActive: true },
        ...(search && {
          OR: [
            { user: { fullName: { contains: search, mode: 'insensitive' } } },
            { contract: { room: { code: { contains: search, mode: 'insensitive' } } } },
          ],
        }),
      },
      select: { user: { select: USER_BRIEF }, contract: { select: { room: { select: { code: true } } } } },
      orderBy: [{ contract: { room: { code: 'asc' } } }, { id: 'asc' }],
      take: 50,
    }),
  ])
  return {
    items: [
      ...managers.map((m) => ({ id: m.user.id, fullName: m.user.fullName, role: m.user.role, roomCode: null })),
      ...residents.map((m) => ({
        id: m.user.id,
        fullName: m.user.fullName,
        role: m.user.role,
        roomCode: m.contract.room.code,
      })),
    ],
  }
}

// ───────────────────────── Chat 1-1 ─────────────────────────

/** Mở (hoặc tạo) cuộc chat 1-1 với một người cùng tòa. */
export async function startDirect(access, { userId: otherId, buildingId }) {
  const id = resolveBuilding(access, buildingId)
  if (otherId === access.userId) throw badRequest('Không thể nhắn tin cho chính mình')
  if (!(await isInBuilding(otherId, id))) throw notFound('Không tìm thấy người này trong tòa nhà')

  const key = `D:${id}:${Math.min(access.userId, otherId)}:${Math.max(access.userId, otherId)}`
  let conversation = await prisma.conversation.findUnique({ where: { key }, select: { id: true } })
  if (!conversation) {
    const blocks = await blockState(access.userId, otherId)
    if (blocks.me) throw badRequest(BLOCKED_ME)
    if (blocks.byMe) throw badRequest(BLOCKED_BY_ME)
    // Người thuê chỉ được mở một số cuộc chat riêng mới mỗi ngày (chống nhắn hàng loạt); quản lý không bị giới hạn
    if (access.role === 'TENANT') {
      const opened = await prisma.conversation.count({
        where: {
          createdById: access.userId,
          type: 'DIRECT',
          createdAt: { gt: new Date(Date.now() - 24 * 3_600_000) },
        },
      })
      if (opened >= MAX_NEW_DIRECT_PER_DAY) {
        throw badRequest('Hôm nay bạn đã mở quá nhiều cuộc trò chuyện mới. Vui lòng thử lại vào ngày mai.')
      }
    }
    try {
      conversation = await prisma.conversation.create({
        data: {
          buildingId: id,
          type: 'DIRECT',
          key,
          createdById: access.userId,
          members: { create: [{ userId: access.userId }, { userId: otherId }] },
        },
        select: { id: true },
      })
    } catch (error) {
      if (error?.code !== 'P2002') throw error
      conversation = await prisma.conversation.findUniqueOrThrow({ where: { key }, select: { id: true } })
    }
  } else {
    // Người từng rời tòa rồi thuê lại: mở lại cuộc trò chuyện cũ, tin lúc vắng mặt không tính là chưa đọc
    await prisma.conversationMember.updateMany({
      where: { conversationId: conversation.id, userId: { in: [access.userId, otherId] }, leftAt: { not: null } },
      data: { leftAt: null, joinedAt: new Date(), lastReadMessageId: null },
    })
  }
  return { id: conversation.id, buildingId: id }
}

// ───────────────────────── Tin nhắn ─────────────────────────

export async function listMessages(access, conversationId, { before, limit = PAGE_SIZE }) {
  await loadConversation(access, conversationId)
  const rows = await prisma.message.findMany({
    where: { conversationId, ...(before && { id: { lt: before } }) },
    orderBy: { id: 'desc' },
    take: limit + 1,
    include: { sender: { select: USER_BRIEF }, listing: LISTING_CARD },
  })
  const hasMore = rows.length > limit
  const page = rows.slice(0, limit)
  const conversation = await prisma.conversation.findUniqueOrThrow({
    where: { id: conversationId },
    select: { buildingId: true },
  })
  const rooms = await roomCodesOf([...new Set(page.map((m) => m.senderId))], conversation.buildingId)
  const staff = access.role === 'MANAGER'
  // Mới nhất trước; giao diện tự đảo lại để hiển thị
  return { items: page.map((m) => messageView(m, { staff, rooms })), hasMore }
}

export async function sendMessage(req, conversationId, rawBody, listingId) {
  const { access } = req
  const body = cleanBody(rawBody)
  if (!body) throw badRequest('Nhập nội dung tin nhắn')
  if (body.length > MAX_BODY) throw badRequest(`Tin nhắn tối đa ${MAX_BODY} ký tự`)

  const conversation = await loadConversation(access, conversationId)
  if (listingId != null) {
    // Thẻ bài đăng chỉ gắn vào chat riêng, và là bài đang bán của chính tòa này
    const listing = await prisma.listing.findFirst({
      where: { id: listingId, buildingId: conversation.buildingId, status: 'ACTIVE' },
      select: { id: true },
    })
    if (conversation.type !== 'DIRECT' || !listing) throw badRequest('Bài đăng không hợp lệ hoặc đã ngừng bán')
  }
  let recipients
  if (conversation.type === 'DIRECT') {
    const members = await prisma.conversationMember.findMany({
      where: { conversationId },
      select: { userId: true, leftAt: true },
    })
    const other = members.find((m) => m.userId !== access.userId)
    if (!other || other.leftAt || !(await isInBuilding(other.userId, conversation.buildingId))) {
      throw badRequest('Người này đã chuyển đi hoặc không còn trong tòa nhà nên không nhận được tin nhắn.')
    }
    const blocks = await blockState(access.userId, other.userId)
    if (blocks.byMe) throw badRequest(BLOCKED_BY_ME)
    if (blocks.me) throw badRequest(BLOCKED_ME)
    recipients = members.map((m) => m.userId)
  } else {
    recipients = await groupRecipientIds(conversation.buildingId)
    if (!recipients.includes(access.userId)) recipients.push(access.userId)
  }

  const message = await prisma.$transaction(async (tx) => {
    const created = await tx.message.create({
      data: { conversationId, senderId: access.userId, body, listingId: listingId ?? null },
      include: { sender: { select: USER_BRIEF }, listing: LISTING_CARD },
    })
    await tx.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: created.createdAt } })
    // Tin của chính mình không tính là chưa đọc
    await tx.conversationMember.upsert({
      where: { conversationId_userId: { conversationId, userId: access.userId } },
      update: { lastReadMessageId: created.id, leftAt: null },
      create: { conversationId, userId: access.userId, lastReadMessageId: created.id },
    })
    return created
  })

  const rooms = await roomCodesOf([access.userId], conversation.buildingId)
  const view = messageView(message, { staff: false, rooms })
  try {
    emitToUsers(recipients, 'chat:message', { conversationId, type: conversation.type, message: view })
  } catch (error) {
    logger.warn({ err: error }, 'Không đẩy được tin nhắn realtime')
  }
  return messageView(message, { staff: access.role === 'MANAGER', rooms })
}

/** Đánh dấu đã đọc tới tin mới nhất của cuộc trò chuyện. */
export async function markRead(access, conversationId) {
  const conversation = await loadConversation(access, conversationId)
  const last = await prisma.message.findFirst({
    where: { conversationId },
    orderBy: { id: 'desc' },
    select: { id: true },
  })
  if (!last) return { unread: 0 }
  if (conversation.type === 'BUILDING') await ensureGroupMember(conversationId, access.userId)
  await prisma.conversationMember.updateMany({
    where: {
      conversationId,
      userId: access.userId,
      OR: [{ lastReadMessageId: null }, { lastReadMessageId: { lt: last.id } }],
    },
    data: { lastReadMessageId: last.id },
  })
  return { unread: 0 }
}

/** Quản lý ẩn (hoặc hiện lại) một tin vi phạm trong nhóm chung của tòa mình. Chat 1-1 là riêng tư, không ẩn được. */
export async function setHidden(req, messageId, hidden) {
  const { access } = req
  const message = await prisma.message.findUnique({
    where: { id: messageId },
    select: {
      id: true,
      senderId: true,
      hiddenAt: true,
      conversation: { select: { id: true, type: true, buildingId: true } },
    },
  })
  if (
    !message ||
    message.conversation.type !== 'BUILDING' ||
    !canAccessBuilding(access, message.conversation.buildingId)
  ) {
    throw notFound('Không tìm thấy tin nhắn')
  }
  const { count } = await prisma.message.updateMany({
    where: { id: messageId, hiddenAt: hidden ? null : { not: null } },
    data: hidden ? { hiddenAt: new Date(), hiddenById: access.userId } : { hiddenAt: null, hiddenById: null },
  })
  if (count) {
    // Không ghi nội dung tin vào nhật ký
    await audit(req, hidden ? 'CHAT_MESSAGE_HIDDEN' : 'CHAT_MESSAGE_UNHIDDEN', {
      entity: 'Message',
      entityId: messageId,
      buildingId: message.conversation.buildingId,
      meta: { conversationId: message.conversation.id, senderId: message.senderId },
    })
    const recipients = await groupRecipientIds(message.conversation.buildingId)
    emitToUsers(recipients, 'chat:hidden', { conversationId: message.conversation.id, messageId, hidden })
  }
  return { id: messageId, hidden }
}

// ───────────────────────── Chặn người ─────────────────────────

/** Danh sách người mình đã chặn. */
export async function listBlocks(access) {
  const rows = await prisma.chatBlock.findMany({
    where: { blockerId: access.userId },
    orderBy: { createdAt: 'desc' },
    select: { blocked: { select: { id: true, fullName: true } } },
  })
  return { items: rows.map((r) => r.blocked) }
}

/**
 * Chặn một người thuê cùng tòa: họ không nhắn riêng cho mình được nữa (tin cũ vẫn còn).
 * Không chặn được quản lý (cần liên lạc về việc của tòa); nhóm chung không bị ảnh hưởng, vi phạm ở đó do quản lý ẩn tin.
 */
export async function block(access, { userId: targetId, buildingId }) {
  const id = resolveBuilding(access, buildingId)
  if (targetId === access.userId) throw badRequest('Không thể tự chặn mình')
  const target = await prisma.user.findUnique({ where: { id: targetId }, select: { role: true } })
  if (target?.role === 'MANAGER') throw badRequest('Không thể chặn quản lý của tòa')
  if (!target || !(await isInBuilding(targetId, id))) throw notFound('Không tìm thấy người này trong tòa nhà')
  const count = await prisma.chatBlock.count({ where: { blockerId: access.userId } })
  if (count >= MAX_BLOCKS) throw badRequest('Bạn đã chặn quá nhiều người')
  await prisma.chatBlock.createMany({ data: [{ blockerId: access.userId, blockedId: targetId }], skipDuplicates: true })
  return listBlocks(access)
}

export async function unblock(access, targetId) {
  await prisma.chatBlock.deleteMany({ where: { blockerId: access.userId, blockedId: targetId } })
  return listBlocks(access)
}
