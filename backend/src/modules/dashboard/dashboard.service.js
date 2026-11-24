// Bảng điều khiển cho quản lý / admin: doanh thu, công nợ, phòng, việc cần xử lý. Chỉ đọc, theo từng tòa.
import { prisma } from '../../lib/prisma.js'
import { addMonths, vnToday } from '../../lib/time.js'
import { assertBuildingAccess } from '../../middleware/auth.js'

const COUNTED = ['UNPAID', 'PARTIAL', 'PAID', 'OVERDUE'] // hóa đơn đã phát hành, chưa hủy
const TREND_MONTHS = 6
const TOP_DEBTORS = 10
const DAY = 86_400_000

const remainingOf = (i) => i.total - i.paidAmount

/**
 * Số liệu một tòa trong kỳ `period` (Date ngày 1, 00:00 UTC).
 *  - invoiced: tổng tiền hóa đơn đã phát hành của kỳ; collected: số đã thu trong số đó; outstanding: còn nợ.
 *  - trend: 6 kỳ gần nhất tính tới `period`, kỳ nào chưa có hóa đơn vẫn có dòng (0).
 *  - debtors: các hóa đơn quá hạn còn nợ nhiều nhất (mọi kỳ).
 */
export async function getDashboard(access, { buildingId, period }) {
  assertBuildingAccess(access, buildingId)
  const today = vnToday()
  const firstTrend = addMonths(period, -(TREND_MONTHS - 1))

  const [rooms, drafts, monthByStatus, trendRows, overdue, queue] = await Promise.all([
    prisma.room.groupBy({ by: ['status'], where: { buildingId }, _count: { _all: true } }),
    prisma.invoice.count({ where: { buildingId, period, status: 'DRAFT' } }),
    prisma.invoice.groupBy({
      by: ['status'],
      where: { buildingId, period, status: { in: COUNTED } },
      _count: { _all: true },
      _sum: { total: true, paidAmount: true },
    }),
    prisma.invoice.groupBy({
      by: ['period'],
      where: { buildingId, period: { gte: firstTrend, lte: period }, status: { in: COUNTED } },
      _sum: { total: true, paidAmount: true },
    }),
    prisma.invoice.findMany({
      where: { buildingId, status: 'OVERDUE' },
      select: {
        id: true,
        code: true,
        period: true,
        total: true,
        paidAmount: true,
        dueDate: true,
        room: { select: { code: true } },
        recipient: { select: { fullName: true } },
      },
    }),
    Promise.all([
      prisma.payment.count({ where: { invoice: { buildingId }, status: 'PENDING' } }),
      prisma.vehicle.count({ where: { buildingId, status: 'PENDING' } }),
      prisma.ticket.count({ where: { buildingId, status: { in: ['NEW', 'IN_PROGRESS'] } } }),
      prisma.bankTransaction.count({ where: { buildingId, status: 'UNMATCHED' } }),
      prisma.contractMember.count({ where: { status: 'LEAVING', contract: { buildingId } } }),
    ]),
  ])

  const roomCount = Object.fromEntries(rooms.map((r) => [r.status, r._count._all]))
  const totalRooms = rooms.reduce((sum, r) => sum + r._count._all, 0)

  const byStatus = Object.fromEntries(
    monthByStatus.map((r) => [
      r.status,
      { count: r._count._all, total: r._sum.total ?? 0, paid: r._sum.paidAmount ?? 0 },
    ]),
  )
  const invoiced = monthByStatus.reduce((s, r) => s + (r._sum.total ?? 0), 0)
  const collected = monthByStatus.reduce((s, r) => s + (r._sum.paidAmount ?? 0), 0)

  const trendMap = new Map(trendRows.map((r) => [r.period.getTime(), r._sum]))
  const trend = Array.from({ length: TREND_MONTHS }, (_, i) => {
    const p = addMonths(firstTrend, i)
    const sum = trendMap.get(p.getTime())
    return {
      period: p.toISOString().slice(0, 7),
      invoiced: sum?.total ?? 0,
      collected: sum?.paidAmount ?? 0,
    }
  })

  const debtors = overdue
    .map((i) => ({
      invoiceId: i.id,
      code: i.code,
      roomCode: i.room.code,
      recipientName: i.recipient.fullName,
      period: i.period.toISOString().slice(0, 7),
      remaining: remainingOf(i),
      daysOverdue: Math.max(1, Math.round((today.getTime() - i.dueDate.getTime()) / DAY)),
    }))
    .sort((a, b) => b.remaining - a.remaining)

  const [pendingPayments, pendingVehicles, openTickets, unmatchedBank, leavingResidents] = queue
  return {
    period: period.toISOString().slice(0, 7),
    rooms: {
      total: totalRooms,
      occupied: roomCount.OCCUPIED ?? 0,
      vacant: roomCount.VACANT ?? 0,
      maintenance: roomCount.MAINTENANCE ?? 0,
    },
    month: {
      draftCount: drafts,
      invoiceCount: monthByStatus.reduce((s, r) => s + r._count._all, 0),
      invoiced,
      collected,
      outstanding: invoiced - collected,
      paidCount: byStatus.PAID?.count ?? 0,
      partialCount: byStatus.PARTIAL?.count ?? 0,
      unpaidCount: byStatus.UNPAID?.count ?? 0,
      overdueCount: byStatus.OVERDUE?.count ?? 0,
    },
    trend,
    overdue: {
      count: overdue.length,
      amount: debtors.reduce((s, d) => s + d.remaining, 0),
      top: debtors.slice(0, TOP_DEBTORS),
    },
    todo: { pendingPayments, pendingVehicles, openTickets, unmatchedBank, leavingResidents },
  }
}
