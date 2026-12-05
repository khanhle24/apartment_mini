import assert from 'node:assert/strict'
import { after, beforeEach, describe, test } from 'node:test'
import { config } from '../src/config.js'
import { DEMO_ACCOUNTS, DEMO_ROLES } from '../src/modules/demo/demo.accounts.js'
import { resetDemo } from '../src/modules/demo/demo.service.js'
import { prisma, resetDb } from './helpers/db.js'
import { createUser, loginAs, newClient } from './helpers/factory.js'

const setDemo = (enabled) => {
  config.demo.enabled = enabled
}

beforeEach(async () => {
  setDemo(false)
  await resetDb()
})
after(async () => {
  setDemo(false)
  await prisma.$disconnect()
})

/** Bấm nút "Dùng thử" của một vai trò; trả về client + header đăng nhập */
async function demoLogin(role, client = newClient()) {
  const res = await client.post('/api/auth/demo-login').send({ role })
  return { res, client, auth: { Authorization: `Bearer ${res.body.accessToken}` } }
}

describe('Bản demo tắt (mặc định)', () => {
  test('không có nút dùng thử, route đăng nhập demo coi như không tồn tại', async () => {
    const client = newClient()
    assert.deepEqual((await client.get('/api/auth/demo')).body, { enabled: false })
    assert.equal((await client.post('/api/auth/demo-login').send({ role: 'MANAGER' })).status, 404)
  })

  test('không chặn thao tác thường, /auth/me báo demo = false', async () => {
    const user = await createUser()
    const session = await loginAs(user)
    const me = await session.agent.get('/api/auth/me').set(session.auth)
    assert.equal(me.body.demo, false)
    const res = await session.agent
      .post('/api/auth/change-password')
      .set(session.auth)
      .send({ currentPassword: 'SaiMatKhau1', newPassword: 'MatKhauMoi789' })
    assert.equal(res.status, 400) // tới được service (sai mật khẩu cũ), không bị chặn 403
  })

  test('lệnh làm mới dữ liệu demo từ chối chạy', async () => {
    await createUser()
    await assert.rejects(resetDemo(), /DEMO_MODE=true/)
    assert.equal(await prisma.user.count(), 1)
  })
})

describe('Bản demo bật', () => {
  beforeEach(() => setDemo(true))

  test('không bao giờ xóa DB có dữ liệu không phải demo', async () => {
    const real = await createUser()
    await assert.rejects(resetDemo(), /Từ chối xóa/)
    assert.ok(await prisma.user.findUnique({ where: { id: real.id } }))
  })

  test('không vào được tài khoản trùng SĐT demo khi DB không phải của bản demo', async () => {
    await createUser({ role: 'MANAGER' }).then((u) =>
      prisma.user.update({ where: { id: u.id }, data: { phone: DEMO_ACCOUNTS.MANAGER.phone } }),
    )
    const { res } = await demoLogin('MANAGER')
    assert.equal(res.status, 503)
    assert.equal(res.body.accessToken, undefined)
  })

  test('tạo dữ liệu demo đầy đủ, số tiền khớp; chạy lại nhiều lần vẫn được', async () => {
    await resetDemo()
    const first = await prisma.invoice.count()
    await resetDemo()
    assert.equal(await prisma.invoice.count(), first)
    assert.ok(first >= 16, 'có hóa đơn của 2 tháng')

    const invoices = await prisma.invoice.findMany({ include: { items: true } })
    for (const inv of invoices) {
      assert.equal(
        inv.items.reduce((sum, item) => sum + item.amount, 0),
        inv.total,
      )
      assert.ok(inv.paidAmount <= inv.total)
    }
    const statuses = new Set(invoices.map((i) => i.status))
    assert.ok(statuses.has('PAID'))
    assert.ok(statuses.has('PARTIAL'))
    assert.ok(statuses.has('UNPAID') || statuses.has('OVERDUE'))
    assert.equal(await prisma.payment.count({ where: { status: 'PENDING' } }), 1)
    assert.equal(await prisma.vehicle.count({ where: { status: 'PENDING' } }), 1)
    assert.ok((await prisma.ticket.count()) >= 3)
    assert.ok((await prisma.message.count()) >= 5)
  })

  test('nút dùng thử: danh sách vai trò không lộ SĐT; mỗi vai trò vào đúng tài khoản, không phải làm thủ tục lần đầu', async () => {
    await resetDemo()
    const info = await newClient().get('/api/auth/demo')
    assert.equal(info.body.enabled, true)
    assert.deepEqual(
      info.body.accounts.map((a) => a.role),
      DEMO_ROLES,
    )
    assert.doesNotMatch(JSON.stringify(info.body), /09\d{8}/)

    for (const role of DEMO_ROLES) {
      const { res, client, auth } = await demoLogin(role)
      assert.equal(res.status, 200)
      assert.match(res.headers['set-cookie'].join(';'), /cc_refresh=/)
      const me = await client.get('/api/auth/me').set(auth)
      assert.equal(me.body.user.role, role)
      assert.equal(me.body.user.phone, DEMO_ACCOUNTS[role].phone)
      assert.equal(me.body.user.mustChangePassword, false)
      assert.ok(me.body.user.privacyAcceptedAt)
      assert.equal(me.body.demo, true)
      if (role === 'TENANT') assert.equal(me.body.residency.roomCode, 'P201')
    }
    assert.equal(await prisma.auditLog.count({ where: { action: 'AUTH_DEMO_LOGIN' } }), DEMO_ROLES.length)
  })

  test('vai trò không hợp lệ bị từ chối; chưa có dữ liệu demo thì báo thử lại sau', async () => {
    assert.equal((await demoLogin('SUPERADMIN')).res.status, 400)
    assert.equal((await demoLogin('MANAGER')).res.status, 503)
  })

  test('chặn đổi mật khẩu, sửa tài khoản, tải tệp (kể cả viết hoa đường dẫn)', async () => {
    await resetDemo()
    const manager = await demoLogin('MANAGER')
    const admin = await demoLogin('ADMIN')
    const tenant = await demoLogin('TENANT')
    const other = await prisma.user.findFirst({ where: { role: 'TENANT', phone: { not: DEMO_ACCOUNTS.TENANT.phone } } })
    const managerId = (await prisma.user.findUnique({ where: { phone: DEMO_ACCOUNTS.MANAGER.phone } })).id

    const blocked = [
      tenant.client
        .post('/api/auth/change-password')
        .set(tenant.auth)
        .send({ currentPassword: 'x', newPassword: 'MatKhauMoi789' }),
      newClient().post('/api/auth/forgot-password').send({ email: 'a@b.vn' }),
      newClient()
        .post('/api/auth/reset-password')
        .send({ token: 'x'.repeat(30), newPassword: 'MatKhauMoi789' }),
      tenant.client.patch('/api/users/me').set(tenant.auth).send({ fullName: 'Đổi tên' }),
      manager.client.post(`/api/users/${other.id}/reset-password`).set(manager.auth),
      admin.client.post('/api/managers').set(admin.auth).send({ fullName: 'Quản lý mới', phone: '0912345678' }),
      admin.client.patch(`/api/managers/${managerId}`).set(admin.auth).send({ isActive: false }),
      tenant.client.post('/api/media').set(tenant.auth).attach('file', Buffer.from('x'), 'a.jpg'),
      tenant.client.post('/api/Media/').set(tenant.auth).attach('file', Buffer.from('x'), 'a.jpg'),
    ]
    for (const res of await Promise.all(blocked)) {
      assert.equal(res.status, 403, `${res.req.method} ${res.req.path} phải bị chặn`)
      assert.match(res.body.error ?? res.body.message ?? '', /Bản demo/)
    }
    // Tài khoản demo vẫn nguyên
    const managerUser = await prisma.user.findUnique({ where: { id: managerId } })
    assert.equal(managerUser.isActive, true)
    assert.equal(await prisma.mediaFile.count(), 0)
  })

  test('các thao tác nghiệp vụ khác vẫn dùng được', async () => {
    await resetDemo()
    const tenant = await demoLogin('TENANT')
    const invoices = await tenant.client.get('/api/me/invoices').set(tenant.auth)
    assert.equal(invoices.status, 200)
    const manager = await demoLogin('MANAGER')
    const vehicle = await prisma.vehicle.findFirst({ where: { status: 'PENDING' } })
    const res = await manager.client.post(`/api/vehicles/${vehicle.id}/approve`).set(manager.auth)
    assert.equal(res.status, 200)
  })
})
