// Báo cáo bài đăng vi phạm: người thuê báo, quản lý xử lý (gỡ bài hoặc bỏ qua). docs/SPEC.md mục 5.5.
import { audit } from '../../lib/audit.js'
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js'
import { notify } from '../../lib/notify.js'
import { paginate } from '../../lib/pagination.js'
import { prisma } from '../../lib/prisma.js'
import { assertBuildingAccess } from '../../middleware/auth.js'
import { removeInTx } from './market.service.js'

/** Số báo cáo một người gửi được trong 24 giờ (chống báo cáo hàng loạt làm ngập hàng chờ). */
const MAX_REPORTS_PER_DAY = 10

export async function report(req, listingId, reason) {
  const residency = req.access.residency
  if (!residency) throw forbidden('Chức năng chỉ dành cho người đang thuê phòng')
  const listing = await prisma.listing.findUnique({
    where: { id: listingId },
    select: { id: true, buildingId: true, sellerId: true, title: true, status: true },
  })
  if (!listing || listing.buildingId !== residency.buildingId || listing.status !== 'ACTIVE') {
    throw notFound('Không tìm thấy bài đăng')
  }
  if (listing.sellerId === req.access.userId) throw badRequest('Không thể báo cáo bài của chính mình')

  const today = await prisma.listingReport.count({
    where: { reporterId: req.access.userId, createdAt: { gt: new Date(Date.now() - 24 * 3_600_000) } },
  })
  if (today >= MAX_REPORTS_PER_DAY)
    throw badRequest('Bạn đã báo cáo quá nhiều bài hôm nay. Vui lòng thử lại vào ngày mai.')

  await prisma.$transaction(async (tx) => {
    // Mỗi người chỉ có một báo cáo cho một bài (ràng buộc duy nhất); báo lại bài đã được xử lý thì mở lại
    const key = { listingId_reporterId: { listingId, reporterId: req.access.userId } }
    const existing = await tx.listingReport.findUnique({ where: key, select: { status: true } })
    if (existing?.status === 'OPEN') throw conflict('Bạn đã báo cáo bài này, quản lý sẽ xem xét')
    if (existing) {
      await tx.listingReport.update({
        where: key,
        data: { reason, status: 'OPEN', handledById: null, handledAt: null, createdAt: new Date() },
      })
    } else {
      await tx.listingReport.create({ data: { listingId, reporterId: req.access.userId, reason } })
    }
    const managers = await tx.buildingManager.findMany({
      where: { buildingId: listing.buildingId },
      select: { userId: true },
    })
    await notify(
      tx,
      managers.map((m) => m.userId),
      {
        type: 'LISTING_REPORTED',
        title: `Có báo cáo bài đăng "${listing.title}"`,
        link: '/market?tab=reports',
      },
    )
  })
  return { ok: true }
}

export async function list(access, { buildingId, status = 'OPEN', ...pagination }) {
  if (!buildingId) throw badRequest('Cần chọn tòa nhà')
  assertBuildingAccess(access, buildingId)
  return paginate(
    prisma.listingReport,
    {
      where: { status, listing: { buildingId } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        reason: true,
        status: true,
        createdAt: true,
        handledAt: true,
        reporter: { select: { id: true, fullName: true } },
        listing: { select: { id: true, title: true, status: true, seller: { select: { id: true, fullName: true } } } },
      },
    },
    pagination,
  )
}

/** Xử lý một báo cáo: gỡ bài (bắt buộc lý do) hoặc bỏ qua. */
export async function resolve(req, id, { action, reason }) {
  await prisma.$transaction(async (tx) => {
    const found = await tx.listingReport.findUnique({
      where: { id },
      select: { id: true, listingId: true, status: true, listing: { select: { buildingId: true } } },
    })
    if (!found) throw notFound('Không tìm thấy báo cáo')
    assertBuildingAccess(req.access, found.listing.buildingId)
    if (found.status !== 'OPEN') throw conflict('Báo cáo này đã được xử lý')

    if (action === 'remove') {
      if (!reason) throw badRequest('Cần ghi lý do gỡ bài')
      await removeInTx(req, tx, found.listingId, reason) // cũng đóng mọi báo cáo đang chờ của bài này
    } else {
      const { count } = await tx.listingReport.updateMany({
        where: { id, status: 'OPEN' },
        data: { status: 'DISMISSED', handledById: req.access.userId, handledAt: new Date() },
      })
      if (!count) throw conflict('Báo cáo này đã được xử lý')
      await audit(req, 'LISTING_REPORT_DISMISSED', {
        entity: 'ListingReport',
        entityId: id,
        buildingId: found.listing.buildingId,
        tx,
      })
    }
  })
  return { ok: true }
}
