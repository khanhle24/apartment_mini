// Bảng thông báo chung của tòa. docs/SPEC.md mục 7.
import { audit } from '../../lib/audit.js'
import { badRequest, notFound } from '../../lib/errors.js'
import { notify } from '../../lib/notify.js'
import { paginate } from '../../lib/pagination.js'
import { prisma } from '../../lib/prisma.js'
import { assertBuildingAccess } from '../../middleware/auth.js'

const SELECT = {
  id: true,
  buildingId: true,
  title: true,
  body: true,
  pinned: true,
  createdAt: true,
  updatedAt: true,
  author: { select: { id: true, fullName: true } },
}

/**
 * Người thuê đang ở xem bảng của tòa mình (tòa lấy từ lượt ở, không nhận từ client).
 * Quản lý / admin chọn tòa mình có quyền. Bài ghim lên đầu, rồi mới nhất trước.
 */
export async function list(access, { buildingId, ...pagination }) {
  let id
  if (access.role === 'TENANT') id = access.residency?.buildingId
  else {
    if (!buildingId) throw badRequest('Cần chọn tòa nhà')
    assertBuildingAccess(access, buildingId)
    id = buildingId
  }
  if (!id) return { items: [], page: 1, pageSize: pagination.pageSize, total: 0, totalPages: 1 }
  return paginate(
    prisma.announcement,
    { where: { buildingId: id }, select: SELECT, orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }] },
    pagination,
  )
}

export async function create(req, { buildingId, title, body, pinned }) {
  assertBuildingAccess(req.access, buildingId)
  return prisma.$transaction(async (tx) => {
    const item = await tx.announcement.create({
      data: { buildingId, authorId: req.access.userId, title, body, pinned },
      select: SELECT,
    })
    // Báo cho mọi người đang ở trong tòa (chỉ tiêu đề, không kèm nội dung)
    const residents = await tx.contractMember.findMany({
      where: { status: { not: 'LEFT' }, contract: { buildingId } },
      select: { userId: true },
    })
    await notify(
      tx,
      residents.map((r) => r.userId),
      {
        type: 'ANNOUNCEMENT',
        title: `Thông báo mới: ${title}`.slice(0, 200),
        link: '/announcements',
      },
    )
    await audit(req, 'ANNOUNCEMENT_CREATED', {
      entity: 'Announcement',
      entityId: item.id,
      buildingId,
      meta: { pinned, recipients: residents.length },
      tx,
    })
    return item
  })
}

async function loadForStaff(req, tx, id) {
  const item = await tx.announcement.findUnique({ where: { id }, select: { id: true, buildingId: true } })
  if (!item) throw notFound('Không tìm thấy thông báo')
  assertBuildingAccess(req.access, item.buildingId)
  return item
}

export async function update(req, id, data) {
  return prisma.$transaction(async (tx) => {
    const item = await loadForStaff(req, tx, id)
    const updated = await tx.announcement.update({ where: { id }, data, select: SELECT })
    await audit(req, 'ANNOUNCEMENT_UPDATED', {
      entity: 'Announcement',
      entityId: id,
      buildingId: item.buildingId,
      meta: { fields: Object.keys(data) },
      tx,
    })
    return updated
  })
}

export async function remove(req, id) {
  return prisma.$transaction(async (tx) => {
    const item = await loadForStaff(req, tx, id)
    await tx.announcement.delete({ where: { id } })
    await audit(req, 'ANNOUNCEMENT_DELETED', { entity: 'Announcement', entityId: id, buildingId: item.buildingId, tx })
  })
}
