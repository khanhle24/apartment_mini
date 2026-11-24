import assert from 'node:assert/strict'
import { beforeEach, describe, test } from 'node:test'
import { vnToday } from '../src/lib/time.js'
import { createDirectConversation } from './helpers/chat.js'
import { prisma, resetDb } from './helpers/db.js'
import { createBuilding, createManager, createTenant, createUser, loginAs } from './helpers/factory.js'
import { JPEG, MP4 } from './helpers/media-fixtures.js'
import { expireListings, expireReservations, cleanupOldListingMedia } from '../src/modules/market/market.jobs.js'
import {
  applyMoveOutLimit,
  cancelBuyerReservations,
  liftMoveOutLimit,
  withdrawSellerListings,
} from '../src/modules/market/market.service.js'
import { anonymizeUser } from '../src/modules/users/anonymize.service.js'

let A, B, users, as
const DAY = 86_400_000

const call = (who, method, url, body) =>
  as[who].agent[method](url)
    .set({ Authorization: `Bearer ${as[who].token}` })
    .send(body)
const upload = (who, buf, name = 'a.jpg') =>
  as[who].agent
    .post('/api/media')
    .set({ Authorization: `Bearer ${as[who].token}` })
    .attach('file', buf, name)

const BODY = { title: 'Quạt đứng Senko', category: 'HOUSEHOLD', condition: 'USED', price: 150000, quantity: 3, days: 7 }
const post = (who = 'seller', extra = {}) => call(who, 'post', '/api/market/listings', { ...BODY, ...extra })
const reserve = (who, id, quantity = 1) => call(who, 'post', `/api/market/listings/${id}/reservations`, { quantity })
const act = (who, id, action) => call(who, 'post', `/api/market/reservations/${id}/${action}`)
const notificationsOf = (who, type) =>
  prisma.notification.findMany({ where: { userId: users[who].id, ...(type && { type }) } })

beforeEach(async () => {
  await resetDb()
  A = await createBuilding('Tòa A')
  B = await createBuilding('Tòa B')
  users = {
    admin: await createUser({ role: 'ADMIN' }),
    managerA: await createManager(A),
    managerB: await createManager(B),
    seller: await createTenant(A, { roomCode: 'P101' }),
    buyer: await createTenant(A, { roomCode: 'P102' }),
    buyer2: await createTenant(A, { roomCode: 'P103' }),
    mover: await createTenant(A, { roomCode: 'P104', status: 'LEAVING' }),
    tenantB: await createTenant(B, { roomCode: 'P201' }),
    former: await createTenant(A, { roomCode: 'P105', status: 'LEFT' }),
  }
  // Người sắp chuyển đi: còn 10 ngày
  await prisma.contractMember.updateMany({
    where: { userId: users.mover.id },
    data: { plannedLeaveOn: new Date(vnToday().getTime() + 10 * DAY) },
  })
  as = {}
  for (const key of Object.keys(users)) as[key] = await loginAs(users[key])
})

describe('Đăng bài: quyền và kiểm tra dữ liệu', () => {
  test('người đang ở đăng được; quản lý, admin, người đã chuyển đi, chưa đăng nhập thì không', async () => {
    const res = await post()
    assert.equal(res.status, 201, JSON.stringify(res.body))
    assert.equal(res.body.status, 'ACTIVE')
    assert.equal(res.body.seller.id, users.seller.id)
    assert.equal(res.body.seller.roomCode, 'P101')
    assert.equal(res.body.isMoveOutSale, false)

    for (const who of ['managerA', 'admin', 'former']) assert.equal((await post(who)).status, 403, who)
    assert.equal((await as.seller.agent.post('/api/market/listings').send(BODY)).status, 401)
  })

  test('người bán và tòa lấy từ token, không nhận từ body', async () => {
    const res = await post('seller', { sellerId: users.buyer.id, buildingId: B.id })
    assert.equal(res.status, 201)
    const row = await prisma.listing.findUniqueOrThrow({ where: { id: res.body.id } })
    assert.equal(row.sellerId, users.seller.id)
    assert.equal(row.buildingId, A.id)
  })

  test('kiểm tra dữ liệu: tiêu đề, giá, số lượng, thời hạn, số ảnh', async () => {
    assert.equal((await post('seller', { title: 'ab' })).status, 400)
    assert.equal((await post('seller', { price: -1 })).status, 400)
    assert.equal((await post('seller', { price: 1.5 })).status, 400)
    assert.equal((await post('seller', { quantity: 0 })).status, 400)
    assert.equal((await post('seller', { category: 'WEAPONS' })).status, 400)
    assert.equal((await post('seller', { days: 5 })).status, 400)
    assert.equal((await post('seller', { mediaIds: [1, 2, 3, 4, 5, 6, 7] })).status, 400)
    assert.equal((await post('seller', { price: 0 })).status, 201) // miễn phí
  })

  test('thời hạn: người đang ở 3/7/14/30 ngày; người sắp chuyển đi 7/14 ngày nhưng không quá ngày chuyển đi', async () => {
    for (const days of [3, 7, 14, 30]) assert.equal((await post('seller', { days })).status, 201, `${days}`)

    assert.equal((await post('mover', { days: 3 })).status, 400)
    assert.equal((await post('mover', { days: 30 })).status, 400)
    const seven = await post('mover', { days: 7 })
    assert.equal(seven.status, 201, JSON.stringify(seven.body))
    assert.equal(seven.body.isMoveOutSale, true)
    // 14 ngày vượt ngày chuyển đi (còn 10 ngày) → bị rút về cuối ngày chuyển đi
    const fourteen = await post('mover', { days: 14 })
    const limit = new Date(vnToday().getTime() + 10 * DAY + 17 * 3_600_000)
    assert.equal(new Date(fourteen.body.expiresAt).getTime(), limit.getTime())
  })

  test('mỗi người bán tối đa 20 bài đang bán', async () => {
    for (let i = 0; i < 20; i++) assert.equal((await post()).status, 201, `bài ${i + 1}`)
    const over = await post()
    assert.equal(over.status, 400)
    assert.match(over.body.error, /20 món/)
  })

  test('ảnh: chỉ ảnh của chính mình, chưa dùng, cùng tòa; không nhận video; tối đa 6 ảnh', async () => {
    const mine = await upload('seller', JPEG)
    const video = await upload('seller', MP4, 'a.mp4')
    const others = await upload('buyer', JPEG)
    assert.equal(mine.status, 201)

    assert.equal((await post('seller', { mediaIds: [others.body.id] })).status, 400)
    assert.equal((await post('seller', { mediaIds: [video.body.id] })).status, 400)

    const ok = await post('seller', { mediaIds: [mine.body.id] })
    assert.equal(ok.status, 201, JSON.stringify(ok.body))
    assert.equal(ok.body.images.length, 1)
    assert.match(ok.body.images[0].url, /\/api\/media\/\d+\?exp=\d+&sig=/)
    assert.ok(ok.body.cover)
    // Dùng lại ảnh đã gắn vào bài khác
    assert.equal((await post('seller', { mediaIds: [mine.body.id] })).status, 400)
  })
})

describe('Của tôi: bài đăng và đặt giữ', () => {
  test('ma trận quyền: chỉ người đang ở; mỗi người chỉ thấy dữ liệu của mình', async () => {
    const { body } = await post()
    await reserve('buyer', body.id)
    for (const url of ['/api/market/my/listings', '/api/market/my/reservations']) {
      for (const who of ['managerA', 'admin', 'former'])
        assert.equal((await call(who, 'get', url)).status, 403, `${who} ${url}`)
      assert.equal((await as.seller.agent.get(url)).status, 401)
    }
    const sellerList = await call('seller', 'get', '/api/market/my/listings')
    assert.deepEqual(
      sellerList.body.items.map((l) => l.id),
      [body.id],
    )
    assert.equal(sellerList.body.items[0].pendingCount, 1)
    assert.equal((await call('buyer', 'get', '/api/market/my/listings')).body.items.length, 0)

    const buyerRes = await call('buyer', 'get', '/api/market/my/reservations')
    assert.equal(buyerRes.body.items.length, 1)
    assert.equal(buyerRes.body.items[0].listing.id, body.id)
    assert.equal((await call('seller', 'get', '/api/market/my/reservations')).body.items.length, 0)
    assert.equal((await call('tenantB', 'get', '/api/market/my/reservations')).body.items.length, 0)
  })
})

describe('Xem chợ: phạm vi tòa và hạn bán', () => {
  test('người cùng tòa thấy bài; tòa khác, quản lý tòa khác không thấy và không vào được', async () => {
    const { body } = await post()
    const list = await call('buyer', 'get', '/api/market/listings')
    assert.equal(list.status, 200)
    assert.deepEqual(
      list.body.items.map((l) => l.id),
      [body.id],
    )
    assert.equal(list.body.items[0].available, 3)
    assert.equal((await call('buyer', 'get', `/api/market/listings/${body.id}`)).status, 200)

    assert.deepEqual((await call('tenantB', 'get', '/api/market/listings')).body.items, [])
    assert.equal((await call('tenantB', 'get', `/api/market/listings/${body.id}`)).status, 404)
    assert.equal((await call('former', 'get', '/api/market/listings')).status, 403)
    assert.equal((await call('managerB', 'get', `/api/market/listings?buildingId=${A.id}`)).status, 403)
    assert.equal((await call('managerB', 'get', `/api/market/listings/${body.id}`)).status, 403)
    assert.equal((await as.buyer.agent.get('/api/market/listings')).status, 401)
  })

  test('quản lý và admin phải chỉ rõ tòa; người thuê không chọn được tòa qua query', async () => {
    await post()
    assert.equal((await call('managerA', 'get', '/api/market/listings')).status, 400)
    assert.equal((await call('managerA', 'get', `/api/market/listings?buildingId=${A.id}`)).status, 200)
    assert.equal((await call('admin', 'get', `/api/market/listings?buildingId=${A.id}`)).status, 200)
    const asB = await call('tenantB', 'get', `/api/market/listings?buildingId=${A.id}`)
    assert.deepEqual(asB.body.items, [])
  })

  test('bài hết hạn ẩn ngay với người khác (dù tác vụ định kỳ chưa chạy), người bán vẫn thấy là Hết hạn', async () => {
    const { body } = await post()
    await prisma.listing.update({ where: { id: body.id }, data: { expiresAt: new Date(Date.now() - 1000) } })
    assert.deepEqual((await call('buyer', 'get', '/api/market/listings')).body.items, [])
    assert.equal((await call('buyer', 'get', `/api/market/listings/${body.id}`)).status, 404)
    assert.equal((await reserve('buyer', body.id)).status, 409) // không còn bán
    const mine = await call('seller', 'get', `/api/market/listings/${body.id}`)
    assert.equal(mine.body.status, 'EXPIRED')
  })

  test('tab Pass đồ, danh mục, miễn phí, tìm theo tiêu đề', async () => {
    await post('seller', { title: 'Nồi cơm điện', category: 'HOUSEHOLD' })
    await post('seller', { title: 'Sách Toán 12', category: 'BOOKS', price: 0 })
    await post('mover', { title: 'Bàn học gỗ', category: 'FURNITURE', days: 7 })
    const titles = async (query) =>
      (await call('buyer', 'get', `/api/market/listings?${query}`)).body.items.map((l) => l.title).sort()

    assert.deepEqual(await titles('tab=moveout'), ['Bàn học gỗ'])
    assert.deepEqual(await titles('category=BOOKS'), ['Sách Toán 12'])
    assert.deepEqual(await titles('free=1'), ['Sách Toán 12'])
    assert.deepEqual(await titles('q=nồi'), ['Nồi cơm điện'])
    assert.equal((await titles('')).length, 3)
  })

  test('quản lý xem được bài mọi trạng thái; người bán thấy bài không còn bán của mình', async () => {
    const { body } = await post()
    await call('seller', 'post', `/api/market/listings/${body.id}/withdraw`)
    assert.deepEqual((await call('buyer', 'get', '/api/market/listings')).body.items, [])
    assert.equal((await call('buyer', 'get', `/api/market/listings/${body.id}`)).status, 404)
    const staff = await call('managerA', 'get', `/api/market/listings?buildingId=${A.id}&status=WITHDRAWN`)
    assert.equal(staff.body.items.length, 1)
    assert.equal((await call('seller', 'get', `/api/market/listings/${body.id}`)).status, 200)
    const mineList = await call('seller', 'get', '/api/market/my/listings')
    assert.equal(mineList.body.items[0].status, 'WITHDRAWN')
  })
})

describe('Người bán sửa, gỡ, gia hạn', () => {
  test('chỉ người bán sửa / gỡ / gia hạn được; người khác và quản lý không', async () => {
    const { body } = await post()
    const patch = (who, data) => call(who, 'patch', `/api/market/listings/${body.id}`, data)
    assert.equal((await patch('seller', { price: 120000, title: 'Quạt đứng (giảm giá)' })).body.price, 120000)
    for (const who of ['buyer', 'managerA', 'admin', 'tenantB']) {
      const res = await patch(who, { price: 1 })
      assert.ok([403, 404].includes(res.status), `${who} ${res.status}`)
      assert.ok([403, 404].includes((await call(who, 'post', `/api/market/listings/${body.id}/withdraw`)).status), who)
    }
    assert.equal((await patch('seller', {})).status, 400)
    assert.equal((await patch('seller', { quantity: 0 })).status, 400)
  })

  test('không giảm số lượng dưới số đang được đặt giữ', async () => {
    const { body } = await post('seller', { quantity: 3 })
    await reserve('buyer', body.id, 2)
    const res = await call('seller', 'patch', `/api/market/listings/${body.id}`, { quantity: 1 })
    assert.equal(res.status, 400)
    assert.equal((await call('seller', 'patch', `/api/market/listings/${body.id}`, { quantity: 2 })).status, 200)
  })

  test('gỡ bài: hủy lượt đặt giữ và báo người mua; gỡ rồi không gỡ lại được', async () => {
    const { body } = await post()
    await reserve('buyer', body.id)
    const res = await call('seller', 'post', `/api/market/listings/${body.id}/withdraw`)
    assert.equal(res.status, 200)
    assert.equal(res.body.status, 'WITHDRAWN')
    assert.equal((await prisma.reservation.findFirstOrThrow()).status, 'CANCELLED')
    assert.equal((await notificationsOf('buyer', 'RESERVATION_CANCELLED')).length, 1)
    assert.equal((await call('seller', 'post', `/api/market/listings/${body.id}/withdraw`)).status, 409)
  })

  test('gia hạn: bài hết hạn đăng bán lại; người sắp chuyển đi và bài pass đồ thì không', async () => {
    const { body } = await post()
    await prisma.listing.update({ where: { id: body.id }, data: { expiresAt: new Date(Date.now() - 1000) } })
    const renew = (who, id, days) => call(who, 'post', `/api/market/listings/${id}/renew`, { days })
    assert.equal((await renew('seller', body.id, 5)).status, 400)
    const ok = await renew('seller', body.id, 14)
    assert.equal(ok.status, 200)
    assert.equal(ok.body.status, 'ACTIVE')
    assert.ok(new Date(ok.body.expiresAt) > new Date(Date.now() + 13 * DAY))
    assert.equal((await renew('buyer', body.id, 7)).status, 404)

    const moving = await post('mover', { days: 7 })
    assert.equal((await renew('mover', moving.body.id, 7)).status, 400)
  })

  test('gia hạn bài còn hạn là kéo dài thêm, không làm ngắn hạn hiện tại', async () => {
    const { body } = await post('seller', { days: 30 })
    const res = await call('seller', 'post', `/api/market/listings/${body.id}/renew`, { days: 3 })
    assert.equal(res.status, 200)
    assert.ok(new Date(res.body.expiresAt) > new Date(Date.now() + 32 * DAY))
  })

  test('quản lý lọc theo trạng thái: bài quá hạn chưa kịp đổi trạng thái thuộc nhóm Hết hạn, không thuộc Đang bán', async () => {
    const { body } = await post()
    await prisma.listing.update({ where: { id: body.id }, data: { expiresAt: new Date(Date.now() - 1000) } })
    const q = (status) => call('managerA', 'get', `/api/market/listings?buildingId=${A.id}&status=${status}`)
    assert.equal((await q('ACTIVE')).body.items.length, 0)
    const expired = await q('EXPIRED')
    assert.deepEqual(
      expired.body.items.map((l) => l.id),
      [body.id],
    )
    assert.equal(expired.body.items[0].status, 'EXPIRED')
  })

  test('báo chuyển đi: bài đang bán thành Pass đồ, hạn không quá ngày chuyển đi; hủy báo thì về bài thường', async () => {
    const { body } = await post('seller', { days: 30 })
    const leaveOn = new Date(vnToday().getTime() + 5 * DAY)
    const limit = new Date(leaveOn.getTime() + 17 * 3_600_000)
    const member = { userId: users.seller.id, buildingId: A.id }

    await prisma.$transaction((tx) => applyMoveOutLimit(tx, { ...member, plannedLeaveOn: leaveOn }))
    let row = await prisma.listing.findUniqueOrThrow({ where: { id: body.id } })
    assert.equal(row.isMoveOutSale, true)
    assert.equal(row.expiresAt.getTime(), limit.getTime())

    await prisma.$transaction((tx) => liftMoveOutLimit(tx, member))
    row = await prisma.listing.findUniqueOrThrow({ where: { id: body.id } })
    assert.equal(row.isMoveOutSale, false)
  })
})

describe('Đặt giữ', () => {
  test('ma trận quyền: người cùng tòa đặt được; chủ bài, tòa khác, quản lý, người đã chuyển đi, chưa đăng nhập thì không', async () => {
    const { body } = await post()
    const ok = await reserve('buyer', body.id, 2)
    assert.equal(ok.status, 201, JSON.stringify(ok.body))
    assert.equal(ok.body.available, 1)
    assert.equal(ok.body.myReservation.status, 'PENDING')

    assert.equal((await reserve('seller', body.id)).status, 400)
    assert.equal((await reserve('tenantB', body.id)).status, 404)
    for (const who of ['managerA', 'admin', 'former']) assert.equal((await reserve(who, body.id)).status, 403, who)
    assert.equal(
      (await as.buyer.agent.post(`/api/market/listings/${body.id}/reservations`).send({ quantity: 1 })).status,
      401,
    )
    assert.equal((await reserve('buyer2', body.id, 0)).status, 400)
  })

  test('số lượng đang giữ không cho người khác đặt; mỗi người một lượt đặt đang hiệu lực', async () => {
    const { body } = await post('seller', { quantity: 3 })
    assert.equal((await reserve('buyer', body.id, 2)).status, 201)
    const over = await reserve('buyer2', body.id, 2)
    assert.equal(over.status, 409)
    assert.match(over.body.error, /Chỉ còn 1/)
    assert.equal((await reserve('buyer2', body.id, 1)).status, 201)
    assert.equal((await reserve('mover', body.id, 1)).status, 409) // hết sạch
    assert.equal((await reserve('buyer', body.id, 1)).status, 409) // đã có lượt
  })

  test('hai người cùng đặt đơn vị cuối cùng cùng lúc: chỉ một người được', async () => {
    const { body } = await post('seller', { quantity: 1 })
    const results = await Promise.all([
      reserve('buyer', body.id),
      reserve('buyer2', body.id),
      reserve('mover', body.id),
    ])
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409])
    assert.equal(await prisma.reservation.count({ where: { status: 'PENDING' } }), 1)
  })

  test('người bán xác nhận / từ chối; người khác không xử lý được; người mua được báo', async () => {
    const { body } = await post()
    const first = (await reserve('buyer', body.id)).body.myReservation.id
    const second = (await reserve('buyer2', body.id)).body.myReservation.id

    assert.equal((await notificationsOf('seller', 'RESERVATION_REQUESTED')).length, 2)
    for (const who of ['buyer', 'buyer2', 'managerA', 'admin', 'tenantB']) {
      const res = await act(who, first, 'confirm')
      assert.ok([403, 404].includes(res.status), `${who} ${res.status}`)
    }
    const confirmed = await act('seller', first, 'confirm')
    assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body))
    assert.equal((await act('seller', first, 'confirm')).status, 409) // đã xử lý
    assert.equal((await notificationsOf('buyer', 'RESERVATION_CONFIRMED')).length, 1)

    assert.equal((await act('seller', second, 'reject')).status, 200)
    assert.equal((await notificationsOf('buyer2', 'RESERVATION_REJECTED')).length, 1)
    // Từ chối rồi thì số lượng được giải phóng và người đó đặt lại được
    assert.equal((await reserve('buyer2', body.id)).status, 201)
  })

  test('đã giao: trừ số lượng, về 0 thì Hết hàng; chỉ lượt đã xác nhận mới đánh dấu giao được', async () => {
    const { body } = await post('seller', { quantity: 2 })
    const r1 = (await reserve('buyer', body.id, 1)).body.myReservation.id
    assert.equal((await act('seller', r1, 'complete')).status, 409) // chưa xác nhận
    await act('seller', r1, 'confirm')
    const done = await act('seller', r1, 'complete')
    assert.equal(done.status, 200)
    assert.equal(done.body.quantity, 1)
    assert.equal(done.body.status, 'ACTIVE')

    const r2 = (await reserve('buyer2', body.id, 1)).body.myReservation.id
    await act('seller', r2, 'confirm')
    const soldOut = await act('seller', r2, 'complete')
    assert.equal(soldOut.body.quantity, 0)
    assert.equal(soldOut.body.status, 'SOLD_OUT')
    assert.deepEqual((await call('buyer', 'get', '/api/market/listings')).body.items, [])
    assert.equal((await act('seller', r2, 'complete')).status, 409) // không giao hai lần
  })

  test('hủy: người mua hủy được khi chờ hoặc đã xác nhận; người bán chỉ hủy được lượt đã xác nhận', async () => {
    const { body } = await post()
    const pending = (await reserve('buyer', body.id)).body.myReservation.id
    assert.equal((await act('seller', pending, 'cancel')).status, 409)
    assert.equal((await act('buyer2', pending, 'cancel')).status, 404)
    assert.equal((await act('buyer', pending, 'cancel')).status, 200)
    assert.equal((await act('buyer', pending, 'cancel')).status, 409)
    assert.equal((await notificationsOf('seller', 'RESERVATION_CANCELLED')).length, 1)

    const again = (await reserve('buyer', body.id)).body.myReservation.id
    await act('seller', again, 'confirm')
    assert.equal((await act('seller', again, 'cancel')).status, 200)
    assert.equal((await notificationsOf('buyer', 'RESERVATION_CANCELLED')).length, 1)
  })

  test('đặt giữ chờ quá 48 giờ tự hủy; trước khi tác vụ chạy cũng không còn giữ hàng và không xác nhận được', async () => {
    const { body } = await post('seller', { quantity: 1 })
    const id = (await reserve('buyer', body.id)).body.myReservation.id
    await prisma.reservation.update({ where: { id }, data: { expiresAt: new Date(Date.now() - 1000) } })

    // Chưa chạy tác vụ: hàng đã được trả lại cho người khác, người bán không xác nhận được
    assert.equal((await call('buyer2', 'get', `/api/market/listings/${body.id}`)).body.available, 1)
    assert.equal((await act('seller', id, 'confirm')).status, 409)
    // Người mua đặt lại ngay được
    assert.equal((await reserve('buyer', body.id)).status, 201)

    await prisma.reservation.updateMany({
      where: { status: 'PENDING' },
      data: { expiresAt: new Date(Date.now() - 1000) },
    })
    assert.equal(await expireReservations(new Date()), 1)
    assert.equal(await expireReservations(new Date()), 0)
    assert.ok((await notificationsOf('buyer', 'RESERVATION_EXPIRED')).length >= 1)
  })

  test('tác vụ hết hạn bài: đổi Hết hạn, hủy đặt giữ, báo người bán; bài vừa gia hạn thì giữ nguyên', async () => {
    const a = (await post()).body
    const b = (await post('seller', { title: 'Bàn ủi' })).body
    await reserve('buyer', a.id)
    await prisma.listing.updateMany({
      where: { id: { in: [a.id, b.id] } },
      data: { expiresAt: new Date(Date.now() - 1000) },
    })
    await prisma.listing.update({ where: { id: b.id }, data: { expiresAt: new Date(Date.now() + DAY) } }) // vừa gia hạn

    assert.equal(await expireListings(new Date()), 1)
    assert.equal((await prisma.listing.findUniqueOrThrow({ where: { id: a.id } })).status, 'EXPIRED')
    assert.equal((await prisma.listing.findUniqueOrThrow({ where: { id: b.id } })).status, 'ACTIVE')
    assert.equal((await prisma.reservation.findFirstOrThrow()).status, 'CANCELLED')
    assert.equal((await notificationsOf('seller', 'LISTING_EXPIRED')).length, 1)
    assert.equal((await notificationsOf('buyer', 'RESERVATION_CANCELLED')).length, 1)
  })

  test('bàn giao: người bán chuyển đi → bài bị hạ và đặt giữ bị hủy; người mua chuyển đi → số lượng được trả lại', async () => {
    const { body } = await post()
    await reserve('buyer', body.id, 2)
    const sold = await post('buyer2', { title: 'Tủ lạnh mini' })
    await reserve('seller', sold.body.id, 1)

    await prisma.$transaction(async (tx) => {
      assert.equal(await withdrawSellerListings(tx, { userId: users.seller.id, buildingId: A.id }), 1)
    })
    assert.equal((await prisma.listing.findUniqueOrThrow({ where: { id: body.id } })).status, 'WITHDRAWN')
    const buyerReservation = await prisma.reservation.findFirstOrThrow({ where: { buyerId: users.buyer.id } })
    assert.equal(buyerReservation.status, 'CANCELLED')

    await prisma.$transaction(async (tx) => {
      // seller vừa bị hạ bài; bây giờ seller là người mua của bài của buyer2
      assert.equal(await cancelBuyerReservations(tx, { userId: users.seller.id }), 1)
    })
    assert.equal((await notificationsOf('buyer2', 'RESERVATION_CANCELLED')).length, 1)
  })
})

describe('Quản lý gỡ bài và xử lý báo cáo', () => {
  const remove = (who, id, reason = 'Bán hàng cấm') =>
    call(who, 'post', `/api/market/listings/${id}/remove`, { reason })

  test('gỡ bài cần lý do; chỉ quản lý đúng tòa và admin; có audit, người bán được báo, đặt giữ bị hủy', async () => {
    const { body } = await post()
    await reserve('buyer', body.id)

    assert.equal((await remove('managerA', body.id, 'ab')).status, 400)
    for (const who of ['seller', 'buyer', 'former']) assert.equal((await remove(who, body.id)).status, 403, who)
    assert.equal((await remove('managerB', body.id)).status, 403)

    const res = await remove('managerA', body.id, 'Bán hàng cấm')
    assert.equal(res.status, 200, JSON.stringify(res.body))
    assert.equal(res.body.status, 'REMOVED')
    assert.equal(res.body.removedReason, 'Bán hàng cấm')
    assert.equal((await remove('managerA', body.id)).status, 409)

    const note = (await notificationsOf('seller', 'LISTING_REMOVED'))[0]
    assert.match(note.title, /Bán hàng cấm/)
    assert.equal((await prisma.reservation.findFirstOrThrow()).status, 'CANCELLED')
    const log = await prisma.auditLog.findFirstOrThrow({ where: { action: 'LISTING_REMOVED' } })
    assert.equal(log.actorId, users.managerA.id)
    assert.equal(JSON.stringify(log.meta).includes('cấm'), false)

    // Người bán thấy lý do, người mua không thấy bài
    assert.equal((await call('seller', 'get', `/api/market/listings/${body.id}`)).body.removedReason, 'Bán hàng cấm')
    assert.equal((await call('buyer', 'get', `/api/market/listings/${body.id}`)).status, 404)
  })

  test('admin gỡ được bài ở bất kỳ tòa nào', async () => {
    const { body } = await post()
    assert.equal((await remove('admin', body.id)).status, 200)
  })

  test('báo cáo: người cùng tòa báo được một lần; không báo bài của mình, bài tòa khác; quản lý không báo', async () => {
    const { body } = await post()
    const report = (who, reason = 'Giá ảo, nghi lừa đảo') =>
      call(who, 'post', `/api/market/listings/${body.id}/report`, { reason })

    assert.equal((await report('buyer')).status, 201)
    assert.equal((await report('buyer')).status, 409)
    assert.equal((await report('seller')).status, 400)
    assert.equal((await report('tenantB')).status, 404)
    for (const who of ['managerA', 'admin', 'former']) assert.equal((await report(who)).status, 403, who)
    assert.equal((await report('buyer2', 'a')).status, 400)
    assert.equal((await notificationsOf('managerA', 'LISTING_REPORTED')).length, 1)
  })

  test('hàng chờ báo cáo: quản lý đúng tòa xem được; bỏ qua hoặc gỡ bài; xử lý một lần', async () => {
    const { body } = await post()
    const other = (await post('seller', { title: 'Đèn bàn' })).body
    await call('buyer', 'post', `/api/market/listings/${body.id}/report`, { reason: 'Nghi lừa đảo' })
    await call('buyer2', 'post', `/api/market/listings/${body.id}/report`, { reason: 'Giá vô lý' })
    await call('buyer', 'post', `/api/market/listings/${other.id}/report`, { reason: 'Sai danh mục' })

    const queue = (who, q = '') => call(who, 'get', `/api/market/reports?buildingId=${A.id}${q}`)
    const list = await queue('managerA')
    assert.equal(list.status, 200)
    assert.equal(list.body.total, 3)
    for (const who of ['buyer', 'seller', 'former']) assert.equal((await queue(who)).status, 403, who)
    assert.equal((await queue('managerB')).status, 403)
    assert.equal((await queue('admin')).status, 200)
    assert.equal((await call('managerA', 'get', '/api/market/reports')).status, 400)

    const resolve = (who, id, data) => call(who, 'post', `/api/market/reports/${id}/resolve`, data)
    const sameListing = list.body.items.filter((r) => r.listing.id === body.id)
    const dismiss = list.body.items.find((r) => r.listing.id === other.id)

    assert.equal((await resolve('buyer', dismiss.id, { action: 'dismiss' })).status, 403)
    assert.equal((await resolve('managerB', dismiss.id, { action: 'dismiss' })).status, 403)
    assert.equal((await resolve('managerA', dismiss.id, { action: 'dismiss' })).status, 200)
    assert.equal((await resolve('managerA', dismiss.id, { action: 'dismiss' })).status, 409)
    assert.equal((await prisma.listing.findUniqueOrThrow({ where: { id: other.id } })).status, 'ACTIVE')

    assert.equal((await resolve('managerA', sameListing[0].id, { action: 'remove' })).status, 400) // thiếu lý do
    assert.equal((await resolve('managerA', sameListing[0].id, { action: 'remove', reason: 'Lừa đảo' })).status, 200)
    assert.equal((await prisma.listing.findUniqueOrThrow({ where: { id: body.id } })).status, 'REMOVED')
    // Gỡ bài đóng luôn mọi báo cáo của bài đó
    assert.equal(await prisma.listingReport.count({ where: { status: 'OPEN' } }), 0)
    assert.equal((await resolve('managerA', sameListing[1].id, { action: 'dismiss' })).status, 409)
    assert.equal((await queue('managerA')).body.total, 0)
  })

  test('báo lại bài đã bị bỏ qua thì mở lại báo cáo', async () => {
    const { body } = await post()
    const send = () => call('buyer', 'post', `/api/market/listings/${body.id}/report`, { reason: 'Vẫn nghi ngờ' })
    await send()
    const id = (await prisma.listingReport.findFirstOrThrow()).id
    await call('managerA', 'post', `/api/market/reports/${id}/resolve`, { action: 'dismiss' })
    assert.equal((await send()).status, 201)
    assert.equal((await prisma.listingReport.findUniqueOrThrow({ where: { id } })).status, 'OPEN')
  })
})

describe('Tin nhắn kèm thẻ bài đăng', () => {
  test('gắn thẻ bài vào chat riêng; không gắn vào nhóm chung, bài tòa khác hay bài không còn bán', async () => {
    const { body } = await post()
    const dm = await createDirectConversation(as.buyer, users.seller)
    const send = (conversationId, extra) =>
      call('buyer', 'post', `/api/chat/conversations/${conversationId}/messages`, { body: 'Còn không bạn?', ...extra })

    const ok = await send(dm, { listingId: body.id })
    assert.equal(ok.status, 201, JSON.stringify(ok.body))
    assert.equal(ok.body.listing.id, body.id)
    assert.equal(ok.body.listing.title, 'Quạt đứng Senko')

    const list = await call('seller', 'get', `/api/chat/conversations/${dm}/messages`)
    assert.equal(list.body.items[0].listing.id, body.id)

    const group = (await call('buyer', 'get', '/api/chat/conversations')).body.items.find((c) => c.type === 'BUILDING')
    assert.equal((await send(group.id, { listingId: body.id })).status, 400)
    assert.equal((await send(dm, { listingId: 999999 })).status, 400)
    const inB = await prisma.listing.create({
      data: {
        buildingId: B.id,
        sellerId: users.tenantB.id,
        category: 'OTHER',
        title: 'Bài tòa B',
        price: 0,
        quantity: 1,
        expiresAt: new Date(Date.now() + DAY),
      },
    })
    assert.equal((await send(dm, { listingId: inB.id })).status, 400)
    await call('seller', 'post', `/api/market/listings/${body.id}/withdraw`)
    assert.equal((await send(dm, { listingId: body.id })).status, 400)
  })
})

describe('Dọn dẹp và ẩn danh', () => {
  test('ảnh của bài đã kết thúc quá 60 ngày bị xóa; bài đang bán và bài mới kết thúc thì giữ', async () => {
    const make = async (extra = {}) => {
      const img = await upload('seller', JPEG)
      return (await post('seller', { mediaIds: [img.body.id], ...extra })).body
    }
    const oldDone = await make()
    const recentDone = await make()
    const active = await make()
    await call('seller', 'post', `/api/market/listings/${oldDone.id}/withdraw`)
    await call('seller', 'post', `/api/market/listings/${recentDone.id}/withdraw`)
    await prisma.$executeRaw`UPDATE "Listing" SET "updatedAt" = now() - interval '61 days' WHERE id = ${oldDone.id}`

    assert.equal(await cleanupOldListingMedia(new Date()), 1)
    assert.equal(await prisma.mediaFile.count({ where: { listingId: oldDone.id } }), 0)
    assert.equal(await prisma.mediaFile.count({ where: { listingId: recentDone.id } }), 1)
    assert.equal(await prisma.mediaFile.count({ where: { listingId: active.id } }), 1)
  })

  test('ẩn danh tài khoản xóa mô tả bài đăng và lý do báo cáo', async () => {
    const listing = await prisma.listing.create({
      data: {
        buildingId: A.id,
        sellerId: users.former.id,
        category: 'OTHER',
        title: 'Ghế gấp',
        description: 'Liên hệ 0912345678',
        price: 0,
        quantity: 1,
        status: 'WITHDRAWN',
        expiresAt: new Date(Date.now() - DAY),
      },
    })
    const other = await post()
    await prisma.listingReport.create({
      data: { listingId: other.body.id, reporterId: users.former.id, reason: 'Số tôi là 0987654321' },
    })
    assert.equal(await anonymizeUser(users.former.id, new Date(Date.UTC(2026, 10, 24))), true)
    assert.equal((await prisma.listing.findUniqueOrThrow({ where: { id: listing.id } })).description, '')
    assert.equal((await prisma.listingReport.findFirstOrThrow()).reason.includes('0987'), false)
  })
})
