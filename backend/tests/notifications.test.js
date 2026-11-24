import assert from 'node:assert/strict'
import http from 'node:http'
import { after, beforeEach, describe, test } from 'node:test'
import { io as connect } from 'socket.io-client'
import { config } from '../src/config.js'
import { createApp } from '../src/app.js'
import { initRealtime, closeRealtime, emitToUser } from '../src/lib/realtime.js'
import { vnToday } from '../src/lib/time.js'
import { remindDueSoon } from '../src/modules/billing/overdue.service.js'
import { dispatchPending } from '../src/modules/notifications/dispatcher.js'
import { isAllowedEndpoint, sendPush } from '../src/modules/notifications/push.service.js'
import { prisma, resetDb } from './helpers/db.js'
import { createBuilding, createManager, createTenant, createUser, loginAs } from './helpers/factory.js'

const FCM = 'https://fcm.googleapis.com/fcm/send/abc123'
const keys = {
  p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
  auth: 'tBHItJI5svbpez7KI4CCXg',
}

let A, B, users, as
const call = (who, method, url, body) => as[who].agent[method](url).set(as[who].auth).send(body)

beforeEach(async () => {
  await resetDb()
  A = await createBuilding('Tòa A')
  B = await createBuilding('Tòa B')
  users = {
    admin: await createUser({ role: 'ADMIN' }),
    managerA: await createManager(A),
    managerB: await createManager(B),
    tenantA: await createTenant(A, { roomCode: 'P101' }),
    mateA: await createTenant(A, { roomCode: 'P102' }),
    tenantB: await createTenant(B, { roomCode: 'P201' }),
    former: await createTenant(A, { roomCode: 'P103', status: 'LEFT' }),
  }
  as = {}
  for (const key of Object.keys(users)) as[key] = await loginAs(users[key])
})

const notif = (userId, extra = {}) =>
  prisma.notification.create({ data: { userId, type: 'TEST', title: 'Có hóa đơn mới', link: '/invoices/1', ...extra } })

describe('Thông báo của tôi', () => {
  test('chỉ thấy, đếm và đọc thông báo của chính mình; không đọc được của người khác', async () => {
    const mine = await notif(users.tenantA.id)
    const theirs = await notif(users.tenantB.id)
    await notif(users.tenantA.id, { readAt: new Date() })

    const list = await call('tenantA', 'get', '/api/notifications')
    assert.equal(list.status, 200)
    assert.ok(list.body.items.some((n) => n.id === mine.id))
    assert.equal(list.body.total, 2)
    assert.ok(list.body.items.every((n) => n.id !== theirs.id))
    assert.equal((await call('tenantA', 'get', '/api/notifications/unread-count')).body.count, 1)
    assert.equal((await call('tenantA', 'get', '/api/notifications?unread=true')).body.total, 1)

    // Đọc của người khác: 404 như không tồn tại, và không bị đánh dấu
    assert.equal((await call('tenantA', 'post', `/api/notifications/${theirs.id}/read`)).status, 404)
    assert.equal((await prisma.notification.findUniqueOrThrow({ where: { id: theirs.id } })).readAt, null)

    assert.equal((await call('tenantA', 'post', `/api/notifications/${mine.id}/read`)).status, 204)
    assert.equal((await call('tenantA', 'post', `/api/notifications/${mine.id}/read`)).status, 204, 'đọc lại vẫn ổn')
    assert.equal((await call('tenantA', 'get', '/api/notifications/unread-count')).body.count, 0)
  })

  test('đánh dấu đọc hết chỉ ảnh hưởng thông báo của mình', async () => {
    await notif(users.tenantA.id)
    await notif(users.tenantA.id)
    await notif(users.tenantB.id)
    const res = await call('tenantA', 'post', '/api/notifications/read-all')
    assert.equal(res.body.count, 2)
    assert.equal((await call('tenantB', 'get', '/api/notifications/unread-count')).body.count, 1)
  })

  test('mọi vai trò (kể cả người đã chuyển đi) dùng được; chưa đăng nhập thì không', async () => {
    for (const who of ['admin', 'managerA', 'tenantA', 'former']) {
      assert.equal((await call(who, 'get', '/api/notifications')).status, 200, who)
    }
    const anon = await as.admin.agent.get('/api/notifications')
    assert.equal(anon.status, 401)
  })

  test('chưa đồng ý quyền riêng tư / đổi mật khẩu thì bị chặn', async () => {
    const fresh = await createUser({ onboarded: false })
    const f = await loginAs(fresh)
    const res = await f.agent.get('/api/notifications').set(f.auth)
    assert.equal(res.status, 403)
  })
})

describe('Bộ gửi nền', () => {
  test('gửi realtime + đẩy đúng người một lần; nội dung đẩy không có chi tiết; chạy lại không gửi lại', async () => {
    const n = await notif(users.tenantA.id, { body: 'Chi tiết riêng tư 1.234.000đ' })
    await notif(users.tenantB.id)
    const emitted = []
    const pushed = []
    const deps = {
      emit: (userId, event, payload) => emitted.push({ userId, event, payload }),
      push: async (userId, payload) => pushed.push({ userId, payload }),
    }
    assert.equal(await dispatchPending(deps), 2)
    assert.equal(emitted.length, 2)
    const mine = emitted.find((e) => e.userId === users.tenantA.id)
    assert.equal(mine.event, 'notification')
    assert.equal(mine.payload.id, n.id)
    const push = pushed.find((p) => p.userId === users.tenantA.id)
    assert.deepEqual(Object.keys(push.payload).sort(), ['link', 'tag', 'title'])
    assert.ok(!JSON.stringify(push.payload).includes('1.234.000'))
    assert.equal(await dispatchPending(deps), 0, 'không gửi lại')
    assert.ok((await prisma.notification.findUniqueOrThrow({ where: { id: n.id } })).dispatchedAt)
  })

  test('một kênh gửi lỗi không làm mất các thông báo còn lại', async () => {
    await notif(users.tenantA.id)
    await notif(users.tenantB.id)
    const seen = []
    await dispatchPending({
      emit: () => {
        throw new Error('hỏng')
      },
      push: async (userId) => seen.push(userId),
    })
    assert.equal(await dispatchPending({ emit() {}, push: async () => {} }), 0, 'cả hai đã đánh dấu đã gửi')
  })

  test('thiết bị đã hủy (410) bị xóa; gửi thành công cập nhật lastUsedAt', async () => {
    const old = config.vapid
    config.vapid = { publicKey: 'x', privateKey: 'y', subject: 'mailto:a@b.c' }
    try {
      await prisma.pushSubscription.createMany({
        data: [
          { userId: users.tenantA.id, endpoint: `${FCM}/ok`, ...keys },
          { userId: users.tenantA.id, endpoint: `${FCM}/gone`, ...keys },
        ],
      })
      const send = async (sub) => {
        if (sub.endpoint.endsWith('/gone')) throw Object.assign(new Error('gone'), { statusCode: 410 })
      }
      assert.equal(await sendPush(users.tenantA.id, { title: 'Có hóa đơn', link: '/invoices/1' }, send), 1)
      const left = await prisma.pushSubscription.findMany({ where: { userId: users.tenantA.id } })
      assert.equal(left.length, 1)
      assert.ok(left[0].endpoint.endsWith('/ok'))
      assert.ok(left[0].lastUsedAt)
    } finally {
      config.vapid = old
    }
  })
})

describe('Đăng ký Web Push', () => {
  test('chỉ nhận địa chỉ của dịch vụ đẩy trình duyệt (chống SSRF)', () => {
    assert.equal(isAllowedEndpoint(FCM), true)
    assert.equal(isAllowedEndpoint('https://updates.push.services.mozilla.com/wpush/v2/abc'), true)
    assert.equal(isAllowedEndpoint('https://web.push.apple.com/abc'), true)
    for (const bad of [
      'http://fcm.googleapis.com/x',
      'https://evil.example.com/x',
      'https://fcm.googleapis.com.evil.com/x',
      'https://evilfcm.googleapis.com.attacker.io/x',
      'https://localhost/x',
      'https://127.0.0.1/x',
      'https://169.254.169.254/latest/meta-data',
      'https://fcm.googleapis.com:8443/x',
      'https://user:pw@fcm.googleapis.com/x',
      'ftp://fcm.googleapis.com/x',
      'khong-phai-url',
    ]) {
      assert.equal(isAllowedEndpoint(bad), false, bad)
    }
  })

  test('đăng ký, đăng ký lại không nhân đôi, từ chối địa chỉ lạ và khóa sai định dạng', async () => {
    assert.equal((await call('tenantA', 'post', '/api/push/subscriptions', { endpoint: FCM, keys })).status, 204)
    assert.equal((await call('tenantA', 'post', '/api/push/subscriptions', { endpoint: FCM, keys })).status, 204)
    assert.equal(await prisma.pushSubscription.count(), 1)
    const bad = await call('tenantA', 'post', '/api/push/subscriptions', {
      endpoint: 'https://evil.example.com/x',
      keys,
    })
    assert.equal(bad.status, 400)
    const badKeys = await call('tenantA', 'post', '/api/push/subscriptions', {
      endpoint: FCM,
      keys: { p256dh: '<script>', auth: 'x' },
    })
    assert.equal(badKeys.status, 400)
  })

  test('cùng một thiết bị đổi người dùng: người cũ không còn nhận; không hủy được thiết bị của người khác', async () => {
    await call('tenantA', 'post', '/api/push/subscriptions', { endpoint: FCM, keys })
    await call('mateA', 'post', '/api/push/subscriptions', { endpoint: FCM, keys })
    const sub = await prisma.pushSubscription.findUniqueOrThrow({ where: { endpoint: FCM } })
    assert.equal(sub.userId, users.mateA.id)

    // tenantA không hủy được thiết bị đang thuộc mateA
    await call('tenantA', 'post', '/api/push/unsubscribe', { endpoint: FCM })
    assert.equal(await prisma.pushSubscription.count(), 1)
    await call('mateA', 'post', '/api/push/unsubscribe', { endpoint: FCM })
    assert.equal(await prisma.pushSubscription.count(), 0)
  })

  test('mỗi người tối đa 10 thiết bị, giữ các thiết bị mới nhất', async () => {
    for (let i = 0; i < 12; i++) {
      await call('tenantA', 'post', '/api/push/subscriptions', { endpoint: `${FCM}/${i}`, keys })
    }
    const rows = await prisma.pushSubscription.findMany({ where: { userId: users.tenantA.id } })
    assert.equal(rows.length, 10)
    assert.ok(!rows.some((r) => r.endpoint.endsWith('/0') || r.endpoint.endsWith('/1')))
  })

  test('chuyển đi, quản lý đặt lại mật khẩu, khóa tài khoản đều hủy đăng ký đẩy', async () => {
    for (const who of ['tenantA', 'mateA'])
      await call(who, 'post', '/api/push/subscriptions', { endpoint: `${FCM}/${who}`, keys })

    const contract = await prisma.contract.findFirstOrThrow({ where: { representativeId: users.mateA.id } })
    const reset = await call('managerA', 'post', `/api/users/${users.mateA.id}/reset-password`)
    assert.equal(reset.status, 200)
    assert.equal(await prisma.pushSubscription.count({ where: { userId: users.mateA.id } }), 0)

    const member = await prisma.contractMember.findFirstOrThrow({ where: { userId: users.tenantA.id } })
    const today = vnToday().toISOString().slice(0, 10)
    const res = await call('managerA', 'post', `/api/contracts/${member.contractId}/members/${member.id}/handover`, {
      leftOn: today,
    })
    assert.equal(res.status, 200, JSON.stringify(res.body))
    assert.equal(await prisma.pushSubscription.count({ where: { userId: users.tenantA.id } }), 0)
    assert.ok(contract)
  })

  test('khóa công khai: có khi đã cấu hình VAPID, null khi chưa', async () => {
    const res = await call('tenantA', 'get', '/api/push/public-key')
    assert.equal(res.status, 200)
    assert.equal(res.body.publicKey, config.vapid?.publicKey ?? null)
  })
})

describe('Bảng thông báo chung', () => {
  const post = (who, body) => call(who, 'post', '/api/announcements', body)

  test('ma trận quyền đăng / sửa / xóa', async () => {
    const body = { buildingId: A.id, title: 'Cắt điện 8h-10h', body: 'Cắt điện để bảo trì' }
    assert.equal((await post('tenantA', body)).status, 403)
    assert.equal((await post('former', body)).status, 403)
    assert.equal((await post('managerB', body)).status, 403, 'quản lý tòa khác')
    const ok = await post('managerA', body)
    assert.equal(ok.status, 201, JSON.stringify(ok.body))
    assert.equal((await post('admin', { ...body, title: 'Admin đăng' })).status, 201)

    const id = ok.body.id
    assert.equal((await call('tenantA', 'patch', `/api/announcements/${id}`, { pinned: true })).status, 403)
    assert.equal((await call('managerB', 'patch', `/api/announcements/${id}`, { pinned: true })).status, 403)
    assert.equal((await call('managerA', 'patch', `/api/announcements/${id}`, { pinned: true })).status, 200)
    assert.equal((await call('tenantA', 'delete', `/api/announcements/${id}`)).status, 403)
    assert.equal((await call('managerB', 'delete', `/api/announcements/${id}`)).status, 403)
    assert.equal((await call('managerA', 'delete', `/api/announcements/${id}`)).status, 204)
    assert.equal((await call('managerA', 'delete', `/api/announcements/${id}`)).status, 404)
    assert.ok(await prisma.auditLog.findFirst({ where: { action: 'ANNOUNCEMENT_DELETED' } }))
  })

  test('chỉ người đang ở tòa đó đọc được; bài ghim lên đầu; không lấy tòa từ client', async () => {
    const make = (title, pinned = false) => post('managerA', { buildingId: A.id, title, body: 'Nội dung', pinned })
    await make('Cũ')
    await make('Ghim', true)
    await make('Mới')
    await post('managerB', { buildingId: B.id, title: 'Chỉ tòa B', body: 'x' })

    const a = await call('tenantA', 'get', '/api/announcements')
    assert.deepEqual(
      a.body.items.map((i) => i.title),
      ['Ghim', 'Mới', 'Cũ'],
    )
    // tenantA thử ép xem tòa B qua query: vẫn chỉ thấy tòa mình
    const spoof = await call('tenantA', 'get', `/api/announcements?buildingId=${B.id}`)
    assert.ok(spoof.body.items.every((i) => i.buildingId === A.id))
    assert.deepEqual(
      (await call('tenantB', 'get', '/api/announcements')).body.items.map((i) => i.title),
      ['Chỉ tòa B'],
    )
    assert.equal((await call('former', 'get', '/api/announcements')).status, 403)

    // Quản lý phải chỉ rõ tòa và chỉ xem tòa mình quản
    assert.equal((await call('managerA', 'get', '/api/announcements')).status, 400)
    assert.equal((await call('managerA', 'get', `/api/announcements?buildingId=${B.id}`)).status, 403)
    assert.equal((await call('managerA', 'get', `/api/announcements?buildingId=${A.id}`)).body.total, 3)
    assert.equal((await call('admin', 'get', `/api/announcements?buildingId=${B.id}`)).body.total, 1)
  })

  test('đăng bài báo cho mọi người đang ở trong tòa (không phải tòa khác, không phải người đã chuyển đi), chỉ có tiêu đề', async () => {
    await post('managerA', { buildingId: A.id, title: 'Họp cư dân', body: 'Nội dung rất riêng tư' })
    const got = async (key) => prisma.notification.findMany({ where: { userId: users[key].id, type: 'ANNOUNCEMENT' } })
    assert.equal((await got('tenantA')).length, 1)
    assert.equal((await got('mateA')).length, 1)
    assert.equal((await got('tenantB')).length, 0)
    assert.equal((await got('former')).length, 0)
    const n = (await got('tenantA'))[0]
    assert.equal(n.link, '/announcements')
    assert.equal(n.body, null)
  })

  test('kiểm tra dữ liệu: tiêu đề/nội dung trống hoặc quá dài, cập nhật rỗng', async () => {
    assert.equal((await post('managerA', { buildingId: A.id, title: ' ', body: 'x' })).status, 400)
    assert.equal((await post('managerA', { buildingId: A.id, title: 'Hợp lệ', body: '' })).status, 400)
    assert.equal((await post('managerA', { buildingId: A.id, title: 'x'.repeat(121), body: 'x' })).status, 400)
    assert.equal((await post('managerA', { buildingId: A.id, title: 'Hợp lệ', body: 'x'.repeat(5001) })).status, 400)
    const ok = await post('managerA', { buildingId: A.id, title: 'Hợp lệ', body: 'x' })
    assert.equal((await call('managerA', 'patch', `/api/announcements/${ok.body.id}`, {})).status, 400)
  })
})

describe('Nhắc hóa đơn sắp đến hạn', () => {
  test('nhắc một lần cho hóa đơn còn ≤ 3 ngày; không nhắc hóa đơn đã trả, còn xa hoặc đã quá hạn', async () => {
    const room = await prisma.room.findFirstOrThrow({ where: { buildingId: A.id, code: 'P101' } })
    const contract = await prisma.contract.findFirstOrThrow({ where: { roomId: room.id } })
    const today = vnToday()
    const day = (n) => new Date(today.getTime() + n * 86_400_000)
    let seq = 0
    const invoice = (dueDate, status = 'UNPAID') =>
      prisma.invoice.create({
        data: {
          code: `HDT${++seq}`,
          buildingId: A.id,
          roomId: room.id,
          contractId: contract.id,
          period: new Date(Date.UTC(2025, seq, 1)),
          status,
          total: 100,
          dueDate,
          recipientId: users.tenantA.id,
          peopleCount: 1,
          parkingCount: 0,
        },
      })
    await invoice(day(2))
    await invoice(day(10))
    await invoice(day(-1))
    await invoice(day(1), 'PAID')

    assert.equal(await remindDueSoon(), 1)
    assert.equal(await remindDueSoon(), 0, 'chạy lại không nhắc trùng')
    assert.equal(await prisma.notification.count({ where: { type: 'INVOICE_DUE_SOON' } }), 1)
  })
})

describe('Quản lý nhận thông báo khi người thuê báo chuyển khoản', () => {
  test('chỉ quản lý của tòa nhận, không nêu số tiền', async () => {
    const room = await prisma.room.findFirstOrThrow({ where: { buildingId: A.id, code: 'P101' } })
    const contract = await prisma.contract.findFirstOrThrow({ where: { roomId: room.id } })
    const inv = await prisma.invoice.create({
      data: {
        code: 'HDN1',
        buildingId: A.id,
        roomId: room.id,
        contractId: contract.id,
        period: new Date(Date.UTC(2026, 0, 1)),
        status: 'UNPAID',
        total: 2_000_000,
        dueDate: new Date(Date.UTC(2099, 0, 1)),
        recipientId: users.tenantA.id,
        peopleCount: 1,
        parkingCount: 0,
      },
    })
    const res = await call('tenantA', 'post', `/api/invoices/${inv.id}/payments`, { amount: 2_000_000 })
    assert.equal(res.status, 201, JSON.stringify(res.body))
    const a = await prisma.notification.findMany({ where: { userId: users.managerA.id, type: 'PAYMENT_REPORTED' } })
    assert.equal(a.length, 1)
    assert.ok(!JSON.stringify(a[0]).includes('2.000.000') && !JSON.stringify(a[0]).includes('2000000'))
    assert.equal(await prisma.notification.count({ where: { userId: users.managerB.id } }), 0)
  })
})

describe('Realtime (Socket.IO)', () => {
  let server
  let port
  const clients = []
  after(async () => {
    for (const c of clients) c.close()
    await closeRealtime()
    server?.close()
  })

  const connectAs = (token) =>
    new Promise((resolve, reject) => {
      const socket = connect(`http://127.0.0.1:${port}`, {
        auth: { token },
        transports: ['websocket'],
        reconnection: false,
      })
      clients.push(socket)
      socket.on('connect', () => resolve(socket))
      socket.on('connect_error', (error) => reject(error))
    })

  test('từ chối token sai; chỉ nhận thông báo của chính mình', async () => {
    server = http.createServer(createApp()).listen(0, '127.0.0.1')
    await new Promise((r) => server.once('listening', r))
    port = server.address().port
    initRealtime(server)

    await assert.rejects(connectAs('khong-phai-token'), /unauthorized/)
    await assert.rejects(connectAs(''), /unauthorized/)

    const mine = await connectAs(as.tenantA.token)
    const other = await connectAs(as.tenantB.token)
    const gotMine = []
    const gotOther = []
    mine.on('notification', (n) => gotMine.push(n))
    other.on('notification', (n) => gotOther.push(n))

    await notif(users.tenantA.id, { title: 'Chỉ dành cho A' })
    await dispatchPending({ emit: emitToUser, push: async () => {} })
    await new Promise((r) => setTimeout(r, 200))
    assert.equal(gotMine.length, 1)
    assert.equal(gotMine[0].title, 'Chỉ dành cho A')
    assert.equal(gotOther.length, 0)
  })

  test('tài khoản bị khóa không kết nối được', async () => {
    await prisma.user.update({ where: { id: users.mateA.id }, data: { isActive: false } })
    await assert.rejects(connectAs(as.mateA.token), /unauthorized/)
  })
})
