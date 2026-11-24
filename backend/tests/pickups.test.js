import assert from 'node:assert/strict'
import { beforeEach, describe, test } from 'node:test'
import { vnToday } from '../src/lib/time.js'
import {
  addDays,
  announceLockedLists,
  cancelMine,
  isoDate,
  listForDay,
  mine,
  setMine,
  slotsOf,
} from '../src/modules/pickups/pickups.service.js'
import { prisma, resetDb } from './helpers/db.js'
import { createBuilding, createManager, createTenant, createUser, loginAs } from './helpers/factory.js'

let A, B, users, as
const call = (who, method, url, body) =>
  as[who].agent[method](url)
    .set({ Authorization: `Bearer ${as[who].token}` })
    .send(body)
const TOMORROW = () => isoDate(addDays(vnToday(), 1))

let plateSeq = 0
async function vehicleOf(user, { status = 'APPROVED', building = A } = {}) {
  const member = await prisma.contractMember.findFirstOrThrow({ where: { userId: user.id } })
  return prisma.vehicle.create({
    data: {
      buildingId: building.id,
      memberId: member.id,
      ownerId: user.id,
      plate: `29B1${String(++plateSeq).padStart(5, '0')}`,
      description: 'Xe tay ga',
      status,
      ...(status === 'APPROVED' && { approvedAt: new Date(Date.UTC(2026, 0, 2)) }),
    },
  })
}

/** Mốc giờ Việt Nam cụ thể, tính ra thời điểm UTC (VN = UTC+7). */
const vn = (y, m, d, hh, mm) => new Date(Date.UTC(y, m - 1, d, hh - 7, mm))

// Mặc định cutoff 23:59 (gần như luôn còn mở) để test route không phụ thuộc giờ chạy; test khóa dùng 00:00 (luôn khóa)
beforeEach(async () => {
  await resetDb()
  A = await createBuilding('Tòa A')
  B = await createBuilding('Tòa B')
  await prisma.building.update({
    where: { id: A.id },
    data: { pickupFrom: '04:00', pickupTo: '09:00', pickupCutoff: '23:59' },
  })
  users = {
    admin: await createUser({ role: 'ADMIN' }),
    managerA: await createManager(A),
    managerB: await createManager(B),
    tenantA: await createTenant(A, { roomCode: 'P101' }),
    other: await createTenant(A, { roomCode: 'P102' }),
    noCar: await createTenant(A, { roomCode: 'P104' }),
    tenantB: await createTenant(B, { roomCode: 'P201' }),
    former: await createTenant(A, { roomCode: 'P103', status: 'LEFT' }),
  }
  as = {}
  for (const key of Object.keys(users)) as[key] = await loginAs(users[key])
})

describe('Khung giờ', () => {
  test('mỗi 15 phút trong khung buổi sáng của tòa, gồm cả hai đầu', () => {
    const slots = slotsOf({ pickupFrom: '04:00', pickupTo: '09:00' })
    assert.equal(slots[0], '04:00')
    assert.equal(slots.at(-1), '09:00')
    assert.equal(slots.length, 21)
    assert.ok(slots.includes('06:45'))
    assert.deepEqual(slotsOf({ pickupFrom: '05:00', pickupTo: '05:30' }), ['05:00', '05:15', '05:30'])
  })
})

describe('Người thuê đăng ký giờ lấy xe', () => {
  test('chỉ người thuê đang ở; người chưa có xe thấy danh sách xe rỗng', async () => {
    const own = await call('tenantA', 'get', '/api/me/pickups')
    assert.equal(own.status, 200)
    assert.equal(own.body.vehicles.length, 0)
    assert.equal(own.body.date, TOMORROW())
    assert.equal(own.body.pickupFrom, '04:00')
    for (const who of ['managerA', 'admin', 'former']) {
      assert.equal((await call(who, 'get', '/api/me/pickups')).status, 403, who)
    }
    assert.equal((await as.admin.agent.get('/api/me/pickups')).status, 401)
  })

  test('đặt giờ, đổi giờ (vẫn một bản ghi), hủy', async () => {
    const car = await vehicleOf(users.tenantA)
    const url = `/api/me/pickups/${car.id}`
    const set = await call('tenantA', 'put', url, { time: '06:30' })
    assert.equal(set.status, 200, JSON.stringify(set.body))
    assert.equal(set.body.vehicles[0].time, '06:30')

    const changed = await call('tenantA', 'put', url, { time: '07:15' })
    assert.equal(changed.body.vehicles[0].time, '07:15')
    assert.equal(await prisma.pickupRegistration.count(), 1, 'mỗi xe một giờ mỗi ngày')
    const row = await prisma.pickupRegistration.findFirstOrThrow()
    assert.equal(row.userId, users.tenantA.id)
    assert.equal(row.buildingId, A.id)
    assert.equal(isoDate(row.date), TOMORROW())

    const gone = await call('tenantA', 'delete', url)
    assert.equal(gone.body.vehicles[0].time, null)
    assert.equal(await prisma.pickupRegistration.count(), 0)
  })

  test('giờ phải trong khung của tòa và theo bước 15 phút', async () => {
    const car = await vehicleOf(users.tenantA)
    const url = `/api/me/pickups/${car.id}`
    for (const time of ['03:45', '09:15', '06:10', '6:30', '25:00', '']) {
      assert.equal((await call('tenantA', 'put', url, { time })).status, 400, time)
    }
    for (const time of ['04:00', '09:00']) assert.equal((await call('tenantA', 'put', url, { time })).status, 200, time)
  })

  test('chỉ đăng ký được cho xe ĐÃ DUYỆT và của CHÍNH MÌNH; xe người khác, xe chờ duyệt, xe đã hủy, xe tòa khác đều 404', async () => {
    const mineApproved = await vehicleOf(users.tenantA)
    const pending = await vehicleOf(users.tenantA, { status: 'PENDING' })
    const inactive = await vehicleOf(users.tenantA, { status: 'INACTIVE' })
    const theirs = await vehicleOf(users.other)
    const otherBuilding = await vehicleOf(users.tenantB, { building: B })
    for (const car of [pending, inactive, theirs, otherBuilding]) {
      assert.equal(
        (await call('tenantA', 'put', `/api/me/pickups/${car.id}`, { time: '06:00' })).status,
        404,
        String(car.id),
      )
      assert.equal((await call('tenantA', 'delete', `/api/me/pickups/${car.id}`)).status, 404)
    }
    assert.equal((await call('tenantA', 'put', `/api/me/pickups/${mineApproved.id}`, { time: '06:00' })).status, 200)
    assert.equal((await call('former', 'put', `/api/me/pickups/${mineApproved.id}`, { time: '06:00' })).status, 403)
    assert.equal((await call('managerA', 'put', `/api/me/pickups/${mineApproved.id}`, { time: '06:00' })).status, 403)
  })

  test('mỗi người chỉ thấy xe của mình; hai xe đăng ký giờ độc lập', async () => {
    const car1 = await vehicleOf(users.tenantA)
    const car2 = await vehicleOf(users.tenantA)
    await vehicleOf(users.other)
    await call('tenantA', 'put', `/api/me/pickups/${car1.id}`, { time: '05:00' })
    await call('tenantA', 'put', `/api/me/pickups/${car2.id}`, { time: '05:00' })
    const own = await call('tenantA', 'get', '/api/me/pickups')
    assert.equal(own.body.vehicles.length, 2)
    assert.ok(own.body.vehicles.every((v) => v.time === '05:00'))
    assert.equal(await prisma.pickupRegistration.count(), 2)
  })

  test('sau giờ chốt thì khóa: không đặt, không đổi, không hủy', async () => {
    const car = await vehicleOf(users.tenantA)
    await call('tenantA', 'put', `/api/me/pickups/${car.id}`, { time: '06:00' })
    await prisma.building.update({ where: { id: A.id }, data: { pickupCutoff: '00:00' } })
    const own = await call('tenantA', 'get', '/api/me/pickups')
    assert.equal(own.body.locked, true)
    assert.equal(own.body.vehicles[0].time, '06:00', 'vẫn xem được giờ đã đăng ký')
    assert.equal((await call('tenantA', 'put', `/api/me/pickups/${car.id}`, { time: '07:00' })).status, 409)
    assert.equal((await call('tenantA', 'delete', `/api/me/pickups/${car.id}`)).status, 409)
    assert.equal((await prisma.pickupRegistration.findFirstOrThrow()).time, '06:00')
  })
})

describe('Giờ chốt 21:30 theo giờ Việt Nam', () => {
  test('trước 21:30 mở, từ 21:30 khóa, sau 00:00 mở lại cho ngày kế tiếp', async () => {
    await prisma.building.update({ where: { id: A.id }, data: { pickupCutoff: '21:30' } })
    const car = await vehicleOf(users.tenantA)
    const access = { userId: users.tenantA.id, residency: { buildingId: A.id } }
    const req = { access }

    const before = vn(2026, 11, 24, 21, 29)
    const open = await mine(access, before)
    assert.equal(open.date, '2026-11-25')
    assert.equal(open.locked, false)
    await setMine(req, car.id, '06:00', before)

    const at = vn(2026, 11, 24, 21, 30)
    assert.equal((await mine(access, at)).locked, true)
    await assert.rejects(setMine(req, car.id, '07:00', at), /đã chốt/)
    await assert.rejects(cancelMine(req, car.id, vn(2026, 11, 24, 23, 59)), /đã chốt/)

    // 00:30 ngày 25: danh sách ngày 25 đã khóa từ tối hôm trước, "ngày mai" giờ là 26 và mở lại
    const after = vn(2026, 11, 25, 0, 30)
    const next = await mine(access, after)
    assert.equal(next.date, '2026-11-26')
    assert.equal(next.locked, false)
    assert.equal(next.vehicles[0].time, null, 'ngày 26 chưa đăng ký')
    assert.equal(next.vehicles[0].todayTime, '06:00', 'lịch hôm nay (25) hiện để xem')
  })
})

describe('Quản lý xem danh sách theo ngày', () => {
  async function seedDay() {
    const cars = {
      a: await vehicleOf(users.tenantA),
      b: await vehicleOf(users.other),
      c: await vehicleOf(users.noCar),
    }
    await call('other', 'put', `/api/me/pickups/${cars.b.id}`, { time: '06:00' })
    await call('tenantA', 'put', `/api/me/pickups/${cars.a.id}`, { time: '05:30' })
    return cars
  }

  test('sắp theo giờ, xe chưa đăng ký ở cuối; có biển số, phòng, chủ xe', async () => {
    const cars = await seedDay()
    const res = await call('managerA', 'get', `/api/pickups?buildingId=${A.id}&date=${TOMORROW()}`)
    assert.equal(res.status, 200, JSON.stringify(res.body))
    assert.deepEqual(
      res.body.registrations.map((r) => r.time),
      ['05:30', '06:00'],
    )
    assert.equal(res.body.registrations[0].plate, cars.a.plate)
    assert.equal(res.body.registrations[0].room, 'P101')
    assert.equal(res.body.registrations[0].owner.id, users.tenantA.id)
    assert.deepEqual(
      res.body.unregistered.map((u) => u.plate),
      [cars.c.plate],
    )
    assert.equal(res.body.unregistered[0].room, 'P104')
    assert.deepEqual(res.body.totals, { registered: 2, approvedVehicles: 3 })
    assert.equal(res.body.locked, false)
  })

  test('cùng giờ thì ai đăng ký trước xếp trước', async () => {
    const cars = await seedDay()
    await call('noCar', 'put', `/api/me/pickups/${cars.c.id}`, { time: '06:00' })
    const res = await call('managerA', 'get', `/api/pickups?buildingId=${A.id}&date=${TOMORROW()}`)
    assert.deepEqual(
      res.body.registrations.map((r) => r.room),
      ['P101', 'P102', 'P104'],
    )
  })

  test('ma trận quyền: quản lý tòa khác, người thuê, người đã chuyển đi không xem được; admin xem được', async () => {
    await seedDay()
    const url = `/api/pickups?buildingId=${A.id}&date=${TOMORROW()}`
    assert.equal((await call('managerB', 'get', url)).status, 403)
    for (const who of ['tenantA', 'former']) assert.equal((await call(who, 'get', url)).status, 403, who)
    assert.equal((await as.admin.agent.get(url)).status, 401)
    assert.equal((await call('admin', 'get', url)).status, 200)
    assert.equal((await call('managerA', 'get', '/api/pickups')).status, 400)
    assert.equal((await call('managerA', 'get', `/api/pickups?buildingId=${A.id}&date=hom-nay`)).status, 400)
  })

  test('ngày mặc định: trước khi hết khung lấy xe lấy hôm nay, sau đó lấy ngày mai; ngày mai khóa sau giờ chốt', async () => {
    await prisma.building.update({ where: { id: A.id }, data: { pickupCutoff: '21:30' } })
    const access = { role: 'MANAGER', buildingIds: [A.id] }
    const morning = await listForDay(access, { buildingId: A.id }, vn(2026, 11, 24, 5, 0))
    assert.equal(morning.date, '2026-11-24')
    assert.equal(morning.locked, true, 'ngày hôm nay đã khóa')
    const noon = await listForDay(access, { buildingId: A.id }, vn(2026, 11, 24, 12, 0))
    assert.equal(noon.date, '2026-11-25')
    assert.equal(noon.locked, false)
    const night = await listForDay(access, { buildingId: A.id }, vn(2026, 11, 24, 22, 0))
    assert.equal(night.locked, true)
  })
})

describe('Báo quản lý khi chốt danh sách', () => {
  test('sau giờ chốt báo một lần cho quản lý đúng tòa; trước giờ chốt hoặc tòa không có xe thì không báo', async () => {
    await prisma.building.update({ where: { id: A.id }, data: { pickupCutoff: '21:30' } })
    const car = await vehicleOf(users.tenantA)
    await vehicleOf(users.other)
    // Ghi thẳng vào DB cho ngày mai (giờ thật): đăng ký qua API sẽ bị từ chối khi chạy test sau 21:30 vì danh sách đã chốt
    const today = vnToday()
    await prisma.pickupRegistration.create({
      data: { buildingId: A.id, vehicleId: car.id, userId: users.tenantA.id, date: addDays(today, 1), time: '06:00' },
    })
    const at = (hh, mm) => new Date(today.getTime() - 7 * 3_600_000 + (hh * 60 + mm) * 60_000)

    assert.equal(await announceLockedLists(at(21, 29)), 0)
    assert.equal(await announceLockedLists(at(21, 31)), 1)
    assert.equal(await announceLockedLists(at(22, 0)), 0, 'không báo trùng')
    const got = await prisma.notification.findMany({ where: { type: 'PICKUP_LOCKED' } })
    assert.equal(got.length, 1)
    assert.equal(got[0].userId, users.managerA.id)
    assert.match(got[0].title, /1\/2 xe/)
    assert.equal(got[0].link, `/pickups?date=${TOMORROW()}`)
  })
})

describe('Xe không còn hợp lệ thì bỏ đăng ký', () => {
  test('người thuê hủy xe, quản lý hủy / từ chối xe, bàn giao: đăng ký lấy xe sắp tới bị xóa', async () => {
    const car1 = await vehicleOf(users.tenantA)
    const car2 = await vehicleOf(users.other)
    for (const [who, car] of [
      ['tenantA', car1],
      ['other', car2],
    ]) {
      await call(who, 'put', `/api/me/pickups/${car.id}`, { time: '06:00' })
    }
    assert.equal(await prisma.pickupRegistration.count(), 2)

    // Người thuê tự hủy xe của mình
    assert.equal((await call('tenantA', 'delete', `/api/me/vehicles/${car1.id}`)).status, 204)
    assert.equal(await prisma.pickupRegistration.count({ where: { vehicleId: car1.id } }), 0)

    // Quản lý hủy đăng ký xe
    const res = await call('managerA', 'post', `/api/vehicles/${car2.id}/deactivate`, { reason: 'Bán xe' })
    assert.equal(res.status, 200, JSON.stringify(res.body))
    assert.equal(await prisma.pickupRegistration.count(), 0)
  })

  test('bàn giao (chuyển đi) xóa đăng ký lấy xe của người đó', async () => {
    const car = await vehicleOf(users.tenantA)
    await call('tenantA', 'put', `/api/me/pickups/${car.id}`, { time: '06:00' })
    const member = await prisma.contractMember.findFirstOrThrow({ where: { userId: users.tenantA.id } })
    const res = await call('managerA', 'post', `/api/contracts/${member.contractId}/members/${member.id}/handover`, {
      leftOn: isoDate(vnToday()),
    })
    assert.equal(res.status, 200, JSON.stringify(res.body))
    assert.equal(await prisma.pickupRegistration.count(), 0)
  })
})

describe('Hồ sơ: chỉ người có xe đã duyệt mới thấy chức năng', () => {
  test('hasApprovedVehicle', async () => {
    const before = await call('tenantA', 'get', '/api/auth/me')
    assert.equal(before.body.hasApprovedVehicle, false)
    await vehicleOf(users.tenantA, { status: 'PENDING' })
    assert.equal((await call('tenantA', 'get', '/api/auth/me')).body.hasApprovedVehicle, false)
    await vehicleOf(users.tenantA)
    assert.equal((await call('tenantA', 'get', '/api/auth/me')).body.hasApprovedVehicle, true)
    assert.equal((await call('managerA', 'get', '/api/auth/me')).body.hasApprovedVehicle, false)
  })
})

describe('Báo chủ xe khi quản lý duyệt / từ chối / hủy', () => {
  test('chỉ báo đúng chủ xe, không nêu biển số; duyệt thì dẫn tới Lịch lấy xe', async () => {
    const pending = await vehicleOf(users.tenantA, { status: 'PENDING' })
    const other = await vehicleOf(users.other, { status: 'PENDING' })
    assert.equal((await call('managerA', 'post', `/api/vehicles/${pending.id}/approve`)).status, 200)
    const approved = await prisma.notification.findMany({
      where: { userId: users.tenantA.id, type: 'VEHICLE_APPROVED' },
    })
    assert.equal(approved.length, 1)
    assert.equal(approved[0].link, '/pickups')
    assert.ok(!JSON.stringify(approved[0]).includes(pending.plate))

    assert.equal(
      (await call('managerA', 'post', `/api/vehicles/${other.id}/reject`, { reason: 'Biển số mờ' })).status,
      200,
    )
    const rejected = await prisma.notification.findFirstOrThrow({
      where: { userId: users.other.id, type: 'VEHICLE_REJECTED' },
    })
    assert.equal(rejected.body, 'Biển số mờ')
    assert.equal(await prisma.notification.count({ where: { userId: users.tenantA.id, type: 'VEHICLE_REJECTED' } }), 0)
  })
})
