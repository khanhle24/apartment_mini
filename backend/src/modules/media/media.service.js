// Ảnh / video đính kèm. Tải lên trước (chưa gắn vào đâu), gắn vào phiếu / thông báo khi tạo.
// Quyền xem do nơi chứa tệp (phiếu / thông báo) kiểm tra; tệp chỉ được tải về qua đường dẫn có chữ ký ngắn hạn.
import { badRequest, notFound } from '../../lib/errors.js'
import { logger } from '../../lib/logger.js'
import { IMAGE_MAX_BYTES, sniffFile } from '../../lib/mediaSniff.js'
import { prisma } from '../../lib/prisma.js'
import { signMediaPath } from '../../lib/signedMedia.js'
import { absolutePath, commitTemp, removeKey, removeTemp, sweepTemp } from '../../lib/storage.js'
import { assertBuildingAccess } from '../../middleware/auth.js'

/** Số tệp đã tải lên nhưng chưa gắn vào đâu mà một người được giữ cùng lúc. */
const MAX_PENDING = 10
const ORPHAN_HOURS = 24
/** Số tệp một người được tải lên trong 24 giờ (chống làm đầy ổ đĩa). Người dùng thật gửi vài phiếu mỗi tháng. */
const MAX_UPLOADS_PER_DAY = 30

export const mediaView = (m) => ({ id: m.id, kind: m.kind, mime: m.mime, size: m.size, url: signMediaPath(m.id) })

export const MEDIA_SELECT = { id: true, kind: true, mime: true, size: true }

/**
 * Nhận một tệp đã được multer ghi vào thư mục tạm: nhận dạng theo nội dung, kiểm tra dung lượng, chuyển vào kho.
 * Người thuê (đang ở) tải vào tòa của mình; quản lý / admin phải chỉ rõ tòa mình có quyền.
 */
export async function upload(access, { tempPath, size, buildingId }) {
  try {
    let id
    if (access.role === 'TENANT') id = access.residency?.buildingId
    else {
      if (!buildingId) throw badRequest('Cần chọn tòa nhà')
      assertBuildingAccess(access, buildingId)
      id = buildingId
    }
    if (!id) throw badRequest('Chức năng chỉ dành cho người đang thuê phòng')

    const pending = await prisma.mediaFile.count({
      where: { uploadedById: access.userId, ticketId: null, announcementId: null, listingId: null },
    })
    if (pending >= MAX_PENDING) {
      throw badRequest('Bạn đang có quá nhiều tệp chưa dùng. Hãy gửi hoặc xóa bớt rồi tải tiếp.')
    }

    const today = await prisma.mediaFile.count({
      where: { uploadedById: access.userId, createdAt: { gt: new Date(Date.now() - 24 * 3_600_000) } },
    })
    if (today >= MAX_UPLOADS_PER_DAY)
      throw badRequest('Bạn đã tải lên quá nhiều tệp hôm nay. Vui lòng thử lại vào ngày mai.')

    const found = await sniffFile(tempPath)
    if (found?.heic) throw badRequest('Ảnh định dạng HEIC chưa được hỗ trợ. Hãy chụp lại hoặc chọn ảnh JPEG/PNG.')
    if (!found) throw badRequest('Chỉ nhận ảnh JPEG, PNG, WebP hoặc video MP4, MOV, WebM')
    if (found.kind === 'IMAGE' && size > IMAGE_MAX_BYTES) throw badRequest('Ảnh quá lớn (tối đa 10MB)')

    const storageKey = await commitTemp(tempPath, found.ext)
    try {
      return await prisma.mediaFile.create({
        data: { buildingId: id, uploadedById: access.userId, kind: found.kind, mime: found.mime, size, storageKey },
        select: MEDIA_SELECT,
      })
    } catch (error) {
      await removeKey(storageKey)
      throw error
    }
  } finally {
    await removeTemp(tempPath) // đã chuyển vào kho thì không còn gì để xóa
  }
}

/** Người dùng bỏ một tệp đã tải lên mà chưa gửi. Chỉ xóa được tệp của chính mình và chưa gắn vào đâu. */
export async function deletePending(access, id) {
  const file = await prisma.mediaFile.findFirst({
    where: { id, uploadedById: access.userId, ticketId: null, announcementId: null, listingId: null },
  })
  if (!file) throw notFound('Không tìm thấy tệp')
  await prisma.mediaFile.delete({ where: { id } })
  await removeKey(file.storageKey)
}

/**
 * Gắn các tệp đã tải lên vào phiếu / thông báo. Chỉ nhận tệp do chính người này tải, cùng tòa, chưa gắn vào đâu.
 * Gọi trong transaction tạo phiếu / thông báo.
 */
export async function attach(tx, { ids, userId, buildingId, target, kind }) {
  const unique = [...new Set(ids)]
  if (!unique.length) return
  const { count } = await tx.mediaFile.updateMany({
    where: {
      id: { in: unique },
      uploadedById: userId,
      buildingId,
      ticketId: null,
      announcementId: null,
      listingId: null,
      ...(kind && { kind }),
    },
    data: target,
  })
  if (count !== unique.length) throw badRequest('Có tệp đính kèm không hợp lệ hoặc đã được dùng. Hãy tải lại tệp.')
}

/** Xóa tệp trên đĩa sau khi bản ghi đã xóa (làm sau khi transaction đã commit). Lỗi chỉ ghi log. */
export async function removeFiles(keys) {
  for (const key of keys) {
    try {
      await removeKey(key)
    } catch (error) {
      logger.warn({ err: error }, 'Không xóa được tệp')
    }
  }
}

/** Tệp tải lên nhưng không được gắn vào đâu quá 24 giờ thì xóa. Chạy hằng ngày. */
export async function cleanupOrphans(now = new Date()) {
  const cutoff = new Date(now.getTime() - ORPHAN_HOURS * 3_600_000)
  await sweepTemp(60 * 60 * 1000, now.getTime())
  const stale = await prisma.mediaFile.findMany({
    where: { ticketId: null, announcementId: null, listingId: null, createdAt: { lt: cutoff } },
    select: { id: true, storageKey: true },
  })
  if (!stale.length) return 0
  await prisma.mediaFile.deleteMany({ where: { id: { in: stale.map((s) => s.id) } } })
  await removeFiles(stale.map((s) => s.storageKey))
  return stale.length
}

/** Dữ liệu cho đường dẫn tải: loại tệp và đường dẫn trên đĩa. */
export async function findForDelivery(id) {
  const file = await prisma.mediaFile.findUnique({ where: { id }, select: { mime: true, storageKey: true } })
  if (!file) return null
  return { mime: file.mime, path: absolutePath(file.storageKey) }
}
