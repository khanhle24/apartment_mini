// Phiếu yêu cầu hỗ trợ. docs/SPEC.md mục 8.
// Người thuê đang ở tạo phiếu cho phòng mình (mọi người trong phòng cùng xem và bình luận); quản lý của tòa xử lý.
import { audit } from '../../lib/audit.js'
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js'
import { notify } from '../../lib/notify.js'
import { paginate } from '../../lib/pagination.js'
import { prisma } from '../../lib/prisma.js'
import { assertBuildingAccess } from '../../middleware/auth.js'
import * as media from '../media/media.service.js'

export const MAX_ATTACHMENTS = 5

const LIST_SELECT = {
  id: true,
  buildingId: true,
  title: true,
  category: true,
  priority: true,
  status: true,
  rating: true,
  appointmentAt: true,
  createdAt: true,
  updatedAt: true,
  room: { select: { code: true } },
  createdBy: { select: { id: true, fullName: true } },
  assignee: { select: { id: true, fullName: true } },
  _count: { select: { comments: true, media: true } },
}

const DETAIL_SELECT = {
  ...LIST_SELECT,
  description: true,
  rejectReason: true,
  resolvedAt: true,
  ratingComment: true,
  media: { select: media.MEDIA_SELECT, orderBy: { id: 'asc' } },
  comments: {
    orderBy: { id: 'asc' },
    take: 300,
    select: { id: true, body: true, createdAt: true, author: { select: { id: true, fullName: true, role: true } } },
  },
}

const shapeList = ({ _count, ...t }) => ({ ...t, commentCount: _count.comments, mediaCount: _count.media })
const shapeDetail = ({ media: files, ...t }) => ({ ...shapeList(t), media: files.map(media.mediaView) })

const isStaff = (access) => access.role !== 'TENANT'

/** Điều kiện xem phiếu: người thuê chỉ thấy phiếu của phòng mình (phòng lấy từ lượt ở), quản lý theo tòa được giao. */
function visibleWhere(access, buildingId) {
  if (access.role === 'TENANT') {
    if (!access.residency) throw forbidden('Chức năng chỉ dành cho người đang thuê phòng')
    return { roomId: access.residency.roomId, buildingId: access.residency.buildingId }
  }
  if (!buildingId) throw badRequest('Cần chọn tòa nhà')
  assertBuildingAccess(access, buildingId)
  return { buildingId }
}

async function loadVisible(access, id, db = prisma) {
  const ticket = await db.ticket.findUnique({
    where: { id },
    select: { ...DETAIL_SELECT, roomId: true, createdById: true },
  })
  if (!ticket) throw notFound('Không tìm thấy phiếu')
  if (isStaff(access)) assertBuildingAccess(access, ticket.buildingId)
  else if (ticket.roomId !== access.residency?.roomId) throw notFound('Không tìm thấy phiếu')
  return ticket
}

async function managerIds(db, buildingId) {
  const rows = await db.buildingManager.findMany({ where: { buildingId }, select: { userId: true } })
  return rows.map((r) => r.userId)
}

// ───────────────────────────── Danh sách / chi tiết ─────────────────────────────

export async function list(access, { buildingId, status, category, priority, q, ...pagination }) {
  const scope = visibleWhere(access, buildingId)
  const needle = q?.trim()
  const where = {
    ...scope,
    ...(status && { status }),
    ...(category && { category }),
    ...(priority && { priority }),
    ...(needle && {
      OR: [
        { title: { contains: needle, mode: 'insensitive' } },
        { room: { code: { contains: needle.replace(/\s+/g, ''), mode: 'insensitive' } } },
      ],
    }),
  }
  const [page, counts] = await Promise.all([
    paginate(
      prisma.ticket,
      {
        where,
        select: LIST_SELECT,
        // Phiếu còn mở lên trước (thứ tự trạng thái: Mới, Đang xử lý, Hoàn thành, Từ chối), trong đó phiếu gấp trước, rồi mới nhất.
        // Phiếu gấp đã xong không được chiếm đầu danh sách.
        orderBy: [{ status: 'asc' }, { priority: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      },
      pagination,
    ),
    prisma.ticket.groupBy({ by: ['status'], where: scope, _count: { _all: true } }),
  ])
  const summary = { NEW: 0, IN_PROGRESS: 0, DONE: 0, REJECTED: 0 }
  for (const c of counts) summary[c.status] = c._count._all
  return { ...page, items: page.items.map(shapeList), summary }
}

export async function get(access, id) {
  const { roomId: _roomId, createdById: _createdById, ...ticket } = await loadVisible(access, id)
  return shapeDetail(ticket)
}

// ───────────────────────────── Người thuê ─────────────────────────────

export async function create(req, { title, description, category, priority, mediaIds }) {
  const residency = req.access.residency
  if (!residency) throw forbidden('Chức năng chỉ dành cho người đang thuê phòng')
  const id = await prisma.$transaction(async (tx) => {
    const ticket = await tx.ticket.create({
      data: {
        buildingId: residency.buildingId,
        roomId: residency.roomId,
        createdById: req.access.userId,
        title,
        description,
        category,
        priority,
      },
      include: { room: { select: { code: true } } },
    })
    await media.attach(tx, {
      ids: mediaIds,
      userId: req.access.userId,
      buildingId: residency.buildingId,
      target: { ticketId: ticket.id },
    })
    await notify(tx, await managerIds(tx, residency.buildingId), {
      type: 'TICKET_NEW',
      title: `Phòng ${ticket.room.code} gửi yêu cầu hỗ trợ${priority === 'URGENT' ? ' (gấp)' : ''}`,
      link: `/tickets/${ticket.id}`,
    })
    return ticket.id
  })
  return get(req.access, id)
}

export async function rate(req, id, { rating, comment }) {
  const ticket = await loadVisible(req.access, id)
  if (isStaff(req.access) || ticket.createdById !== req.access.userId) {
    throw forbidden('Chỉ người tạo phiếu mới đánh giá được')
  }
  const { count } = await prisma.ticket.updateMany({
    where: { id, status: 'DONE', rating: null },
    data: { rating, ratingComment: comment ?? null },
  })
  if (!count)
    throw conflict(ticket.status === 'DONE' ? 'Phiếu này đã được đánh giá' : 'Chỉ đánh giá được phiếu đã hoàn thành')
  if (ticket.assignee) {
    await notify(prisma, [ticket.assignee.id], {
      type: 'TICKET_RATED',
      title: `Phòng ${ticket.room.code} đã đánh giá phiếu hỗ trợ`,
      link: `/tickets/${id}`,
    })
  }
  return get(req.access, id)
}

// ───────────────────────────── Bình luận ─────────────────────────────

export async function addComment(req, id, body) {
  const ticket = await loadVisible(req.access, id)
  await prisma.$transaction(async (tx) => {
    await tx.ticketComment.create({ data: { ticketId: id, authorId: req.access.userId, body } })
    // Người thuê bình luận → báo người đang xử lý (hoặc cả quản lý tòa nếu chưa ai nhận); quản lý bình luận → báo người tạo phiếu
    const to = isStaff(req.access)
      ? [ticket.createdBy.id]
      : ticket.assignee
        ? [ticket.assignee.id]
        : await managerIds(tx, ticket.buildingId)
    await notify(
      tx,
      to.filter((userId) => userId !== req.access.userId),
      {
        type: 'TICKET_COMMENT',
        title: `Có bình luận mới ở phiếu hỗ trợ phòng ${ticket.room.code}`,
        link: `/tickets/${id}`,
      },
    )
  })
  return get(req.access, id)
}

// ───────────────────────────── Quản lý xử lý ─────────────────────────────

const TRANSITIONS = {
  start: { from: ['NEW'], to: 'IN_PROGRESS', title: 'đang được xử lý' },
  done: { from: ['NEW', 'IN_PROGRESS'], to: 'DONE', title: 'đã hoàn thành' },
  reject: { from: ['NEW', 'IN_PROGRESS'], to: 'REJECTED', title: 'bị từ chối' },
}

/** Đổi trạng thái: Mới → Đang xử lý → Hoàn thành, hoặc Từ chối (bắt buộc lý do). Hoàn thành / Từ chối là kết thúc. */
export async function changeStatus(req, id, { action, reason }) {
  const t = TRANSITIONS[action]
  if (action === 'reject' && !reason) throw badRequest('Nhập lý do từ chối')
  const ticket = await loadVisible(req.access, id)
  const now = new Date()
  await prisma.$transaction(async (tx) => {
    // Điều kiện trạng thái nằm trong chính câu UPDATE nên hai quản lý bấm cùng lúc không đè nhau
    const { count } = await tx.ticket.updateMany({
      where: { id, status: { in: t.from } },
      data: {
        status: t.to,
        ...(action === 'start' || !ticket.assignee ? { assigneeId: req.access.userId } : {}),
        ...(action === 'done' && { resolvedAt: now }),
        ...(action === 'reject' && { rejectReason: reason }),
      },
    })
    if (!count) throw conflict('Phiếu đã được xử lý hoặc đã kết thúc. Hãy tải lại trang.')
    await audit(req, 'TICKET_STATUS_CHANGED', {
      entity: 'Ticket',
      entityId: id,
      buildingId: ticket.buildingId,
      meta: { from: ticket.status, to: t.to, ...(reason && { reason }) },
      tx,
    })
    await notify(tx, [ticket.createdBy.id], {
      type: 'TICKET_UPDATED',
      title: `Yêu cầu hỗ trợ phòng ${ticket.room.code} ${t.title}`,
      body: reason ?? null,
      link: `/tickets/${id}`,
    })
  })
  return get(req.access, id)
}

/** Hẹn giờ vào phòng (hoặc xóa hẹn). Chỉ khi phiếu chưa kết thúc. */
export async function setAppointment(req, id, appointmentAt) {
  const ticket = await loadVisible(req.access, id)
  const { count } = await prisma.ticket.updateMany({
    where: { id, status: { in: ['NEW', 'IN_PROGRESS'] } },
    data: { appointmentAt },
  })
  if (!count) throw conflict('Phiếu đã kết thúc, không hẹn giờ được')
  await audit(req, 'TICKET_APPOINTMENT_SET', { entity: 'Ticket', entityId: id, buildingId: ticket.buildingId })
  if (appointmentAt) {
    await notify(prisma, [ticket.createdBy.id], {
      type: 'TICKET_UPDATED',
      title: `Quản lý hẹn giờ vào phòng ${ticket.room.code} xử lý yêu cầu hỗ trợ`,
      link: `/tickets/${id}`,
    })
  }
  return get(req.access, id)
}
