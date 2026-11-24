import assert from 'node:assert/strict'
import { after, beforeEach, describe, test } from 'node:test'
import { generateTempPassword } from '../src/lib/password.js'
import { prisma, resetDb } from './helpers/db.js'
import {
  PASSWORD,
  createBuilding,
  createManager,
  createTenant,
  createUser,
  loginAs,
  newClient,
} from './helpers/factory.js'

let A, B, as, users
beforeEach(async () => {
  await resetDb()
  A = await createBuilding('Tòa A')
  B = await createBuilding('Tòa B')
  users = {
    admin: await createUser({ role: 'ADMIN' }),
    admin2: await createUser({ role: 'ADMIN' }),
    managerA: await createManager(A),
    managerB: await createManager(B),
    tenantA: await createTenant(A, { roomCode: 'P101' }),
    tenantA2: await createTenant(A, { roomCode: 'P102' }),
    formerA: await createTenant(A, { roomCode: 'P103', status: 'LEFT' }),
    tenantB: await createTenant(B, { roomCode: 'P101' }),
  }
  as = {}
  for (const key of ['admin', 'managerA', 'managerB', 'tenantA']) as[key] = await loginAs(users[key])
})
after(() => prisma.$disconnect())

const call = (who, method, url, body) => as[who].agent[method](url).set(as[who].auth).send(body)

test('mật khẩu tạm đủ chính sách và dễ đọc', () => {
  for (let i = 0; i < 200; i++) {
    const p = generateTempPassword()
    assert.match(p, /^[A-Z][a-z]{3}-[2-9]{4}$/)
    assert.doesNotMatch(p, /[0O1lI]/)
  }
})

describe('Quản lý tài khoản quản lý (chỉ admin)', () => {
  test('ma trận quyền', async () => {
    for (const [who, status] of [
      ['admin', 200],
      ['managerA', 403],
      ['tenantA', 403],
    ]) {
      assert.equal((await call(who, 'get', '/api/managers')).status, status, `GET ${who}`)
      const created = await call(who, 'post', '/api/managers', {
        fullName: 'Quản lý mới',
        phone: `0977${String(Math.random()).slice(2, 8)}`,
        buildingIds: [A.id],
      })
      assert.equal(created.status, status === 200 ? 201 : 403, `POST ${who}`)
      const patched = await call(who, 'patch', `/api/managers/${users.managerB.id}`, { fullName: 'Đổi tên' })
      assert.equal(patched.status, status, `PATCH ${who}`)
    }
  })

  test('tạo quản lý: trả mật khẩu tạm một lần, đăng nhập được và bị bắt đổi', async () => {
    const res = await call('admin', 'post', '/api/managers', {
      fullName: 'Chị Lan',
      phone: '+84 912 000 111',
      email: 'Lan@Example.com',
      buildingIds: [A.id],
    })
    assert.equal(res.status, 201)
    assert.equal(res.body.manager.phone, '0912000111')
    assert.equal(res.body.manager.email, 'lan@example.com')
    assert.deepEqual(res.body.manager.buildings, [{ id: A.id, name: 'Tòa A' }])
    assert.equal(res.body.manager.passwordHash, undefined)

    const login = await newClient()
      .post('/api/auth/login')
      .send({ phone: '0912000111', password: res.body.tempPassword })
    assert.equal(login.status, 200)
    const me = await newClient().get('/api/auth/me').set('Authorization', `Bearer ${login.body.accessToken}`)
    assert.equal(me.body.user.mustChangePassword, true)
    assert.ok(await prisma.auditLog.findFirst({ where: { action: 'MANAGER_CREATED' } }))
  })

  test('báo lỗi rõ: SĐT trùng, tòa không tồn tại, thiếu tòa', async () => {
    const dup = await call('admin', 'post', '/api/managers', {
      fullName: 'Trùng',
      phone: users.tenantA.phone,
      buildingIds: [A.id],
    })
    assert.equal(dup.status, 409)
    assert.match(dup.body.error, /Số điện thoại/)
    const ghost = await call('admin', 'post', '/api/managers', {
      fullName: 'Ma',
      phone: '0912999888',
      buildingIds: [99999],
    })
    assert.equal(ghost.status, 400)
    const none = await call('admin', 'post', '/api/managers', {
      fullName: 'Ko tòa',
      phone: '0912999887',
      buildingIds: [],
    })
    assert.equal(none.status, 400)
  })

  test('khóa tài khoản quản lý: đăng xuất ngay, không đăng nhập lại được', async () => {
    const res = await call('admin', 'patch', `/api/managers/${users.managerA.id}`, { isActive: false })
    assert.equal(res.status, 200)
    assert.equal((await as.managerA.agent.post('/api/auth/refresh')).status, 401)
    assert.equal((await as.managerA.agent.get('/api/buildings').set(as.managerA.auth)).status, 401)
    const login = await newClient().post('/api/auth/login').send({ phone: users.managerA.phone, password: PASSWORD })
    assert.equal(login.status, 401)
  })

  test('đổi tòa phụ trách: quản lý chỉ còn thấy tòa mới', async () => {
    await call('admin', 'patch', `/api/managers/${users.managerA.id}`, { buildingIds: [B.id] })
    const list = await call('managerA', 'get', '/api/buildings')
    assert.deepEqual(
      list.body.map((b) => b.name),
      ['Tòa B'],
    )
  })

  test('không sửa được người không phải quản lý qua route này', async () => {
    assert.equal(
      (await call('admin', 'patch', `/api/managers/${users.tenantA.id}`, { fullName: 'Tên mới' })).status,
      404,
    )
  })
})

describe('Đặt lại mật khẩu cho người khác', () => {
  const cases = [
    ['admin', 'managerA', 200],
    ['admin', 'tenantB', 200],
    ['admin', 'admin2', 403],
    ['admin', 'admin', 400],
    ['managerA', 'tenantA', 200],
    ['managerA', 'formerA', 200],
    ['managerA', 'tenantB', 403],
    ['managerA', 'managerB', 403],
    ['managerB', 'tenantA', 403],
    ['tenantA', 'tenantA2', 403],
  ]
  for (const [who, target, status] of cases) {
    test(`${who} → ${target}: ${status}`, async () => {
      const res = await call(who, 'post', `/api/users/${users[target].id}/reset-password`)
      assert.equal(res.status, status)
    })
  }

  test('sau khi đặt lại: mật khẩu cũ hỏng, mật khẩu tạm dùng được, phiên cũ bị đăng xuất', async () => {
    const victim = await loginAs(users.tenantA2)
    const res = await call('managerA', 'post', `/api/users/${users.tenantA2.id}/reset-password`)
    assert.ok(res.body.tempPassword)
    assert.equal((await victim.agent.post('/api/auth/refresh')).status, 401)
    const client = newClient()
    assert.equal(
      (await client.post('/api/auth/login').send({ phone: users.tenantA2.phone, password: PASSWORD })).status,
      401,
    )
    assert.equal(
      (await client.post('/api/auth/login').send({ phone: users.tenantA2.phone, password: res.body.tempPassword }))
        .status,
      200,
    )
    const log = await prisma.auditLog.findFirst({ where: { action: 'PASSWORD_RESET_BY_STAFF' } })
    assert.equal(log.actorId, users.managerA.id)
    assert.equal(JSON.stringify(log).includes(res.body.tempPassword), false, 'không ghi mật khẩu vào audit')
  })

  test('id không tồn tại → 404', async () => {
    assert.equal((await call('admin', 'post', '/api/users/999999/reset-password')).status, 404)
  })
})

describe('Tự sửa hồ sơ', () => {
  test('sửa họ tên và email (chuẩn hóa chữ thường)', async () => {
    const res = await call('tenantA', 'patch', '/api/users/me', {
      fullName: 'Nguyễn Văn A',
      email: 'A@Mail.com',
      currentPassword: PASSWORD,
    })
    assert.equal(res.status, 200)
    assert.equal(res.body.fullName, 'Nguyễn Văn A')
    assert.equal(res.body.email, 'a@mail.com')
  })

  test('xóa email bằng chuỗi rỗng', async () => {
    await call('tenantA', 'patch', '/api/users/me', { email: 'x@mail.com', currentPassword: PASSWORD })
    const res = await call('tenantA', 'patch', '/api/users/me', { email: '', currentPassword: PASSWORD })
    assert.equal(res.body.email, null)
  })

  test('không tự đổi được SĐT', async () => {
    const res = await call('tenantA', 'patch', '/api/users/me', { phone: '0911111111' })
    assert.equal(res.status, 400)
    const fresh = await prisma.user.findUnique({ where: { id: users.tenantA.id } })
    assert.equal(fresh.phone, users.tenantA.phone)
  })

  test('email đã có người dùng → 409', async () => {
    await call('managerA', 'patch', '/api/users/me', { email: 'trung@mail.com', currentPassword: PASSWORD })
    const res = await call('tenantA', 'patch', '/api/users/me', { email: 'trung@mail.com', currentPassword: PASSWORD })
    assert.equal(res.status, 409)
  })

  test('email sai định dạng → 400', async () => {
    assert.equal((await call('tenantA', 'patch', '/api/users/me', { email: 'khong-phai-email' })).status, 400)
  })

  test('đổi email phải nhập đúng mật khẩu hiện tại; không đổi email thì không cần', async () => {
    const before = (await prisma.user.findUniqueOrThrow({ where: { id: users.tenantA.id } })).email
    for (const body of [{ email: 'moi@mail.com' }, { email: 'moi@mail.com', currentPassword: 'sai-mat-khau' }]) {
      assert.equal((await call('tenantA', 'patch', '/api/users/me', body)).status, 400)
    }
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: users.tenantA.id } })).email, before)
    // Giữ nguyên email (frontend luôn gửi kèm) và chỉ sửa họ tên: không cần mật khẩu
    assert.equal(
      (await call('tenantA', 'patch', '/api/users/me', { fullName: 'Tên Mới', email: before ?? '' })).status,
      200,
    )
  })
})

describe('Người thuê đã chuyển sang tòa khác', () => {
  /** Đưa người thuê cũ của tòa A (đã chuyển đi) vào ở một phòng tòa B */
  async function moveToB(user) {
    const room = await prisma.room.create({ data: { buildingId: B.id, code: 'B201', status: 'OCCUPIED' } })
    const contract = await prisma.contract.create({
      data: { buildingId: B.id, roomId: room.id, representativeId: user.id, rent: 1, startDate: new Date() },
    })
    await prisma.contractMember.create({ data: { contractId: contract.id, userId: user.id, joinedOn: new Date() } })
  }

  test('quản lý tòa cũ (A) không còn đặt lại mật khẩu được; quản lý tòa mới (B) thì được', async () => {
    await moveToB(users.formerA)
    assert.equal((await call('managerA', 'post', `/api/users/${users.formerA.id}/reset-password`)).status, 403)
    assert.equal((await call('managerB', 'post', `/api/users/${users.formerA.id}/reset-password`)).status, 200)
  })

  test('đã rời cả hai tòa: chỉ quản lý của tòa ở gần nhất có quyền', async () => {
    await moveToB(users.formerA)
    await prisma.contractMember.updateMany({
      where: { userId: users.formerA.id, status: 'ACTIVE' },
      data: { status: 'LEFT', leftOn: new Date(Date.UTC(2027, 0, 1)) },
    })
    assert.equal((await call('managerA', 'post', `/api/users/${users.formerA.id}/reset-password`)).status, 403)
    assert.equal((await call('managerB', 'post', `/api/users/${users.formerA.id}/reset-password`)).status, 200)
  })

  test('chưa từng ở tòa nào: quản lý không có quyền, admin thì có', async () => {
    const stranger = await createUser({ role: 'TENANT' })
    assert.equal((await call('managerA', 'post', `/api/users/${stranger.id}/reset-password`)).status, 403)
    assert.equal((await call('admin', 'post', `/api/users/${stranger.id}/reset-password`)).status, 200)
  })
})
