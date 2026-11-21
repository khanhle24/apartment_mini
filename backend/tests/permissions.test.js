// MA TRẬN QUYỀN — mẫu bắt buộc cho mọi module mới (xem CLAUDE.md).
// Mỗi route phải chứng minh: đúng người thì được, người tòa/phòng khác và người đã chuyển đi thì không.
import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { prisma, resetDb } from './helpers/db.js'
import { createBuilding, createManager, createTenant, createUser, loginAs, newClient } from './helpers/factory.js'

let A, B
const as = {} // vai trò -> { agent, auth }

before(async () => {
  await resetDb()
  A = await createBuilding('Tòa A')
  B = await createBuilding('Tòa B')
  as.admin = await loginAs(await createUser({ role: 'ADMIN' }))
  as.managerA = await loginAs(await createManager(A))
  as.managerB = await loginAs(await createManager(B))
  as.tenantA = await loginAs(await createTenant(A, { roomCode: 'P101' }))
  as.leavingA = await loginAs(await createTenant(A, { roomCode: 'P102', status: 'LEAVING' }))
  as.formerA = await loginAs(await createTenant(A, { roomCode: 'P103', status: 'LEFT' }))
})
after(() => prisma.$disconnect())

const get = (who, url) => as[who].agent.get(url).set(as[who].auth)
const patch = (who, url, body) => as[who].agent.patch(url).set(as[who].auth).send(body)
const post = (who, url, body) => as[who].agent.post(url).set(as[who].auth).send(body)

describe('Không đăng nhập', () => {
  test('mọi API nghiệp vụ trả 401', async () => {
    const client = newClient()
    assert.equal((await client.get('/api/buildings')).status, 401)
    assert.equal((await client.get(`/api/buildings/${A.id}`)).status, 401)
    assert.equal((await client.get('/api/buildings').set('Authorization', 'Bearer token-gia')).status, 401)
  })
})

describe('GET /api/buildings — chỉ thấy tòa trong phạm vi', () => {
  const cases = [
    ['admin', ['Tòa A', 'Tòa B']],
    ['managerA', ['Tòa A']],
    ['managerB', ['Tòa B']],
    ['tenantA', ['Tòa A']],
    ['leavingA', ['Tòa A']],
    ['formerA', []],
  ]
  for (const [who, expected] of cases) {
    test(who, async () => {
      const res = await get(who, '/api/buildings')
      assert.equal(res.status, 200)
      assert.deepEqual(res.body.map((b) => b.name).sort(), expected)
    })
  }
})

describe('GET /api/buildings/:id — chặn xem tòa khác (IDOR)', () => {
  const cases = [
    ['admin', 'B', 200],
    ['managerA', 'A', 200],
    ['managerA', 'B', 403],
    ['tenantA', 'A', 200],
    ['tenantA', 'B', 403],
    ['formerA', 'A', 403],
  ]
  for (const [who, target, status] of cases) {
    test(`${who} xem tòa ${target} → ${status}`, async () => {
      const id = target === 'A' ? A.id : B.id
      assert.equal((await get(who, `/api/buildings/${id}`)).status, status)
    })
  }
})

describe('PATCH /api/buildings/:id — chỉ admin hoặc quản lý của tòa', () => {
  const cases = [
    ['admin', 'A', 200],
    ['managerA', 'A', 200],
    ['managerA', 'B', 403],
    ['tenantA', 'A', 403],
    ['formerA', 'A', 403],
  ]
  for (const [who, target, status] of cases) {
    test(`${who} sửa tòa ${target} → ${status}`, async () => {
      const id = target === 'A' ? A.id : B.id
      assert.equal((await patch(who, `/api/buildings/${id}`, { invoiceDueDay: 15 })).status, status)
    })
  }

  test('ghi audit khi sửa', async () => {
    assert.ok(await prisma.auditLog.findFirst({ where: { action: 'BUILDING_UPDATED', buildingId: A.id } }))
  })
})

describe('POST /api/buildings — chỉ admin', () => {
  for (const [who, status] of [
    ['admin', 201],
    ['managerA', 403],
    ['tenantA', 403],
  ]) {
    test(`${who} → ${status}`, async () => {
      assert.equal((await post(who, '/api/buildings', { name: `Tòa mới ${who}` })).status, status)
    })
  }

  test('dữ liệu sai bị từ chối 400', async () => {
    assert.equal((await post('admin', '/api/buildings', { name: '' })).status, 400)
    assert.equal((await post('admin', '/api/buildings', { name: 'X', invoiceDueDay: 40 })).status, 400)
  })
})
