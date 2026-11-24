// Tác vụ định kỳ của chợ (chạy mỗi 10 phút): bài hết hạn, đặt giữ quá 48 giờ, dọn ảnh bài đã kết thúc từ lâu.
// Lọc theo thời gian ở mọi truy vấn xem nên bài hết hạn đã ẩn ngay; tác vụ này chỉ đổi trạng thái và báo người dùng.
import { logger } from '../../lib/logger.js'
import { notify } from '../../lib/notify.js'
import { prisma } from '../../lib/prisma.js'
import { removeFiles } from '../media/media.service.js'
import { closeReservations, lockListing } from './market.shared.js'

/** Ảnh của bài đã kết thúc (hết hàng / hết hạn / gỡ) quá ngần này ngày thì xóa để không đầy ổ đĩa. */
const KEEP_MEDIA_DAYS = 60

/** Bài đang bán đã quá hạn → Hết hạn; hủy các lượt đặt giữ trên đó và báo người bán. */
export async function expireListings(now = new Date()) {
  const due = await prisma.listing.findMany({
    where: { status: 'ACTIVE', expiresAt: { lte: now } },
    select: { id: true },
    take: 500,
  })
  let expired = 0
  for (const { id } of due) {
    await prisma.$transaction(async (tx) => {
      await lockListing(tx, id)
      // Kiểm tra lại sau khi khóa: người bán có thể vừa gia hạn
      const listing = await tx.listing.findFirst({
        where: { id, status: 'ACTIVE', expiresAt: { lte: now } },
        select: { id: true, sellerId: true, title: true, isMoveOutSale: true },
      })
      if (!listing) return
      await tx.listing.update({ where: { id }, data: { status: 'EXPIRED' } })
      await closeReservations(tx, [id], { reason: 'bài đăng đã hết hạn' })
      await notify(tx, [listing.sellerId], {
        type: 'LISTING_EXPIRED',
        title: listing.isMoveOutSale
          ? `Bài "${listing.title}" đã hết hạn`
          : `Bài "${listing.title}" đã hết hạn. Bạn có thể gia hạn để bán tiếp`,
        link: `/market/${id}`,
      })
      expired++
    })
  }
  return expired
}

/** Đặt giữ chờ xác nhận quá 48 giờ → tự hủy, báo người mua. */
export async function expireReservations(now = new Date()) {
  const rows = await prisma.$queryRaw`
    UPDATE "Reservation" SET "status" = 'EXPIRED', "updatedAt" = ${now}
    WHERE "status" = 'PENDING' AND "expiresAt" <= ${now}
    RETURNING "id", "listingId", "buyerId"`
  if (!rows.length) return 0
  const listings = await prisma.listing.findMany({
    where: { id: { in: [...new Set(rows.map((r) => r.listingId))] } },
    select: { id: true, title: true },
  })
  const title = new Map(listings.map((l) => [l.id, l.title]))
  for (const r of rows) {
    await notify(prisma, [r.buyerId], {
      type: 'RESERVATION_EXPIRED',
      title: `Đặt giữ "${title.get(r.listingId)}" đã tự hủy vì người bán chưa xác nhận trong 48 giờ`,
      link: `/market/${r.listingId}`,
    })
  }
  return rows.length
}

/** Xóa ảnh của bài đã kết thúc quá lâu. */
export async function cleanupOldListingMedia(now = new Date()) {
  const cutoff = new Date(now.getTime() - KEEP_MEDIA_DAYS * 86_400_000)
  const files = await prisma.mediaFile.findMany({
    where: { listing: { status: { not: 'ACTIVE' }, updatedAt: { lt: cutoff } } },
    select: { id: true, storageKey: true },
    take: 500,
  })
  if (!files.length) return 0
  await prisma.mediaFile.deleteMany({ where: { id: { in: files.map((f) => f.id) } } })
  await removeFiles(files.map((f) => f.storageKey))
  return files.length
}

export async function runMarketMaintenance(now = new Date()) {
  const result = { expiredListings: 0, expiredReservations: 0, removedMedia: 0 }
  for (const [key, job] of [
    ['expiredListings', expireListings],
    ['expiredReservations', expireReservations],
    ['removedMedia', cleanupOldListingMedia],
  ]) {
    try {
      result[key] = await job(now)
    } catch (error) {
      logger.error({ err: error, job: key }, 'Tác vụ định kỳ của chợ thất bại')
    }
  }
  return result
}
