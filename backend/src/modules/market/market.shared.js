// Phần dùng chung của chợ chung cư: khóa dòng bài đăng, số lượng đang được giữ, hủy hàng loạt lượt đặt giữ.
import { notify } from '../../lib/notify.js'

/** Lượt đặt giữ còn hiệu lực (đang giữ hàng). */
export const ACTIVE_RESERVATION = ['PENDING', 'CONFIRMED']

/** Đặt giữ chờ xác nhận quá 48 giờ thì tự hủy (SPEC 5.4). */
export const RESERVATION_HOURS = 48

/** Khóa dòng bài đăng trong transaction để hai lượt đặt giữ / xác nhận đồng thời không giữ vượt số lượng. */
export const lockListing = (tx, id) => tx.$queryRaw`SELECT id FROM "Listing" WHERE id = ${id} FOR UPDATE`

/** Điều kiện Prisma: lượt đặt giữ đang giữ hàng ở thời điểm `now` (đã xác nhận, hoặc chờ xác nhận chưa quá hạn). */
export const holdingNow = (now) => ({
  OR: [{ status: 'CONFIRMED' }, { status: 'PENDING', expiresAt: { gt: now } }],
})

/** Số lượng đang được giữ, từ danh sách lượt đặt giữ đã lọc bằng holdingNow. */
export const heldQuantity = (reservations) => reservations.reduce((sum, r) => sum + r.quantity, 0)

/**
 * Hủy mọi lượt đặt giữ còn hiệu lực của các bài đăng (bài bị gỡ / hết hạn / người bán chuyển đi) và báo người mua.
 * `status` là trạng thái mới của lượt đặt giữ.
 */
export async function closeReservations(tx, listingIds, { status = 'CANCELLED', reason }) {
  if (!listingIds.length) return 0
  const open = await tx.reservation.findMany({
    where: { listingId: { in: listingIds }, status: { in: ACTIVE_RESERVATION } },
    select: { id: true, buyerId: true, listing: { select: { id: true, title: true } } },
  })
  if (!open.length) return 0
  await tx.reservation.updateMany({
    where: { id: { in: open.map((r) => r.id) }, status: { in: ACTIVE_RESERVATION } },
    data: { status },
  })
  for (const r of open) {
    await notify(tx, [r.buyerId], {
      type: 'RESERVATION_CANCELLED',
      title: `Đặt giữ "${r.listing.title}" đã bị hủy: ${reason}`,
      link: `/market/${r.listing.id}`,
    })
  }
  return open.length
}
