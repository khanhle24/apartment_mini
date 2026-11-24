// Đăng ký giờ lấy xe buổi sáng. docs/SPEC.md mục 4.
// Mỗi xe một giờ mỗi ngày (ràng buộc duy nhất ở DB). Đăng ký cho NGÀY MAI, sửa / hủy được đến giờ chốt của tòa (mặc định 21:30);
// sau giờ chốt khóa lại và quản lý nhận thông báo. Mọi giờ tính theo giờ Việt Nam.
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js'
import { notify } from '../../lib/notify.js'
import { prisma } from '../../lib/prisma.js'
import { isPastTimeOfDay, vnToday } from '../../lib/time.js'
import { assertBuildingAccess } from '../../middleware/auth.js'

const DAY_MS = 86_400_000
const STEP_MINUTES = 15

export const addDays = (date, n) => new Date(date.getTime() + n * DAY_MS)
export const isoDate = (date) => date.toISOString().slice(0, 10)
const toMinutes = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}
const toHHmm = (minutes) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

/** Các giờ được chọn: mỗi 15 phút trong khung buổi sáng của tòa, gồm cả hai đầu. */
export function slotsOf({ pickupFrom, pickupTo }) {
  const out = []
  for (let m = toMinutes(pickupFrom); m <= toMinutes(pickupTo); m += STEP_MINUTES) out.push(toHHmm(m))
  return out
}

const BUILDING_SELECT = { id: true, pickupFrom: true, pickupTo: true, pickupCutoff: true }

/** Ngày được phép đăng ký (ngày mai) và đã khóa hay chưa. Sau 00:00 "ngày mai" chuyển sang ngày kế tiếp và mở lại. */
function registrationWindow(building, now) {
  return { date: addDays(vnToday(now), 1), locked: isPastTimeOfDay(building.pickupCutoff, now) }
}

// ───────────────────────────── Người thuê ─────────────────────────────

const VEHICLE_SELECT = { id: true, plate: true, description: true }

/** Màn đăng ký của tôi: các xe đã duyệt của tôi, giờ đã đăng ký cho ngày mai, và lịch hôm nay (chỉ xem). */
export async function mine(access, now = new Date()) {
  const residency = access.residency
  if (!residency) throw forbidden('Chức năng chỉ dành cho người đang thuê phòng')
  const building = await prisma.building.findUniqueOrThrow({
    where: { id: residency.buildingId },
    select: BUILDING_SELECT,
  })
  const win = registrationWindow(building, now)
  const today = vnToday(now)
  const vehicles = await prisma.vehicle.findMany({
    where: { ownerId: access.userId, buildingId: building.id, status: 'APPROVED' },
    select: {
      ...VEHICLE_SELECT,
      pickups: { where: { date: { in: [win.date, today] } }, select: { id: true, date: true, time: true } },
    },
    orderBy: { id: 'asc' },
  })
  const pick = (v, date) => v.pickups.find((p) => p.date.getTime() === date.getTime())?.time ?? null
  return {
    date: isoDate(win.date),
    locked: win.locked,
    cutoff: building.pickupCutoff,
    pickupFrom: building.pickupFrom,
    pickupTo: building.pickupTo,
    slots: slotsOf(building),
    vehicles: vehicles.map((v) => ({ ...v, pickups: undefined, time: pick(v, win.date), todayTime: pick(v, today) })),
    today: isoDate(today),
  }
}

async function loadMyVehicle(access, vehicleId) {
  const vehicle = await prisma.vehicle.findFirst({
    where: { id: vehicleId, ownerId: access.userId, buildingId: access.residency?.buildingId, status: 'APPROVED' },
    select: { id: true, buildingId: true },
  })
  // Không phân biệt "không có" với "của người khác"
  if (!vehicle) throw notFound('Không tìm thấy xe đã được duyệt của bạn')
  return vehicle
}

/** Đặt hoặc đổi giờ lấy xe ngày mai cho một xe của mình. */
export async function setMine(req, vehicleId, time, now = new Date()) {
  if (!req.access.residency) throw forbidden('Chức năng chỉ dành cho người đang thuê phòng')
  const vehicle = await loadMyVehicle(req.access, vehicleId)
  const building = await prisma.building.findUniqueOrThrow({
    where: { id: vehicle.buildingId },
    select: BUILDING_SELECT,
  })
  const win = registrationWindow(building, now)
  if (win.locked) throw conflict(`Đã quá ${building.pickupCutoff}, danh sách ngày mai đã chốt`)
  if (!slotsOf(building).includes(time)) {
    throw badRequest(`Giờ lấy xe phải trong khoảng ${building.pickupFrom}–${building.pickupTo}, cách nhau 15 phút`)
  }
  const data = { buildingId: building.id, vehicleId, userId: req.access.userId, date: win.date, time }
  await prisma.pickupRegistration.upsert({
    where: { vehicleId_date: { vehicleId, date: win.date } },
    create: data,
    update: { time },
  })
  return mine(req.access, now)
}

export async function cancelMine(req, vehicleId, now = new Date()) {
  if (!req.access.residency) throw forbidden('Chức năng chỉ dành cho người đang thuê phòng')
  const vehicle = await loadMyVehicle(req.access, vehicleId)
  const building = await prisma.building.findUniqueOrThrow({
    where: { id: vehicle.buildingId },
    select: BUILDING_SELECT,
  })
  const win = registrationWindow(building, now)
  if (win.locked) throw conflict(`Đã quá ${building.pickupCutoff}, danh sách ngày mai đã chốt`)
  await prisma.pickupRegistration.deleteMany({ where: { vehicleId, date: win.date, userId: req.access.userId } })
  return mine(req.access, now)
}

// ───────────────────────────── Quản lý ─────────────────────────────

/**
 * Danh sách một ngày của tòa, sắp theo giờ (cùng giờ thì ai đăng ký trước xếp trước); xe đã duyệt mà chưa đăng ký ở cuối.
 * Không truyền `date`: sáng sớm (trước khi hết khung lấy xe) lấy hôm nay, còn lại lấy ngày mai.
 */
export async function listForDay(access, { buildingId, date }, now = new Date()) {
  assertBuildingAccess(access, buildingId)
  const building = await prisma.building.findUnique({ where: { id: buildingId }, select: BUILDING_SELECT })
  if (!building) throw notFound('Không tìm thấy tòa nhà')
  const today = vnToday(now)
  const tomorrow = addDays(today, 1)
  const day = date ?? (isPastTimeOfDay(building.pickupTo, now) ? tomorrow : today)

  const [registrations, approved] = await Promise.all([
    prisma.pickupRegistration.findMany({
      where: { buildingId, date: day },
      orderBy: [{ time: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        time: true,
        vehicle: {
          select: {
            ...VEHICLE_SELECT,
            member: { select: { contract: { select: { room: { select: { code: true } } } } } },
          },
        },
        user: { select: { id: true, fullName: true } },
      },
    }),
    prisma.vehicle.findMany({
      where: { buildingId, status: 'APPROVED' },
      select: {
        ...VEHICLE_SELECT,
        owner: { select: { id: true, fullName: true } },
        member: { select: { contract: { select: { room: { select: { code: true } } } } } },
        pickups: { where: { date: day }, select: { id: true } },
      },
      orderBy: { plate: 'asc' },
    }),
  ])
  const roomOf = (v) => v.member.contract.room.code
  return {
    date: isoDate(day),
    building,
    // Ngày mai: khóa sau giờ chốt. Hôm nay, quá khứ và các ngày chưa mở đăng ký: coi là khóa
    locked: day.getTime() === tomorrow.getTime() ? isPastTimeOfDay(building.pickupCutoff, now) : true,
    registrations: registrations.map((r) => ({
      id: r.id,
      time: r.time,
      plate: r.vehicle.plate,
      description: r.vehicle.description,
      room: roomOf(r.vehicle),
      owner: r.user,
    })),
    unregistered: approved
      .filter((v) => v.pickups.length === 0)
      .map((v) => ({ id: v.id, plate: v.plate, description: v.description, room: roomOf(v), owner: v.owner })),
    totals: { registered: registrations.length, approvedVehicles: approved.length },
  }
}

// ───────────────────────────── Việc nền ─────────────────────────────

/**
 * Sau giờ chốt của từng tòa, báo quản lý một lần: "danh sách xe sáng mai đã chốt". Chạy mỗi phút; không báo trùng
 * (kể cả khi server khởi động lại giữa chừng).
 * @returns {Promise<number>} số tòa vừa được báo
 */
export async function announceLockedLists(now = new Date()) {
  const buildings = await prisma.building.findMany({ where: { isActive: true }, select: BUILDING_SELECT })
  const tomorrow = addDays(vnToday(now), 1)
  let sent = 0
  for (const building of buildings) {
    if (!isPastTimeOfDay(building.pickupCutoff, now)) continue
    const link = `/pickups?date=${isoDate(tomorrow)}`
    const managers = (
      await prisma.buildingManager.findMany({ where: { buildingId: building.id }, select: { userId: true } })
    ).map((m) => m.userId)
    const already = await prisma.notification.findFirst({
      where: { userId: { in: managers }, type: 'PICKUP_LOCKED', link },
      select: { id: true },
    })
    if (already || !managers.length) continue
    const [registered, vehicles] = await Promise.all([
      prisma.pickupRegistration.count({ where: { buildingId: building.id, date: tomorrow } }),
      prisma.vehicle.count({ where: { buildingId: building.id, status: 'APPROVED' } }),
    ])
    if (!vehicles) continue
    await notify(prisma, managers, {
      type: 'PICKUP_LOCKED',
      title: `Danh sách xe sáng mai đã chốt: ${registered}/${vehicles} xe đăng ký`,
      link,
    })
    sent++
  }
  return sent
}

/** Xóa đăng ký lấy xe từ hôm nay trở đi của các xe vừa bị hủy / từ chối / bàn giao. Gọi trong cùng transaction. */
export const dropFutureRegistrations = (db, where) =>
  db.pickupRegistration.deleteMany({ where: { ...where, date: { gte: vnToday() } } })
