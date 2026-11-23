import assert from 'node:assert/strict'
import { after, beforeEach, describe, test } from 'node:test'
import { prisma, resetDb } from './helpers/db.js'
import { createBuilding, createManager, createTenant, createUser, loginAs } from './helpers/factory.js'

let A, B, as
beforeEach(async () => {
  await resetDb()
  A = await createBuilding('Tòa A')
  B = await createBuilding('Tòa B')
  as = {
    admin: await loginAs(await createUser({ role: 'ADMIN' })),
    managerA: await loginAs(await createManager(A)),
    managerB: await loginAs(await createManager(B)),
    tenantA: await loginAs(await createTenant(A, { roomCode: 'P101' })),
  }
})
after(() => prisma.$disconnect())

const call = (who, method, url, body) => as[who].agent[method](url).set(as[who].auth).send(body)
const roomIn = (building, code) =>
  prisma.room.findUniqueOrThrow({ where: { buildingId_code: { buildingId: building.id, code } } })

describe('Ma trận quyền phòng', () => {
  test('danh sách', async () => {
    for (const [who, target, status] of [
      ['admin', B, 200],
      ['managerA', A, 200],
      ['managerA', B, 403],
      ['tenantA', A, 403],
    ]) {
      assert.equal((await call(who, 'get', `/api/rooms?buildingId=${target.id}`)).status, status, who)
    }
  })

  test('tạo / sửa / xóa phòng tòa khác bị chặn', async () => {
    const roomB = await prisma.room.create({ data: { buildingId: B.id, code: 'B1' } })
    assert.equal((await call('managerA', 'post', '/api/rooms', { buildingId: B.id, code: 'X1' })).status, 403)
    assert.equal((await call('managerA', 'get', `/api/rooms/${roomB.id}`)).status, 403)
    assert.equal((await call('managerA', 'patch', `/api/rooms/${roomB.id}`, { note: 'x' })).status, 403)
    assert.equal((await call('managerA', 'delete', `/api/rooms/${roomB.id}`)).status, 403)
    assert.equal((await call('tenantA', 'post', '/api/rooms', { buildingId: A.id, code: 'X2' })).status, 403)
    assert.ok(await prisma.room.findUnique({ where: { id: roomB.id } }), 'phòng B vẫn còn')
  })
})

describe('Nghiệp vụ phòng', () => {
  test('tạo phòng: chuẩn hóa mã, trùng mã báo 409', async () => {
    const res = await call('managerA', 'post', '/api/rooms', {
      buildingId: A.id,
      code: ' p 201 ',
      floor: 2,
      defaultRent: 3500000,
    })
    assert.equal(res.status, 201)
    assert.equal(res.body.code, 'P201')
    assert.equal(res.body.status, 'VACANT')
    const dup = await call('managerA', 'post', '/api/rooms', { buildingId: A.id, code: 'P201' })
    assert.equal(dup.status, 409)
    assert.match(dup.body.error, /P201/)
    // Cùng mã ở tòa khác thì được
    assert.equal((await call('managerB', 'post', '/api/rooms', { buildingId: B.id, code: 'P201' })).status, 201)
  })

  test('danh sách kèm hợp đồng đang hiệu lực và thống kê', async () => {
    await call('managerA', 'post', '/api/rooms', { buildingId: A.id, code: 'P201' })
    const res = await call('managerA', 'get', `/api/rooms?buildingId=${A.id}`)
    assert.equal(res.body.summary.total, 2)
    assert.equal(res.body.summary.OCCUPIED, 1)
    const occupied = res.body.items.find((r) => r.code === 'P101')
    assert.equal(occupied.activeContract.people, 1)
    assert.ok(occupied.activeContract.representative.fullName)
    const filtered = await call('managerA', 'get', `/api/rooms?buildingId=${A.id}&status=VACANT`)
    assert.deepEqual(
      filtered.body.items.map((r) => r.code),
      ['P201'],
    )
  })

  test('không đổi tay sang "Đang thuê", không đổi trạng thái phòng đang có hợp đồng', async () => {
    const vacant = (await call('managerA', 'post', '/api/rooms', { buildingId: A.id, code: 'P201' })).body
    assert.equal((await call('managerA', 'patch', `/api/rooms/${vacant.id}`, { status: 'OCCUPIED' })).status, 400)
    assert.equal((await call('managerA', 'patch', `/api/rooms/${vacant.id}`, { status: 'MAINTENANCE' })).status, 200)
    const occupied = await roomIn(A, 'P101')
    assert.equal((await call('managerA', 'patch', `/api/rooms/${occupied.id}`, { status: 'VACANT' })).status, 400)
  })

  test('xóa: được với phòng tạo nhầm, chặn với phòng có lịch sử thuê', async () => {
    const fresh = (await call('managerA', 'post', '/api/rooms', { buildingId: A.id, code: 'NHAM' })).body
    assert.equal((await call('managerA', 'delete', `/api/rooms/${fresh.id}`)).status, 204)
    const occupied = await roomIn(A, 'P101')
    const res = await call('managerA', 'delete', `/api/rooms/${occupied.id}`)
    assert.equal(res.status, 409)
    assert.ok(await prisma.auditLog.findFirst({ where: { action: 'ROOM_DELETED' } }))
  })

  test('dữ liệu sai bị từ chối', async () => {
    assert.equal((await call('managerA', 'post', '/api/rooms', { buildingId: A.id, code: '' })).status, 400)
    assert.equal((await call('managerA', 'post', '/api/rooms', { buildingId: A.id, code: '<script>' })).status, 400)
    assert.equal(
      (await call('managerA', 'post', '/api/rooms', { buildingId: A.id, code: 'P9', defaultRent: -1 })).status,
      400,
    )
  })
})

describe('Tìm kiếm và phân trang phòng', () => {
  test('tìm theo tên người đang ở và theo mã phòng; phân trang', async () => {
    for (const code of ['P201', 'P202', 'P203'])
      await call('managerA', 'post', '/api/rooms', { buildingId: A.id, code })
    const tenant = await prisma.user.findFirst({ where: { role: 'TENANT' } })
    const byName = await call(
      'managerA',
      'get',
      `/api/rooms?buildingId=${A.id}&q=${encodeURIComponent(tenant.fullName)}`,
    )
    assert.deepEqual(
      byName.body.items.map((r) => r.code),
      ['P101'],
    )
    const byCode = await call('managerA', 'get', `/api/rooms?buildingId=${A.id}&q=p 20`)
    assert.equal(byCode.body.total, 3)
    const paged = await call('managerA', 'get', `/api/rooms?buildingId=${A.id}&pageSize=2&page=2`)
    assert.equal(paged.body.items.length, 2)
    assert.equal(paged.body.total, 4)
    assert.equal(paged.body.summary.total, 4, 'thống kê tính trên cả tòa, không theo trang')
    assert.equal((await call('managerA', 'get', `/api/rooms?buildingId=${A.id}&pageSize=500`)).status, 400)
  })
})
