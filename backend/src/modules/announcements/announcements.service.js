// Bảng thông báo chung của tòa. docs/SPEC.md mục 7.
import { audit } from '../../lib/audit.js'
import { badRequest, notFound } from '../../lib/errors.js'
import { notify } from '../../lib/notify.js'
import { paginate } from '../../lib/pagination.js'
import { prisma } from '../../lib/prisma.js'
import { assertBuildingAccess } from '../../middleware/auth.js'
import * as media from '../media/media.service.js'

const SELECT = {
  id: true,
  buildingId: true,
  title: true,
  body: true,
  pinned: true,
  createdAt: true,
  updatedAt: true,
  author: { select: { id: true, fullName: true } },
  // Mỗi thông báo tối đa một ảnh
  media: { select: media.MEDIA_SELECT, take: 1, orderBy: { id: 'asc' } },
}

const shape = ({ media: files, ...item }) => ({ ...item, image: files[0] ? media.mediaView(files[0]) : null })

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
  const page = await paginate(
    prisma.announcement,
    { where: { buildingId: id }, select: SELECT, orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }] },
    pagination,
  )
  return { ...page, items: page.items.map(shape) }
}

export async function create(req, { buildingId, title, body, pinned, imageId }) {
  assertBuildingAccess(req.access, buildingId)
  return prisma.$transaction(async (tx) => {
    const item = await tx.announcement.create({
      data: { buildingId, authorId: req.access.userId, title, body, pinned },
      select: { id: true },
    })
    if (imageId) {
      await media.attach(tx, {
        ids: [imageId],
        userId: req.access.userId,
        buildingId,
        target: { announcementId: item.id },
      })
      await assertImage(tx, item.id)
    }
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
    return shape(await tx.announcement.findUniqueOrThrow({ where: { id: item.id }, select: SELECT }))
  })
}

/** Thông báo chỉ đính kèm ảnh (không video) để bảng thông báo nhẹ và an toàn. */
async function assertImage(tx, announcementId) {
  const bad = await tx.mediaFile.count({ where: { announcementId, kind: { not: 'IMAGE' } } })
  if (bad) throw badRequest('Thông báo chỉ đính kèm được ảnh')
}

async function loadForStaff(req, tx, id) {
  const item = await tx.announcement.findUnique({ where: { id }, select: { id: true, buildingId: true } })
  if (!item) throw notFound('Không tìm thấy thông báo')
  assertBuildingAccess(req.access, item.buildingId)
  return item
}

/** `imageId`: số = đổi sang ảnh này; null = bỏ ảnh; không truyền = giữ nguyên. */
export async function update(req, id, { imageId, ...data }) {
  const removedKeys = []
  const result = await prisma.$transaction(async (tx) => {
    const item = await loadForStaff(req, tx, id)
    if (imageId !== undefined) {
      const old = await tx.mediaFile.findMany({ where: { announcementId: id }, select: { id: true, storageKey: true } })
      if (imageId !== null && old.some((o) => o.id === imageId)) {
        // giữ nguyên ảnh hiện tại
      } else {
        if (imageId !== null) {
          await media.attach(tx, {
            ids: [imageId],
            userId: req.access.userId,
            buildingId: item.buildingId,
            target: { announcementId: id },
          })
          await assertImage(tx, id)
        }
        await tx.mediaFile.deleteMany({ where: { id: { in: old.map((o) => o.id) } } })
        removedKeys.push(...old.map((o) => o.storageKey))
      }
    }
    await tx.announcement.update({ where: { id }, data })
    await audit(req, 'ANNOUNCEMENT_UPDATED', {
      entity: 'Announcement',
      entityId: id,
      buildingId: item.buildingId,
      meta: { fields: [...Object.keys(data), ...(imageId !== undefined ? ['image'] : [])] },
      tx,
    })
    return shape(await tx.announcement.findUniqueOrThrow({ where: { id }, select: SELECT }))
  })
  await media.removeFiles(removedKeys)
  return result
}

export async function remove(req, id) {
  let keys = []
  await prisma.$transaction(async (tx) => {
    const item = await loadForStaff(req, tx, id)
    keys = (await tx.mediaFile.findMany({ where: { announcementId: id }, select: { storageKey: true } })).map(
      (m) => m.storageKey,
    )
    await tx.announcement.delete({ where: { id } })
    await audit(req, 'ANNOUNCEMENT_DELETED', { entity: 'Announcement', entityId: id, buildingId: item.buildingId, tx })
  })
  await media.removeFiles(keys)
}
