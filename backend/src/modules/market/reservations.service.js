// Đặt giữ trong chợ. docs/SPEC.md mục 5.4. Hệ thống không giữ tiền: giao nhận và trả tiền trực tiếp giữa hai bên.
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js'
import { notify } from '../../lib/notify.js'
import { paginate } from '../../lib/pagination.js'
import { prisma } from '../../lib/prisma.js'
import * as media from '../media/media.service.js'
import { get } from './market.service.js'
import {
  ACTIVE_RESERVATION,
  RESERVATION_HOURS,
  closeReservations,
  heldQuantity,
  holdingNow,
  lockListing,
} from './market.shared.js'

/**
 * Mở một lượt đặt giữ để xử lý và khóa bài đăng chứa nó. Chỉ người bán của bài mới xử lý được;
 * người khác hoặc không tồn tại đều báo "không tìm thấy".
 */
async function loadAsSeller(tx, access, id) {
  const first = await tx.reservation.findUnique({ where: { id }, select: { listingId: true } })
  if (!first) throw notFound('Không tìm thấy lượt đặt giữ')
  await lockListing(tx, first.listingId)
  const reservation = await tx.reservation.findUnique({
    where: { id },
    include: { listing: { select: { id: true, sellerId: true, title: true, quantity: true, status: true } } },
  })
  if (!reservation || reservation.listing.sellerId !== access.userId) throw notFound('Không tìm thấy lượt đặt giữ')
  return reservation
}

const linkOf = (reservation) => `/market/${reservation.listing.id}`

/** Người mua bấm Đặt giữ: giữ số lượng cho tới khi người bán xác nhận / từ chối (tối đa 48 giờ). */
export async function reserve(req, listingId, quantity) {
  const residency = req.access.residency
  if (!residency) throw forbidden('Chức năng chỉ dành cho người đang thuê phòng')
  await prisma.$transaction(async (tx) => {
    await lockListing(tx, listingId)
    const now = new Date()
    const listing = await tx.listing.findUnique({
      where: { id: listingId },
      select: {
        id: true,
        buildingId: true,
        sellerId: true,
        title: true,
        status: true,
        quantity: true,
        expiresAt: true,
        reservations: { where: holdingNow(now), select: { quantity: true } },
      },
    })
    if (!listing || listing.buildingId !== residency.buildingId) throw notFound('Không tìm thấy bài đăng')
    if (listing.status !== 'ACTIVE' || listing.expiresAt <= now) throw conflict('Bài đăng này không còn bán')
    if (listing.sellerId === req.access.userId) throw badRequest('Không thể đặt giữ món của chính mình')

    // Lượt chờ xác nhận đã quá hạn của chính người này (tác vụ định kỳ chưa kịp hủy) không chặn đặt lại
    await tx.reservation.updateMany({
      where: { listingId, buyerId: req.access.userId, status: 'PENDING', expiresAt: { lte: now } },
      data: { status: 'EXPIRED' },
    })
    const mineActive = await tx.reservation.findFirst({
      where: { listingId, buyerId: req.access.userId, status: { in: ACTIVE_RESERVATION } },
      select: { id: true },
    })
    if (mineActive) throw conflict('Bạn đã đặt giữ món này. Hãy hủy lượt cũ nếu muốn đặt lại.')

    const available = listing.quantity - heldQuantity(listing.reservations)
    if (available <= 0) throw conflict('Món này đã được đặt giữ hết')
    if (quantity > available) throw conflict(`Chỉ còn ${available} có thể đặt giữ`)

    await tx.reservation.create({
      data: {
        listingId,
        buyerId: req.access.userId,
        quantity,
        expiresAt: new Date(now.getTime() + RESERVATION_HOURS * 3_600_000),
      },
    })
    await notify(tx, [listing.sellerId], {
      type: 'RESERVATION_REQUESTED',
      title: `Có người đặt giữ "${listing.title}"`,
      link: `/market/${listingId}`,
    })
  })
  return get(req.access, listingId)
}

/** Người bán xác nhận hoặc từ chối một lượt chờ xác nhận. */
async function answer(req, id, { to, title }) {
  const listingId = await prisma.$transaction(async (tx) => {
    const reservation = await loadAsSeller(tx, req.access, id)
    const { count } = await tx.reservation.updateMany({
      where: { id, status: 'PENDING', expiresAt: { gt: new Date() } },
      data: { status: to },
    })
    if (!count) throw conflict('Lượt đặt giữ đã được xử lý hoặc đã quá hạn')
    await notify(tx, [reservation.buyerId], {
      type: `RESERVATION_${to}`,
      title: title(reservation.listing.title),
      link: linkOf(reservation),
    })
    return reservation.listing.id
  })
  return get(req.access, listingId)
}

export const confirm = (req, id) =>
  answer(req, id, { to: 'CONFIRMED', title: (t) => `Người bán đã xác nhận đặt giữ "${t}"` })

export const reject = (req, id) =>
  answer(req, id, { to: 'REJECTED', title: (t) => `Người bán đã từ chối đặt giữ "${t}"` })

/** Hủy lượt đặt giữ: người mua hủy được khi chờ hoặc đã xác nhận; người bán chỉ hủy được lượt đã xác nhận (còn chờ thì từ chối). */
export async function cancel(req, id) {
  const userId = req.access.userId
  const listingId = await prisma.$transaction(async (tx) => {
    const first = await tx.reservation.findUnique({ where: { id }, select: { listingId: true } })
    if (!first) throw notFound('Không tìm thấy lượt đặt giữ')
    await lockListing(tx, first.listingId)
    const reservation = await tx.reservation.findUnique({
      where: { id },
      include: { listing: { select: { id: true, sellerId: true, title: true } } },
    })
    const asBuyer = reservation?.buyerId === userId
    const asSeller = reservation?.listing.sellerId === userId
    if (!reservation || (!asBuyer && !asSeller)) throw notFound('Không tìm thấy lượt đặt giữ')
    const { count } = await tx.reservation.updateMany({
      where: { id, status: { in: asBuyer ? ACTIVE_RESERVATION : ['CONFIRMED'] } },
      data: { status: 'CANCELLED' },
    })
    if (!count) throw conflict('Lượt đặt giữ này không hủy được')
    await notify(tx, [asBuyer ? reservation.listing.sellerId : reservation.buyerId], {
      type: 'RESERVATION_CANCELLED',
      title: `${asBuyer ? 'Người mua' : 'Người bán'} đã hủy đặt giữ "${reservation.listing.title}"`,
      link: linkOf(reservation),
    })
    return reservation.listing.id
  })
  return get(req.access, listingId)
}

/** Người bán bấm Đã giao: trừ số lượng; về 0 thì bài chuyển sang Hết hàng. */
export async function complete(req, id) {
  const listingId = await prisma.$transaction(async (tx) => {
    const reservation = await loadAsSeller(tx, req.access, id)
    const { listing } = reservation
    const { count } = await tx.reservation.updateMany({
      where: { id, status: 'CONFIRMED' },
      data: { status: 'COMPLETED' },
    })
    if (!count) throw conflict('Chỉ đánh dấu đã giao được với lượt đã xác nhận')
    const left = listing.quantity - reservation.quantity
    if (left < 0) throw conflict('Số lượng còn lại không đủ')
    await tx.listing.update({
      where: { id: listing.id },
      data: { quantity: left, ...(left === 0 && listing.status === 'ACTIVE' && { status: 'SOLD_OUT' }) },
    })
    if (left === 0) await closeReservations(tx, [listing.id], { status: 'EXPIRED', reason: 'món đã hết hàng' })
    return listing.id
  })
  return get(req.access, listingId)
}

/** Các lượt đặt giữ của chính mình (mới nhất trước), kèm tóm tắt bài đăng. */
export async function mine(access, pagination) {
  const page = await paginate(
    prisma.reservation,
    {
      where: { buyerId: access.userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        quantity: true,
        status: true,
        expiresAt: true,
        createdAt: true,
        listing: {
          select: {
            id: true,
            title: true,
            price: true,
            status: true,
            seller: { select: { id: true, fullName: true } },
            media: { where: { kind: 'IMAGE' }, orderBy: { id: 'asc' }, take: 1, select: media.MEDIA_SELECT },
          },
        },
      },
    },
    pagination,
  )
  return {
    ...page,
    items: page.items.map(({ listing: { media: files, ...listing }, ...r }) => ({
      ...r,
      listing: { ...listing, cover: files[0] ? media.mediaView(files[0]) : null },
    })),
  }
}
