import assert from 'node:assert/strict'
import { after, beforeEach, describe, test } from 'node:test'
import { normalizePlate, isValidPlate } from '../src/lib/phone.js'
import { prisma, resetDb } from './helpers/db.js'
import { createBuilding, createManager, createTenant, createUser, loginAs } from './helpers/factory.js'

let A, B, as, users
beforeEach(async () => {
  await resetDb()
  A = await createBuilding('Tòa A')
  B = await createBuilding('Tòa B')
  users = {
    managerA: await createManager(A),
    managerB: await createManager(B),
    tenantA: await createTenant(A, { roomCode: 'P101' }),
    tenantA2: await createTenant(A, { roomCode: 'P102' }),
    formerA: await createTenant(A, { roomCode: 'P103', status: 'LEFT' }),
    admin: await createUser({ role: 'ADMIN' }),
  }
  as = {}
  for (const key of Object.keys(users)) as[key] = await loginAs(users[key])
})
after(() => prisma.$disconnect())

const call = (who, method, url, body) => as[who].agent[method](url).set(as[who].auth).send(body)
const memberIdOf = async (user) =>
  (await prisma.contractMember.findFirstOrThrow({ where: { userId: user.id, status: { not: 'LEFT' } } })).id

test('chuẩn hóa và kiểm tra biển số', () => {
  assert.equal(normalizePlate('29-b1 123.45'), '29B112345')
  assert.equal(normalizePlate('29MĐ1-123.45'), '29MD112345')
  for (const ok of ['29B112345', '30A12345', '29MD112345', '51G1234']) assert.ok(isValidPlate(ok), ok)
  for (const bad of ['ABC', '1234567', '29', 'B112345', '29B1']) assert.equal(isValidPlate(bad), false, bad)
})

describe('Người thuê tự khai xe', () => {
  test('khai biển số → chờ duyệt, biển số được chuẩn hóa', async () => {
    const res = await call('tenantA', 'post', '/api/me/vehicles', { plate: '29-B1 123.45', description: 'Wave đỏ' })
    assert.equal(res.status, 201)
    assert.equal(res.body.plate, '29B112345')
    assert.equal(res.body.status, 'PENDING')
    assert.equal(res.body.roomCode, 'P101')
    const mine = await call('tenantA', 'get', '/api/me/vehicles')
    assert.equal(mine.body.length, 1)
  })

  test('biển số sai định dạng → 400; trùng với xe đang đăng ký → 409', async () => {
    assert.equal((await call('tenantA', 'post', '/api/me/vehicles', { plate: 'khong-phai' })).status, 400)
    await call('tenantA', 'post', '/api/me/vehicles', { plate: '29B112345' })
    const dup = await call('tenantA2', 'post', '/api/me/vehicles', { plate: '29 b1 12345' })
    assert.equal(dup.status, 409)
  })

  test('hai người khai cùng một biển số cùng lúc: chỉ một thành công', async () => {
    const results = await Promise.all(
      ['tenantA', 'tenantA2'].map((who) => call(who, 'post', '/api/me/vehicles', { plate: '30A99999' })),
    )
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409])
  })

  test('tự hủy xe của mình, không hủy được xe người khác', async () => {
    const mine = (await call('tenantA', 'post', '/api/me/vehicles', { plate: '29B112345' })).body
    assert.equal((await call('tenantA2', 'delete', `/api/me/vehicles/${mine.id}`)).status, 404)
    assert.equal((await call('tenantA', 'delete', `/api/me/vehicles/${mine.id}`)).status, 204)
    // Biển số được giải phóng, khai lại được
    assert.equal((await call('tenantA2', 'post', '/api/me/vehicles', { plate: '29B112345' })).status, 201)
  })

  test('người đã chuyển đi và quản lý không dùng được /api/me/vehicles', async () => {
    assert.equal((await call('formerA', 'post', '/api/me/vehicles', { plate: '29B112345' })).status, 403)
    assert.equal((await call('managerA', 'get', '/api/me/vehicles')).status, 403)
  })
})

describe('Quản lý duyệt xe', () => {
  test('ma trận quyền: quản lý tòa khác / người thuê không xem, không duyệt được', async () => {
    const v = (await call('tenantA', 'post', '/api/me/vehicles', { plate: '29B112345' })).body
    assert.equal((await call('managerB', 'get', `/api/vehicles?buildingId=${A.id}`)).status, 403)
    assert.equal((await call('managerB', 'post', `/api/vehicles/${v.id}/approve`)).status, 403)
    assert.equal((await call('tenantA', 'get', `/api/vehicles?buildingId=${A.id}`)).status, 403)
    assert.equal((await call('tenantA', 'post', `/api/vehicles/${v.id}/approve`)).status, 403)
    assert.equal((await call('admin', 'get', `/api/vehicles?buildingId=${A.id}`)).status, 200)
  })

  test('duyệt, từ chối, hủy theo đúng trạng thái; ghi audit', async () => {
    const v1 = (await call('tenantA', 'post', '/api/me/vehicles', { plate: '29B111111' })).body
    const v2 = (await call('tenantA', 'post', '/api/me/vehicles', { plate: '29B122222' })).body
    const list = await call('managerA', 'get', `/api/vehicles?buildingId=${A.id}`)
    assert.equal(list.body.items.length, 2)
    assert.equal(list.body.summary.PENDING, 2)
    assert.ok(list.body.items.every((v) => v.status === 'PENDING' && v.owner.fullName))
    assert.equal((await call('managerA', 'post', `/api/vehicles/${v1.id}/approve`)).body.status, 'APPROVED')
    assert.equal((await call('managerA', 'post', `/api/vehicles/${v1.id}/approve`)).status, 400, 'không duyệt 2 lần')
    const rejected = await call('managerA', 'post', `/api/vehicles/${v2.id}/reject`, { reason: 'Sai biển' })
    assert.equal(rejected.body.status, 'REJECTED')
    assert.equal((await call('managerA', 'post', `/api/vehicles/${v1.id}/deactivate`)).body.status, 'INACTIVE')
    const log = await prisma.auditLog.findFirst({ where: { action: 'VEHICLE_REJECTED' } })
    assert.equal(log.meta.reason, 'Sai biển')
  })

  test('quản lý nhập thẳng xe cho người ở → đã duyệt; không nhập cho người tòa khác / đã chuyển đi', async () => {
    const res = await call('managerA', 'post', '/api/vehicles', {
      memberId: await memberIdOf(users.tenantA),
      plate: '30A12345',
    })
    assert.equal(res.status, 201)
    assert.equal(res.body.status, 'APPROVED')
    const other = await createTenant(B, { roomCode: 'B1' })
    assert.equal(
      (await call('managerA', 'post', '/api/vehicles', { memberId: await memberIdOf(other), plate: '30A54321' }))
        .status,
      403,
    )
    const formerMember = await prisma.contractMember.findFirstOrThrow({ where: { userId: users.formerA.id } })
    assert.equal(
      (await call('managerA', 'post', '/api/vehicles', { memberId: formerMember.id, plate: '30A54321' })).status,
      400,
    )
  })
})

test('danh sách "Tất cả": xe chờ duyệt lên đầu, có phân trang', async () => {
  const approved = await call('managerA', 'post', '/api/vehicles', {
    memberId: await memberIdOf(users.tenantA),
    plate: '30A11111',
  })
  assert.equal(approved.status, 201)
  await call('tenantA2', 'post', '/api/me/vehicles', { plate: '30A22222' })
  const res = await call('managerA', 'get', `/api/vehicles?buildingId=${A.id}&pageSize=1`)
  assert.equal(res.body.items[0].status, 'PENDING')
  assert.equal(res.body.total, 2)
  assert.equal(res.body.totalPages, 2)
})
