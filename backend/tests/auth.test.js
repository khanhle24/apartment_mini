import assert from 'node:assert/strict'
import { after, beforeEach, describe, test } from 'node:test'
import { prisma, resetDb } from './helpers/db.js'
import { PASSWORD, createUser, loginAs, newClient } from './helpers/factory.js'

beforeEach(resetDb)
after(() => prisma.$disconnect())

const refreshCookie = (res) => res.headers['set-cookie']?.find((c) => c.startsWith('cc_refresh=')) ?? ''

describe('Đăng nhập', () => {
  test('đúng mật khẩu: trả access token, đặt cookie refresh an toàn, ghi audit', async () => {
    const user = await createUser()
    const res = await newClient().post('/api/auth/login').send({ phone: user.phone, password: PASSWORD })
    assert.equal(res.status, 200)
    assert.ok(res.body.accessToken)
    const cookie = refreshCookie(res)
    assert.match(cookie, /HttpOnly/i)
    assert.match(cookie, /SameSite=Strict/i)
    assert.match(cookie, /Path=\/api\/auth/i)
    const log = await prisma.auditLog.findFirst({ where: { action: 'AUTH_LOGIN', actorId: user.id } })
    assert.ok(log, 'phải có audit AUTH_LOGIN')
  })

  test('chấp nhận SĐT dạng +84 và có dấu cách', async () => {
    const user = await createUser()
    const phone = `+84 ${user.phone.slice(1, 4)} ${user.phone.slice(4)}`
    const res = await newClient().post('/api/auth/login').send({ phone, password: PASSWORD })
    assert.equal(res.status, 200)
  })

  test('sai mật khẩu và SĐT không tồn tại trả cùng một thông báo', async () => {
    const user = await createUser()
    const client = newClient()
    const wrong = await client.post('/api/auth/login').send({ phone: user.phone, password: 'Sai123456' })
    const unknown = await client.post('/api/auth/login').send({ phone: '0999999999', password: 'Sai123456' })
    assert.equal(wrong.status, 401)
    assert.equal(unknown.status, 401)
    assert.equal(wrong.body.error, unknown.body.error)
  })

  test('sai 5 lần liên tiếp thì khóa tạm, kể cả nhập đúng mật khẩu sau đó', async () => {
    const user = await createUser()
    const client = newClient()
    for (let i = 1; i <= 5; i++) {
      const res = await client.post('/api/auth/login').send({ phone: user.phone, password: 'Sai123456' })
      assert.equal(res.status, 401, `lần ${i}`)
    }
    const correct = await client.post('/api/auth/login').send({ phone: user.phone, password: PASSWORD })
    assert.equal(correct.status, 429)
    // Khóa theo tài khoản: đổi sang mạng khác (bộ đếm IP mới) vẫn bị chặn
    const otherNetwork = await newClient().post('/api/auth/login').send({ phone: user.phone, password: PASSWORD })
    assert.equal(otherNetwork.status, 429)
    const locked = await prisma.user.findUnique({ where: { id: user.id } })
    assert.ok(locked.lockedUntil > new Date())
    assert.ok(await prisma.auditLog.findFirst({ where: { action: 'AUTH_ACCOUNT_LOCKED', actorId: user.id } }))
  })

  test('đăng nhập đúng thì xóa bộ đếm sai', async () => {
    const user = await createUser()
    const client = newClient()
    await client.post('/api/auth/login').send({ phone: user.phone, password: 'Sai123456' })
    await client.post('/api/auth/login').send({ phone: user.phone, password: PASSWORD })
    const fresh = await prisma.user.findUnique({ where: { id: user.id } })
    assert.equal(fresh.failedLoginCount, 0)
  })

  test('cả tòa dùng chung Wi-Fi: 30 người đăng nhập đúng liên tiếp từ một IP đều thành công', async () => {
    const client = newClient()
    for (let i = 0; i < 30; i++) {
      const user = await createUser()
      const res = await client.post('/api/auth/login').send({ phone: user.phone, password: PASSWORD })
      assert.equal(res.status, 200, `người thứ ${i + 1}`)
    }
  })

  test('một người nhập sai không làm khóa người khác cùng Wi-Fi', async () => {
    const client = newClient()
    const careless = await createUser()
    const neighbor = await createUser()
    for (let i = 0; i < 6; i++) {
      await client.post('/api/auth/login').send({ phone: careless.phone, password: 'Sai123456' })
    }
    const res = await client.post('/api/auth/login').send({ phone: neighbor.phone, password: PASSWORD })
    assert.equal(res.status, 200)
  })

  test('không dò được SĐT nào có tài khoản: SĐT lạ cũng bị chặn với cùng thông báo', async () => {
    const real = await createUser()
    const lockedRes = []
    const unknownRes = []
    const client = newClient()
    for (let i = 0; i < 6; i++) {
      lockedRes.push(await client.post('/api/auth/login').send({ phone: real.phone, password: 'Sai123456' }))
      unknownRes.push(await client.post('/api/auth/login').send({ phone: '0987654321', password: 'Sai123456' }))
    }
    assert.deepEqual(
      lockedRes.map((r) => r.status),
      unknownRes.map((r) => r.status),
    )
    assert.equal(lockedRes.at(-1).status, 429)
    assert.equal(lockedRes.at(-1).body.error, unknownRes.at(-1).body.error)
  })

  test('gửi song song nhiều lần sai vẫn bị khóa (đếm nguyên tử)', async () => {
    const user = await createUser()
    const client = newClient()
    await Promise.all(
      Array.from({ length: 5 }, () =>
        client.post('/api/auth/login').send({ phone: user.phone, password: 'Sai123456' }),
      ),
    )
    const after = await prisma.user.findUnique({ where: { id: user.id } })
    assert.ok(after.lockedUntil > new Date(), 'tài khoản phải bị khóa sau 5 lần sai song song')
  })

  test('một IP dò hàng loạt SĐT: quá 50 lần sai trong 15 phút bị chặn', async () => {
    const client = newClient()
    let last
    for (let i = 0; i < 51; i++) {
      last = await client
        .post('/api/auth/login')
        .send({ phone: `0911${String(i).padStart(6, '0')}`, password: 'Sai123456' })
    }
    assert.equal(last.status, 429)
  })

  test('tài khoản bị vô hiệu hóa không đăng nhập được', async () => {
    const user = await createUser({ isActive: false })
    const res = await newClient().post('/api/auth/login').send({ phone: user.phone, password: PASSWORD })
    assert.equal(res.status, 401)
  })

  test('/me không lộ passwordHash', async () => {
    const user = await createUser()
    const { agent, auth } = await loginAs(user)
    const me = await agent.get('/api/auth/me').set(auth)
    assert.equal(me.status, 200)
    assert.equal(me.body.user.passwordHash, undefined)
    assert.equal(JSON.stringify(me.body).includes('passwordHash'), false)
  })
})

describe('Refresh token', () => {
  test('xoay vòng: token mới dùng được, token cũ bị thu hồi', async () => {
    const user = await createUser()
    const { agent } = await loginAs(user)
    const first = await agent.post('/api/auth/refresh')
    assert.equal(first.status, 200)
    assert.ok(first.body.accessToken)
    const tokens = await prisma.refreshToken.findMany({ where: { userId: user.id }, orderBy: { id: 'asc' } })
    assert.equal(tokens.length, 2)
    assert.ok(tokens[0].revokedAt)
    assert.equal(tokens[0].replacedById, tokens[1].id)
    assert.equal(tokens[0].familyId, tokens[1].familyId)
  })

  test('dùng lại token đã thu hồi (quá thời gian ân hạn) => thu hồi MỌI phiên', async () => {
    const user = await createUser()
    const { agent, refreshCookie: original } = await loginAs(user)
    // Làm mới để token gốc bị thu hồi
    assert.equal((await agent.post('/api/auth/refresh')).status, 200)
    // Một thiết bị khác đang đăng nhập
    await loginAs(user)
    // Đẩy thời điểm thu hồi ra ngoài thời gian ân hạn
    await prisma.refreshToken.updateMany({
      where: { userId: user.id, revokedAt: { not: null } },
      data: { revokedAt: new Date(Date.now() - 60_000) },
    })
    const attacker = newClient()
    const reuse = await attacker.post('/api/auth/refresh').set('Cookie', original)
    assert.equal(reuse.status, 401)
    const active = await prisma.refreshToken.count({ where: { userId: user.id, revokedAt: null } })
    assert.equal(active, 0, 'mọi phiên phải bị thu hồi')
    assert.ok(await prisma.auditLog.findFirst({ where: { action: 'AUTH_REFRESH_REUSE', actorId: user.id } }))
  })

  test('hai tab làm mới gần như cùng lúc (trong thời gian ân hạn) không bị đăng xuất', async () => {
    const user = await createUser()
    const { agent, refreshCookie: original } = await loginAs(user)
    assert.equal((await agent.post('/api/auth/refresh')).status, 200)
    const secondTab = await newClient().post('/api/auth/refresh').set('Cookie', original)
    assert.equal(secondTab.status, 200)
    assert.equal(await prisma.auditLog.count({ where: { action: 'AUTH_REFRESH_REUSE' } }), 0)
  })

  test('đăng xuất thu hồi token của thiết bị, làm mới sau đó thất bại', async () => {
    const user = await createUser()
    const { agent } = await loginAs(user)
    assert.equal((await agent.post('/api/auth/logout')).status, 204)
    assert.equal((await agent.post('/api/auth/refresh')).status, 401)
  })

  test('không có cookie thì 401', async () => {
    assert.equal((await newClient().post('/api/auth/refresh')).status, 401)
  })
})

describe('Bước đầu: quyền riêng tư và đổi mật khẩu', () => {
  test('chưa đồng ý quyền riêng tư / chưa đổi mật khẩu tạm thì bị chặn API nghiệp vụ', async () => {
    const user = await createUser({ onboarded: false })
    const { agent, auth } = await loginAs(user)

    let res = await agent.get('/api/buildings').set(auth)
    assert.equal(res.status, 403)
    assert.match(res.body.error, /quyền riêng tư/)

    assert.equal((await agent.post('/api/auth/accept-privacy').set(auth)).status, 204)
    res = await agent.get('/api/buildings').set(auth)
    assert.equal(res.status, 403)
    assert.match(res.body.error, /đổi mật khẩu/)

    const changed = await agent
      .post('/api/auth/change-password')
      .set(auth)
      .send({ currentPassword: PASSWORD, newPassword: 'MatKhauMoi456' })
    assert.equal(changed.status, 200)
    res = await agent.get('/api/buildings').set({ Authorization: `Bearer ${changed.body.accessToken}` })
    assert.equal(res.status, 200)
  })

  test('đổi mật khẩu thu hồi phiên ở thiết bị khác', async () => {
    const user = await createUser()
    const deviceA = await loginAs(user)
    const deviceB = await loginAs(user)
    await deviceA.agent
      .post('/api/auth/change-password')
      .set(deviceA.auth)
      .send({ currentPassword: PASSWORD, newPassword: 'MatKhauMoi456' })
    assert.equal((await deviceB.agent.post('/api/auth/refresh')).status, 401)
  })

  test('thiết bị cũ làm mới sau khi đổi mật khẩu KHÔNG làm mất phiên mới, không báo động giả', async () => {
    const user = await createUser()
    const deviceA = await loginAs(user)
    const deviceB = await loginAs(user)
    const changed = await deviceA.agent
      .post('/api/auth/change-password')
      .set(deviceA.auth)
      .send({ currentPassword: PASSWORD, newPassword: 'MatKhauMoi456' })
    assert.equal(changed.status, 200)
    // Đẩy thời điểm thu hồi ra ngoài thời gian ân hạn
    await prisma.refreshToken.updateMany({
      where: { userId: user.id, revokedAt: { not: null } },
      data: { revokedAt: new Date(Date.now() - 60_000) },
    })
    assert.equal((await deviceB.agent.post('/api/auth/refresh')).status, 401)
    assert.equal((await deviceA.agent.post('/api/auth/refresh')).status, 200, 'phiên mới của A vẫn dùng được')
    assert.equal(await prisma.auditLog.count({ where: { action: 'AUTH_REFRESH_REUSE' } }), 0)
  })

  test('làm mới bằng token đã đăng xuất không thu hồi phiên ở thiết bị khác', async () => {
    const user = await createUser()
    const deviceA = await loginAs(user)
    const deviceB = await loginAs(user)
    await deviceA.agent.post('/api/auth/logout')
    const replay = await newClient().post('/api/auth/refresh').set('Cookie', deviceA.refreshCookie)
    assert.equal(replay.status, 401)
    assert.equal((await deviceB.agent.post('/api/auth/refresh')).status, 200)
  })

  test('mật khẩu mới yếu bị từ chối', async () => {
    const user = await createUser()
    const { agent, auth } = await loginAs(user)
    for (const weak of ['ngan1', 'chiCoChuThoi', '12345678']) {
      const res = await agent
        .post('/api/auth/change-password')
        .set(auth)
        .send({ currentPassword: PASSWORD, newPassword: weak })
      assert.equal(res.status, 400, weak)
    }
  })
})
