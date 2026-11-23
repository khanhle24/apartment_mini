import { audit } from '../../lib/audit.js'
import { badRequest, conflict, notFound } from '../../lib/errors.js'
import { paginate } from '../../lib/pagination.js'
import { prisma } from '../../lib/prisma.js'
import { assertBuildingAccess } from '../../middleware/auth.js'

/** Mã phòng chuẩn hóa: bỏ khoảng trắng thừa, in hoa. "p 301" → "P301" */
export const normalizeRoomCode = (code) => code.replace(/\s+/g, '').toUpperCase()

const ROOM_INCLUDE = {
  contracts: {
    where: { status: 'ACTIVE' },
    select: {
      id: true,
      rent: true,
      startDate: true,
      representative: { select: { id: true, fullName: true } },
      _count: { select: { members: { where: { status: { not: 'LEFT' } } } } },
    },
  },
}

/** Gộp hợp đồng đang hiệu lực (nếu có) vào phòng để hiển thị danh sách. */
const shape = ({ contracts, ...room }) => {
  const c = contracts[0]
  return {
    ...room,
    activeContract: c
      ? { id: c.id, rent: c.rent, startDate: c.startDate, representative: c.representative, people: c._count.members }
      : null,
  }
}

/** Lấy phòng và kiểm tra quyền theo tòa của phòng. */
export async function getRoomOrThrow(access, id, db = prisma) {
  const room = await db.room.findUnique({ where: { id }, include: ROOM_INCLUDE })
  if (!room) throw notFound('Không tìm thấy phòng')
  assertBuildingAccess(access, room.buildingId)
  return room
}

/** Danh sách phòng có phân trang; tìm theo mã phòng hoặc tên người đang ở. */
export async function listRooms(access, { buildingId, status, q, ...pagination }) {
  assertBuildingAccess(access, buildingId)
  const needle = q?.trim()
  const page = await paginate(
    prisma.room,
    {
      where: {
        buildingId,
        ...(status && { status }),
        ...(needle && {
          OR: [
            { code: { contains: normalizeRoomCode(needle), mode: 'insensitive' } },
            {
              contracts: {
                some: {
                  status: 'ACTIVE',
                  members: {
                    some: { status: { not: 'LEFT' }, user: { fullName: { contains: needle, mode: 'insensitive' } } },
                  },
                },
              },
            },
          ],
        }),
      },
      include: ROOM_INCLUDE,
      orderBy: [{ floor: 'asc' }, { code: 'asc' }],
    },
    pagination,
  )
  const counts = await prisma.room.groupBy({ by: ['status'], where: { buildingId }, _count: true })
  const summary = { total: 0, VACANT: 0, OCCUPIED: 0, MAINTENANCE: 0 }
  for (const row of counts) {
    summary[row.status] = row._count
    summary.total += row._count
  }
  return { ...page, items: page.items.map(shape), summary }
}

export async function getRoom(access, id) {
  return shape(await getRoomOrThrow(access, id))
}

async function assertCodeFree(buildingId, code, exceptId) {
  const found = await prisma.room.findUnique({ where: { buildingId_code: { buildingId, code } }, select: { id: true } })
  if (found && found.id !== exceptId) throw conflict(`Mã phòng ${code} đã tồn tại trong tòa`)
}

export async function createRoom(req, { buildingId, ...data }) {
  assertBuildingAccess(req.access, buildingId)
  const code = normalizeRoomCode(data.code)
  await assertCodeFree(buildingId, code)
  const room = await prisma.room.create({ data: { ...data, code, buildingId }, include: ROOM_INCLUDE })
  await audit(req, 'ROOM_CREATED', { entity: 'Room', entityId: room.id, buildingId, meta: { code } })
  return shape(room)
}

export async function updateRoom(req, id, data) {
  const room = await getRoomOrThrow(req.access, id)
  if (data.code) {
    data.code = normalizeRoomCode(data.code)
    await assertCodeFree(room.buildingId, data.code, id)
  }
  // Trạng thái "Đang thuê" do hợp đồng quyết định, không đổi tay
  if (data.status) {
    if (data.status === 'OCCUPIED') throw badRequest('Phòng chuyển sang "Đang thuê" khi tạo hợp đồng')
    if (room.contracts.length) throw badRequest('Phòng đang có hợp đồng, không đổi trạng thái được')
  }
  const updated = await prisma.room.update({ where: { id }, data, include: ROOM_INCLUDE })
  await audit(req, 'ROOM_UPDATED', {
    entity: 'Room',
    entityId: id,
    buildingId: room.buildingId,
    meta: { fields: Object.keys(data) },
  })
  return shape(updated)
}

/** Chỉ xóa được phòng chưa từng phát sinh dữ liệu (tạo nhầm). Có lịch sử thì giữ lại để đối soát. */
export async function deleteRoom(req, id) {
  const room = await getRoomOrThrow(req.access, id)
  const [contracts, readings, invoices, tickets] = await Promise.all([
    prisma.contract.count({ where: { roomId: id } }),
    prisma.meterReading.count({ where: { roomId: id } }),
    prisma.invoice.count({ where: { roomId: id } }),
    prisma.ticket.count({ where: { roomId: id } }),
  ])
  if (contracts + readings + invoices + tickets > 0) {
    throw conflict('Phòng đã có lịch sử thuê hoặc hóa đơn nên không xóa được. Có thể chuyển sang "Đang sửa chữa".')
  }
  await prisma.room.delete({ where: { id } })
  await audit(req, 'ROOM_DELETED', {
    entity: 'Room',
    entityId: id,
    buildingId: room.buildingId,
    meta: { code: room.code },
  })
}
