import assert from 'node:assert/strict'
import { after, beforeEach, describe, test } from 'node:test'
import { outbox } from '../src/lib/mailer.js'
import { prisma, resetDb } from './helpers/db.js'
import { PASSWORD, createUser, loginAs, newClient } from './helpers/factory.js'

let user
beforeEach(async () => {
  await resetDb()
  outbox.length = 0
  user = await createUser()
  await prisma.user.update({ where: { id: user.id }, data: { email: 'nguoi.thue@mail.com' } })
})
after(() => prisma.$disconnect())

const forgot = (email, client = newClient()) => client.post('/api/auth/forgot-password').send({ email })
const reset = (token, newPassword = 'MatKhauMoi789') =>
  newClient().post('/api/auth/reset-password').send({ token, newPassword })
const tokenFromMail = (mail) => mail.text.match(/token=([\w-]+)/)[1]

describe('Quên mật khẩu', () => {
  test('email có và không có trong hệ thống: phản hồi giống hệt nhau, chỉ gửi mail khi có', async () => {
    const known = await forgot('Nguoi.Thue@Mail.com')
    const unknown = await forgot('khong.ton.tai@mail.com')
    assert.equal(known.status, 202)
    assert.equal(unknown.status, 202)
    assert.deepEqual(known.body, unknown.body)
    assert.equal(outbox.length, 1)
    assert.equal(outbox[0].to, 'nguoi.thue@mail.com')
    assert.match(outbox[0].text, /http:\/\/localhost:5173\/reset-password\?token=/)
    // DB chỉ lưu bản băm, không lưu token gốc
    const stored = await prisma.passwordResetToken.findFirst()
    assert.notEqual(stored.tokenHash, tokenFromMail(outbox[0]))
  })

  test('tài khoản bị khóa không nhận được mail', async () => {
    await prisma.user.update({ where: { id: user.id }, data: { isActive: false } })
    await forgot('nguoi.thue@mail.com')
    assert.equal(outbox.length, 0)
  })

  test('đặt lại thành công: mật khẩu cũ hỏng, mới dùng được, mọi phiên bị đăng xuất', async () => {
    const session = await loginAs(user)
    await forgot('nguoi.thue@mail.com')
    const res = await reset(tokenFromMail(outbox[0]))
    assert.equal(res.status, 204)
    assert.equal((await session.agent.post('/api/auth/refresh')).status, 401)
    const client = newClient()
    assert.equal((await client.post('/api/auth/login').send({ phone: user.phone, password: PASSWORD })).status, 401)
    assert.equal(
      (await client.post('/api/auth/login').send({ phone: user.phone, password: 'MatKhauMoi789' })).status,
      200,
    )
    assert.ok(await prisma.auditLog.findFirst({ where: { action: 'PASSWORD_RESET_BY_EMAIL', actorId: user.id } }))
  })

  test('link chỉ dùng một lần, kể cả gửi đồng thời', async () => {
    await forgot('nguoi.thue@mail.com')
    const token = tokenFromMail(outbox[0])
    const results = await Promise.all([reset(token, 'MatKhauMot111'), reset(token, 'MatKhauHai222')])
    assert.deepEqual(results.map((r) => r.status).sort(), [204, 400])
    assert.equal((await reset(token)).status, 400)
  })

  test('link hết hạn sau 30 phút; yêu cầu link mới làm link cũ mất hiệu lực', async () => {
    await forgot('nguoi.thue@mail.com')
    const first = tokenFromMail(outbox[0])
    await forgot('nguoi.thue@mail.com')
    const second = tokenFromMail(outbox[1])
    assert.equal((await reset(first)).status, 400, 'link cũ bị vô hiệu')
    await prisma.passwordResetToken.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } })
    const expired = await reset(second)
    assert.equal(expired.status, 400)
    assert.match(expired.body.error, /hết hạn/)
  })

  test('mật khẩu mới yếu hoặc token rác bị từ chối', async () => {
    await forgot('nguoi.thue@mail.com')
    assert.equal((await reset(tokenFromMail(outbox[0]), '123')).status, 400)
    assert.equal((await reset('x'.repeat(43))).status, 400)
  })

  test('chặn spam: quá 5 yêu cầu / giờ cho cùng email từ một IP', async () => {
    const client = newClient()
    let last
    for (let i = 0; i < 6; i++) last = await forgot('nguoi.thue@mail.com', client)
    assert.equal(last.status, 429)
    assert.equal(outbox.length, 5)
  })

  test('mở khóa tài khoản đang bị khóa tạm do nhập sai', async () => {
    await prisma.user.update({ where: { id: user.id }, data: { lockedUntil: new Date(Date.now() + 600_000) } })
    await forgot('nguoi.thue@mail.com')
    await reset(tokenFromMail(outbox[0]))
    const login = await newClient().post('/api/auth/login').send({ phone: user.phone, password: 'MatKhauMoi789' })
    assert.equal(login.status, 200)
  })
})
