// Xe: người thuê tự khai (chờ duyệt) hoặc quản lý nhập thẳng (đã duyệt). docs/SPEC.md mục 4.
import { audit } from '../../lib/audit.js'
import { badRequest, conflict, notFound } from '../../lib/errors.js'
import { isValidPlate, normalizePlate } from '../../lib/phone.js'
import { paginate } from '../../lib/pagination.js'
import { prisma } from '../../lib/prisma.js'
import { assertBuildingAccess } from '../../middleware/auth.js'
import { notify } from '../../lib/notify.js'
import { dropFutureRegistrations } from '../pickups/pickups.service.js'

export const VEHICLE_SELECT = {
  id: true,
  plate: true,
  description: true,
  status: true,
  createdAt: true,
  approvedAt: true,
  deactivatedAt: true,
  owner: { select: { id: true, fullName: true } },
  member: { select: { id: true, contract: { select: { room: { select: { code: true } } } } } },
}

const shape = ({ member, ...v }) => ({ ...v, roomCode: member.contract.room.code })

function cleanPlate(input) {
  const plate = normalizePlate(input)
  if (!isValidPlate(plate)) throw badRequest('Biển số không hợp lệ. Ví dụ đúng: 29B1-123.45 hoặc 30A-123.45')
  return plate
}

async function assertPlateFree(db, plate) {
  const taken = await db.vehicle.findFirst({ where: { plate, status: { in: ['PENDING', 'APPROVED'] } } })
  if (taken) throw conflict(`Biển số ${plate} đã được đăng ký trong hệ thống`)
}

// ───────────── Người thuê ─────────────

export async function listMyVehicles(access) {
  const vehicles = await prisma.vehicle.findMany({
    where: { ownerId: access.userId, status: { not: 'INACTIVE' } },
    select: VEHICLE_SELECT,
    orderBy: { id: 'desc' },
  })
  return vehicles.map(shape)
}

export async function registerMyVehicle(req, { plate: rawPlate, description }) {
  const residency = req.access.residency
  const plate = cleanPlate(rawPlate)
  return prisma.$transaction(async (tx) => {
    await assertPlateFree(tx, plate)
    const vehicle = await tx.vehicle.create({
      data: {
        buildingId: residency.buildingId,
        memberId: residency.memberId,
        ownerId: req.access.userId,
        plate,
        description,
        status: 'PENDING',
      },
      select: VEHICLE_SELECT,
    })
    await audit(req, 'VEHICLE_REGISTERED', {
      entity: 'Vehicle',
      entityId: vehicle.id,
      buildingId: residency.buildingId,
      meta: { plate, by: 'tenant' },
      tx,
    })
    return shape(vehicle)
  })
}

export async function cancelMyVehicle(req, id) {
  const vehicle = await prisma.vehicle.findUnique({ where: { id } })
  if (!vehicle || vehicle.ownerId !== req.access.userId) throw notFound('Không tìm thấy xe')
  if (!['PENDING', 'APPROVED'].includes(vehicle.status)) throw badRequest('Xe này không còn đăng ký')
  await prisma.$transaction([
    prisma.vehicle.update({ where: { id }, data: { status: 'INACTIVE', deactivatedAt: new Date() } }),
    dropFutureRegistrations(prisma, { vehicleId: id }),
  ])
  await audit(req, 'VEHICLE_DEACTIVATED', {
    entity: 'Vehicle',
    entityId: id,
    buildingId: vehicle.buildingId,
    meta: { by: 'owner' },
  })
}

// ───────────── Quản lý ─────────────

/** Danh sách xe có phân trang + đếm theo trạng thái (để hiện số xe chờ duyệt). */
export async function listVehicles(access, { buildingId, status, ...pagination }) {
  assertBuildingAccess(access, buildingId)
  const page = await paginate(
    prisma.vehicle,
    {
      where: { buildingId, ...(status ? { status } : { status: { not: 'INACTIVE' } }) },
      select: VEHICLE_SELECT,
      // Thứ tự enum trong DB: PENDING, APPROVED, REJECTED, INACTIVE → tăng dần = chờ duyệt lên đầu
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    },
    pagination,
  )
  const counts = await prisma.vehicle.groupBy({ by: ['status'], where: { buildingId }, _count: true })
  const summary = { PENDING: 0, APPROVED: 0, REJECTED: 0, INACTIVE: 0 }
  for (const row of counts) summary[row.status] = row._count
  return { ...page, items: page.items.map(shape), summary }
}

/** Quản lý nhập thẳng xe cho một người đang ở → đã duyệt luôn. */
export async function addVehicleByStaff(req, { memberId, plate: rawPlate, description }) {
  const plate = cleanPlate(rawPlate)
  return prisma.$transaction(async (tx) => {
    const member = await tx.contractMember.findUnique({
      where: { id: memberId },
      include: { contract: { select: { buildingId: true } } },
    })
    if (!member) throw notFound('Không tìm thấy người ở')
    assertBuildingAccess(req.access, member.contract.buildingId)
    if (member.status === 'LEFT') throw badRequest('Người này đã chuyển đi')
    await assertPlateFree(tx, plate)
    const vehicle = await tx.vehicle.create({
      data: {
        buildingId: member.contract.buildingId,
        memberId,
        ownerId: member.userId,
        plate,
        description,
        status: 'APPROVED',
        approvedById: req.access.userId,
        approvedAt: new Date(),
      },
      select: VEHICLE_SELECT,
    })
    await audit(req, 'VEHICLE_REGISTERED', {
      entity: 'Vehicle',
      entityId: vehicle.id,
      buildingId: member.contract.buildingId,
      meta: { plate, by: 'staff' },
      tx,
    })
    return shape(vehicle)
  })
}

const TRANSITIONS = {
  approve: { from: ['PENDING'], to: 'APPROVED', action: 'VEHICLE_APPROVED' },
  reject: { from: ['PENDING'], to: 'REJECTED', action: 'VEHICLE_REJECTED' },
  deactivate: { from: ['PENDING', 'APPROVED'], to: 'INACTIVE', action: 'VEHICLE_DEACTIVATED' },
}

const NOTIFY_TYPE = { approve: 'VEHICLE_APPROVED', reject: 'VEHICLE_REJECTED', deactivate: 'VEHICLE_DEACTIVATED' }
const NOTIFY_TITLE = {
  approve: 'Xe của bạn đã được duyệt. Bạn có thể đăng ký giờ lấy xe.',
  reject: 'Đăng ký xe của bạn chưa được duyệt',
  deactivate: 'Quản lý đã hủy đăng ký một xe của bạn',
}

/** Duyệt / từ chối / hủy đăng ký xe. */
export async function changeVehicleStatus(req, id, kind, reason) {
  const t = TRANSITIONS[kind]
  const vehicle = await prisma.vehicle.findUnique({ where: { id } })
  if (!vehicle) throw notFound('Không tìm thấy xe')
  assertBuildingAccess(req.access, vehicle.buildingId)
  if (!t.from.includes(vehicle.status)) throw badRequest('Trạng thái xe không cho phép thao tác này')

  const now = new Date()
  const [updated] = await prisma.$transaction([
    prisma.vehicle.update({
      where: { id },
      data: {
        status: t.to,
        ...(t.to === 'APPROVED' && { approvedById: req.access.userId, approvedAt: now }),
        ...(t.to === 'INACTIVE' && { deactivatedAt: now }),
      },
      select: VEHICLE_SELECT,
    }),
    // Xe không còn được duyệt thì bỏ đăng ký lấy xe sắp tới
    ...(t.to === 'APPROVED' ? [] : [dropFutureRegistrations(prisma, { vehicleId: id })]),
  ])
  await audit(req, t.action, {
    entity: 'Vehicle',
    entityId: id,
    buildingId: vehicle.buildingId,
    meta: { plate: vehicle.plate, ...(reason && { reason }) },
  })
  // Báo chủ xe (không nêu biển số). Được duyệt thì họ bắt đầu thấy mục Lịch lấy xe.
  await notify(prisma, [vehicle.ownerId], {
    type: NOTIFY_TYPE[kind],
    title: NOTIFY_TITLE[kind],
    body: kind === 'reject' ? (reason ?? null) : null,
    link: kind === 'approve' ? '/pickups' : '/my-room',
  })
  return shape(updated)
}
