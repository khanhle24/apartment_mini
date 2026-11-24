// Chợ chung cư: bài đăng. docs/SPEC.md mục 5.
// Chợ chỉ hiển thị trong phạm vi tòa của người xem; người thuê chỉ thấy bài đang bán và còn hạn của tòa mình.
import { audit } from '../../lib/audit.js'
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js'
import { notify } from '../../lib/notify.js'
import { paginate } from '../../lib/pagination.js'
import { prisma } from '../../lib/prisma.js'
import { assertBuildingAccess } from '../../middleware/auth.js'
import * as media from '../media/media.service.js'
import { ACTIVE_RESERVATION, closeReservations, heldQuantity, holdingNow, lockListing } from './market.shared.js'

export const MAX_IMAGES = 6
/** Số bài đang bán cùng lúc của một người. */
export const MAX_ACTIVE_LISTINGS = 20
/** Thời hạn được chọn: người đang ở 3 / 7 / 14 / 30 ngày; người sắp chuyển đi 7 hoặc 14 ngày nhưng không quá ngày chuyển đi. */
export const RESIDENT_DAYS = [3, 7, 14, 30]
export const MOVING_OUT_DAYS = [7, 14]

const DAY_MS = 86_400_000
/** Hết ngày `plannedLeaveOn` (24:00 giờ Việt Nam = 17:00 UTC của chính ngày đó). */
const endOfLeaveDay = (plannedLeaveOn) => new Date(plannedLeaveOn.getTime() + 17 * 3_600_000)

const SELLER = { select: { id: true, fullName: true } }
const activeReservations = (now) => ({
  where: { ...holdingNow(now) },
  select: {
    id: true,
    buyerId: true,
    quantity: true,
    status: true,
    expiresAt: true,
    createdAt: true,
    buyer: SELLER,
  },
  orderBy: { id: 'asc' },
})

const listSelect = (now) => ({
  id: true,
  buildingId: true,
  sellerId: true,
  category: true,
  title: true,
  condition: true,
  price: true,
  quantity: true,
  isMoveOutSale: true,
  expiresAt: true,
  status: true,
  createdAt: true,
  seller: SELLER,
  media: { where: { kind: 'IMAGE' }, orderBy: { id: 'asc' }, select: media.MEDIA_SELECT },
  reservations: activeReservations(now),
})

const isStaff = (access) => access.role !== 'TENANT'

/** Trạng thái hiển thị: bài quá hạn nhưng tác vụ định kỳ chưa kịp đổi thì vẫn coi là Hết hạn. */
const effectiveStatus = (l, now) => (l.status === 'ACTIVE' && l.expiresAt <= now ? 'EXPIRED' : l.status)

/** Mã phòng đang ở của người thuê (để phân biệt trùng tên). */
async function roomsOf(userIds, buildingId) {
  if (!userIds.length) return new Map()
  const rows = await prisma.contractMember.findMany({
    where: { userId: { in: userIds }, status: { not: 'LEFT' }, contract: { buildingId } },
    select: { userId: true, contract: { select: { room: { select: { code: true } } } } },
  })
  return new Map(rows.map((r) => [r.userId, r.contract.room.code]))
}

function shape(l, { rooms, viewerId, now }) {
  const held = heldQuantity(l.reservations)
  const [cover] = l.media
  return {
    id: l.id,
    buildingId: l.buildingId,
    title: l.title,
    category: l.category,
    condition: l.condition,
    price: l.price,
    quantity: l.quantity,
    available: Math.max(0, l.quantity - held),
    isMoveOutSale: l.isMoveOutSale,
    expiresAt: l.expiresAt,
    status: effectiveStatus(l, now),
    createdAt: l.createdAt,
    seller: { id: l.seller.id, fullName: l.seller.fullName, roomCode: rooms.get(l.sellerId) ?? null },
    cover: cover ? media.mediaView(cover) : null,
    imageCount: l.media.length,
    mine: l.sellerId === viewerId,
  }
}

/** Tòa mà người dùng đang xem chợ: người thuê lấy từ lượt ở; quản lý / admin phải chỉ rõ và có quyền với tòa đó. */
function resolveBuilding(access, buildingId) {
  if (access.role === 'TENANT') {
    if (!access.residency) throw forbidden('Chức năng chỉ dành cho người đang thuê phòng')
    return access.residency.buildingId
  }
  if (!buildingId) throw badRequest('Cần chọn tòa nhà')
  assertBuildingAccess(access, buildingId)
  return buildingId
}

// ───────────────────────────── Xem ─────────────────────────────

export async function list(access, { buildingId, tab, category, q, free, status, ...pagination }) {
  const id = resolveBuilding(access, buildingId)
  const now = new Date()
  const needle = q?.trim()
  const staffStatus = isStaff(access) && status
  const where = {
    buildingId: id,
    // Bài quá hạn mà tác vụ định kỳ chưa kịp đổi vẫn hiển thị là Hết hạn nên cũng lọc như vậy
    ...(staffStatus === 'EXPIRED'
      ? { OR: [{ status: 'EXPIRED' }, { status: 'ACTIVE', expiresAt: { lte: now } }] }
      : staffStatus === 'ACTIVE' || !staffStatus
        ? { status: 'ACTIVE', expiresAt: { gt: now } }
        : { status: staffStatus }),
    ...(tab === 'moveout' && { isMoveOutSale: true }),
    ...(category && { category }),
    ...(free && { price: 0 }),
    ...(needle && { title: { contains: needle, mode: 'insensitive' } }),
  }
  const page = await paginate(
    prisma.listing,
    { where, select: listSelect(now), orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] },
    pagination,
  )
  const rooms = await roomsOf([...new Set(page.items.map((l) => l.sellerId))], id)
  return { ...page, items: page.items.map((l) => shape(l, { rooms, viewerId: access.userId, now })) }
}

/** Bài của chính mình, mọi trạng thái, kèm số lượt đặt giữ đang chờ. */
export async function mine(access, pagination) {
  const now = new Date()
  const page = await paginate(
    prisma.listing,
    {
      where: { sellerId: access.userId },
      select: listSelect(now),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    },
    pagination,
  )
  const buildingId = access.residency?.buildingId
  const rooms = await roomsOf([access.userId], buildingId)
  return {
    ...page,
    items: page.items.map((l) => ({
      ...shape(l, { rooms, viewerId: access.userId, now }),
      pendingCount: l.reservations.filter((r) => r.status === 'PENDING').length,
    })),
  }
}

async function loadVisible(access, id, db = prisma) {
  const now = new Date()
  const listing = await db.listing.findUnique({
    where: { id },
    select: {
      ...listSelect(now),
      description: true,
      removedReason: true,
      _count: { select: { reports: { where: { status: 'OPEN' } } } },
    },
  })
  if (!listing) throw notFound('Không tìm thấy bài đăng')
  const seller = listing.sellerId === access.userId
  if (isStaff(access)) assertBuildingAccess(access, listing.buildingId)
  else if (listing.buildingId !== access.residency?.buildingId) throw notFound('Không tìm thấy bài đăng')
  // Bài không còn bán chỉ người bán và quản lý xem được
  if (!seller && !isStaff(access) && effectiveStatus(listing, now) !== 'ACTIVE')
    throw notFound('Không tìm thấy bài đăng')
  return { listing, now, seller }
}

export async function get(access, id) {
  const { listing, now, seller } = await loadVisible(access, id)
  const staff = isStaff(access)
  const buyers = [...new Set(listing.reservations.map((r) => r.buyerId))]
  const rooms = await roomsOf([listing.sellerId, ...buyers], listing.buildingId)
  const reservation = (r) => ({
    id: r.id,
    quantity: r.quantity,
    status: r.status,
    expiresAt: r.expiresAt,
    createdAt: r.createdAt,
  })
  return {
    ...shape(listing, { rooms, viewerId: access.userId, now }),
    description: listing.description,
    images: listing.media.map(media.mediaView),
    // Lý do gỡ chỉ người bán và quản lý thấy
    removedReason: seller || staff ? listing.removedReason : null,
    openReports: staff ? listing._count.reports : undefined,
    myReservation: (() => {
      const r = listing.reservations.find((x) => x.buyerId === access.userId)
      return r ? reservation(r) : null
    })(),
    // Người bán và quản lý xem được ai đang đặt giữ
    reservations:
      seller || staff
        ? listing.reservations.map((r) => ({
            ...reservation(r),
            buyer: { id: r.buyer.id, fullName: r.buyer.fullName, roomCode: rooms.get(r.buyerId) ?? null },
          }))
        : [],
  }
}

// ───────────────────────────── Người bán ─────────────────────────────

/** Hạn bán theo số ngày; người sắp chuyển đi không được quá ngày chuyển đi. */
function expiryFor(residency, days) {
  const moving = residency.status === 'LEAVING'
  if (!(moving ? MOVING_OUT_DAYS : RESIDENT_DAYS).includes(days)) {
    throw badRequest(
      moving
        ? 'Người sắp chuyển đi chỉ chọn được thời hạn 7 hoặc 14 ngày'
        : 'Thời hạn chỉ có thể là 3, 7, 14 hoặc 30 ngày',
    )
  }
  const now = Date.now()
  let expiresAt = new Date(now + days * DAY_MS)
  if (moving) {
    const limit = endOfLeaveDay(residency.plannedLeaveOn)
    if (limit.getTime() <= now) throw badRequest('Đã đến ngày chuyển đi nên không đăng bán thêm được')
    if (expiresAt > limit) expiresAt = limit
  }
  return { expiresAt, moving }
}

export async function create(req, input) {
  const residency = req.access.residency
  if (!residency) throw forbidden('Chức năng chỉ dành cho người đang thuê phòng')
  const { expiresAt, moving } = expiryFor(residency, input.days)
  const { mediaIds, days: _days, ...fields } = input
  const id = await prisma.$transaction(async (tx) => {
    const active = await tx.listing.count({
      where: { sellerId: req.access.userId, status: 'ACTIVE', expiresAt: { gt: new Date() } },
    })
    if (active >= MAX_ACTIVE_LISTINGS) {
      throw badRequest(`Bạn đang bán ${MAX_ACTIVE_LISTINGS} món. Hãy gỡ bớt trước khi đăng thêm.`)
    }
    const listing = await tx.listing.create({
      data: {
        ...fields,
        buildingId: residency.buildingId,
        sellerId: req.access.userId,
        isMoveOutSale: moving,
        expiresAt,
      },
    })
    await media.attach(tx, {
      ids: mediaIds,
      userId: req.access.userId,
      buildingId: residency.buildingId,
      target: { listingId: listing.id },
      kind: 'IMAGE',
    })
    return listing.id
  })
  return get(req.access, id)
}

/** Mở bài của chính mình để thao tác (đã khóa dòng). Người khác hoặc không tồn tại → "không tìm thấy". */
async function ownListing(tx, access, id) {
  await lockListing(tx, id)
  const listing = await tx.listing.findUnique({
    where: { id },
    select: {
      id: true,
      sellerId: true,
      buildingId: true,
      title: true,
      status: true,
      quantity: true,
      expiresAt: true,
      isMoveOutSale: true,
      reservations: { where: holdingNow(new Date()), select: { quantity: true } },
    },
  })
  if (!listing || listing.sellerId !== access.userId) throw notFound('Không tìm thấy bài đăng')
  return listing
}

export async function update(req, id, patch) {
  await prisma.$transaction(async (tx) => {
    const listing = await ownListing(tx, req.access, id)
    if (listing.status !== 'ACTIVE' || listing.expiresAt <= new Date()) {
      throw conflict('Chỉ sửa được bài đang bán. Hãy gia hạn hoặc đăng lại.')
    }
    if (patch.quantity != null && patch.quantity < heldQuantity(listing.reservations)) {
      throw badRequest('Số lượng không được ít hơn số đang được đặt giữ')
    }
    await tx.listing.update({ where: { id }, data: patch })
  })
  return get(req.access, id)
}

export async function withdraw(req, id) {
  await prisma.$transaction(async (tx) => {
    const listing = await ownListing(tx, req.access, id)
    if (listing.status !== 'ACTIVE') throw conflict('Bài đăng không còn bán')
    await tx.listing.update({ where: { id }, data: { status: 'WITHDRAWN' } })
    await closeReservations(tx, [id], { reason: 'người bán đã gỡ bài' })
  })
  return get(req.access, id)
}

/** Gia hạn (chỉ người đang ở, không phải bài pass đồ khi sắp chuyển đi). Bài hết hạn được đăng bán lại. */
export async function renew(req, id, days) {
  const residency = req.access.residency
  if (!residency) throw forbidden('Chức năng chỉ dành cho người đang thuê phòng')
  if (residency.status === 'LEAVING') throw badRequest('Người sắp chuyển đi không gia hạn được bài đăng')
  if (!RESIDENT_DAYS.includes(days)) throw badRequest('Thời hạn chỉ có thể là 3, 7, 14 hoặc 30 ngày')
  await prisma.$transaction(async (tx) => {
    const listing = await ownListing(tx, req.access, id)
    if (listing.isMoveOutSale) throw badRequest('Bài pass đồ khi sắp chuyển đi không gia hạn được')
    if (!['ACTIVE', 'EXPIRED'].includes(listing.status)) throw conflict('Bài đăng này không gia hạn được')
    if (listing.quantity < 1) throw conflict('Bài đăng đã hết hàng')
    await tx.listing.update({
      where: { id },
      // Gia hạn là kéo dài thêm: tính từ hạn hiện tại nếu còn hạn, không làm ngắn bài còn nhiều ngày
      data: {
        status: 'ACTIVE',
        expiresAt: new Date(Math.max(listing.expiresAt.getTime(), Date.now()) + days * DAY_MS),
      },
    })
  })
  return get(req.access, id)
}

// ───────────────────────────── Quản lý / admin ─────────────────────────────

/**
 * Gỡ bài vi phạm (bắt buộc lý do): người bán nhận thông báo, các lượt đặt giữ bị hủy, báo cáo đang chờ coi như đã xử lý.
 * Dùng cả khi gỡ trực tiếp và khi xử lý báo cáo.
 */
export async function removeInTx(req, tx, id, reason) {
  await lockListing(tx, id)
  const listing = await tx.listing.findUnique({
    where: { id },
    select: { id: true, buildingId: true, sellerId: true, title: true, status: true },
  })
  if (!listing) throw notFound('Không tìm thấy bài đăng')
  assertBuildingAccess(req.access, listing.buildingId)
  if (listing.status === 'REMOVED') throw conflict('Bài đăng đã bị gỡ')
  await tx.listing.update({
    where: { id },
    data: { status: 'REMOVED', removedById: req.access.userId, removedReason: reason },
  })
  await closeReservations(tx, [id], { reason: 'bài đăng đã bị quản lý gỡ' })
  await tx.listingReport.updateMany({
    where: { listingId: id, status: 'OPEN' },
    data: { status: 'RESOLVED', handledById: req.access.userId, handledAt: new Date() },
  })
  await notify(tx, [listing.sellerId], {
    type: 'LISTING_REMOVED',
    title: `Bài "${listing.title}" đã bị gỡ: ${reason}`,
    link: `/market/${id}`,
  })
  // Không ghi lý do vào nhật ký nếu có thể chứa thông tin cá nhân của người khác: chỉ ghi mã bài và người bán
  await audit(req, 'LISTING_REMOVED', {
    entity: 'Listing',
    entityId: id,
    buildingId: listing.buildingId,
    meta: { sellerId: listing.sellerId },
    tx,
  })
  return listing
}

export async function remove(req, id, reason) {
  await prisma.$transaction((tx) => removeInTx(req, tx, id, reason))
  return get(req.access, id)
}

// ───────────────────────────── Khi người bán / người mua chuyển đi ─────────────────────────────

/** Bàn giao: hạ mọi bài đang bán của người chuyển đi và hủy các lượt đặt giữ trên đó. Trả về số bài đã hạ. */
export async function withdrawSellerListings(tx, { userId, buildingId }) {
  const open = await tx.listing.findMany({
    where: { sellerId: userId, buildingId, status: 'ACTIVE' },
    select: { id: true },
  })
  const ids = open.map((l) => l.id)
  if (!ids.length) return 0
  await tx.listing.updateMany({ where: { id: { in: ids } }, data: { status: 'WITHDRAWN' } })
  await closeReservations(tx, ids, { reason: 'người bán đã chuyển đi' })
  return ids.length
}

/** Bàn giao: người mua chuyển đi thì giải phóng số lượng họ đang giữ. */
export async function cancelBuyerReservations(tx, { userId }) {
  const open = await tx.reservation.findMany({
    where: { buyerId: userId, status: { in: ACTIVE_RESERVATION } },
    select: { id: true, listing: { select: { id: true, sellerId: true, title: true } } },
  })
  if (!open.length) return 0
  await tx.reservation.updateMany({ where: { id: { in: open.map((r) => r.id) } }, data: { status: 'CANCELLED' } })
  for (const r of open) {
    await notify(tx, [r.listing.sellerId], {
      type: 'RESERVATION_CANCELLED',
      title: `Người đặt giữ "${r.listing.title}" đã chuyển đi, lượt đặt giữ được hủy`,
      link: `/market/${r.listing.id}`,
    })
  }
  return open.length
}

/** Báo chuyển đi: bài đang bán chuyển thành Pass đồ và không được quá ngày chuyển đi (SPEC 5.2). */
export async function applyMoveOutLimit(tx, { userId, buildingId, plannedLeaveOn }) {
  const limit = endOfLeaveDay(plannedLeaveOn)
  await tx.listing.updateMany({
    where: { sellerId: userId, buildingId, status: 'ACTIVE' },
    data: { isMoveOutSale: true },
  })
  await tx.listing.updateMany({
    where: { sellerId: userId, buildingId, status: 'ACTIVE', expiresAt: { gt: limit } },
    data: { expiresAt: limit },
  })
}

/** Hủy báo chuyển đi: bài đang bán trở lại bài thường (gia hạn được). Hạn đã rút ngắn không tự kéo dài lại. */
export async function liftMoveOutLimit(tx, { userId, buildingId }) {
  await tx.listing.updateMany({
    where: { sellerId: userId, buildingId, status: 'ACTIVE', isMoveOutSale: true },
    data: { isMoveOutSale: false },
  })
}
