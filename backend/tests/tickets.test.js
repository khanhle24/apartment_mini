import assert from 'node:assert/strict'
import { beforeEach, describe, test } from 'node:test'
import { prisma, resetDb } from './helpers/db.js'
import { createBuilding, createManager, createTenant, createUser, loginAs } from './helpers/factory.js'
import { JPEG, MP4 } from './helpers/media-fixtures.js'

let A, B, users, as, room101
const call = (who, method, url, body) =>
  as[who].agent[method](url)
    .set({ Authorization: `Bearer ${as[who].token}` })
    .send(body)
const upload = (who, buf, name = 'a.jpg') =>
  as[who].agent
    .post('/api/media')
    .set({ Authorization: `Bearer ${as[who].token}` })
    .attach('file', buf, name)

const BODY = { title: 'Bóng đèn phòng khách cháy', description: 'Đèn không sáng từ tối qua', category: 'ELECTRICITY' }
const create = (who = 'tenantA', extra = {}) => call(who, 'post', '/api/tickets', { ...BODY, ...extra })

beforeEach(async () => {
  await resetDb()
  A = await createBuilding('Tòa A')
  B = await createBuilding('Tòa B')
  users = {
    admin: await createUser({ role: 'ADMIN' }),
    managerA: await createManager(A),
    managerA2: await createManager(A),
    managerB: await createManager(B),
    tenantA: await createTenant(A, { roomCode: 'P101' }),
    other: await createTenant(A, { roomCode: 'P102' }),
    tenantB: await createTenant(B, { roomCode: 'P201' }),
    former: await createTenant(A, { roomCode: 'P103', status: 'LEFT' }),
  }
  room101 = await prisma.room.findFirstOrThrow({ where: { buildingId: A.id, code: 'P101' } })
  // Người ở cùng phòng P101 với tenantA
  users.mate = await createUser({ fullName: 'Bạn cùng phòng' })
  const contract = await prisma.contract.findFirstOrThrow({ where: { roomId: room101.id } })
  await prisma.contractMember.create({
    data: { contractId: contract.id, userId: users.mate.id, joinedOn: new Date(Date.UTC(2026, 0, 1)) },
  })
  as = {}
  for (const key of Object.keys(users)) as[key] = await loginAs(users[key])
})

const notificationsOf = (who, type) =>
  prisma.notification.findMany({ where: { userId: users[who].id, ...(type && { type }) } })

describe('Tạo phiếu và quyền xem', () => {
  test('người thuê đang ở tạo được phiếu cho phòng mình; quản lý, admin, người đã chuyển đi, chưa đăng nhập thì không', async () => {
    const res = await create()
    assert.equal(res.status, 201, JSON.stringify(res.body))
    assert.equal(res.body.status, 'NEW')
    assert.equal(res.body.priority, 'NORMAL')
    assert.equal(res.body.room.code, 'P101')
    assert.equal(res.body.createdBy.id, users.tenantA.id)

    assert.equal((await create('managerA')).status, 403)
    assert.equal((await create('admin')).status, 403)
    assert.equal((await create('former')).status, 403)
    assert.equal((await as.admin.agent.post('/api/tickets').send(BODY)).status, 401)
  })

  test('phòng và tòa lấy từ lượt ở, không nhận từ body', async () => {
    const res = await create('tenantA', { roomId: 999, buildingId: B.id, createdById: users.other.id })
    assert.equal(res.status, 201)
    const row = await prisma.ticket.findUniqueOrThrow({ where: { id: res.body.id } })
    assert.equal(row.roomId, room101.id)
    assert.equal(row.buildingId, A.id)
    assert.equal(row.createdById, users.tenantA.id)
  })

  test('kiểm tra dữ liệu: tiêu đề ngắn, mô tả trống, loại sai, quá 5 tệp', async () => {
    assert.equal((await create('tenantA', { title: 'a' })).status, 400)
    assert.equal((await create('tenantA', { description: ' ' })).status, 400)
    assert.equal((await create('tenantA', { category: 'GAS' })).status, 400)
    assert.equal((await create('tenantA', { mediaIds: [1, 2, 3, 4, 5, 6] })).status, 400)
  })

  test('ma trận xem: phòng mình và bạn cùng phòng thấy; phòng khác, tòa khác không; quản lý đúng tòa thấy', async () => {
    const t = (await create()).body
    for (const who of ['tenantA', 'mate', 'managerA', 'managerA2', 'admin']) {
      assert.equal((await call(who, 'get', `/api/tickets/${t.id}`)).status, 200, who)
    }
    for (const who of ['other', 'tenantB']) {
      assert.equal((await call(who, 'get', `/api/tickets/${t.id}`)).status, 404, who)
    }
    assert.equal((await call('managerB', 'get', `/api/tickets/${t.id}`)).status, 403)
    assert.equal((await call('former', 'get', `/api/tickets/${t.id}`)).status, 403)
    assert.equal((await call('tenantA', 'get', '/api/tickets/999999')).status, 404)
  })

  test('danh sách: người thuê chỉ thấy phiếu phòng mình (không ép được tòa khác); quản lý phải chọn tòa mình', async () => {
    await create('tenantA')
    await create('other')
    await create('tenantB')
    const mine = await call('tenantA', 'get', `/api/tickets?buildingId=${B.id}`)
    assert.equal(mine.body.total, 1)
    assert.equal(mine.body.items[0].room.code, 'P101')
    assert.equal((await call('mate', 'get', '/api/tickets')).body.total, 1)

    assert.equal((await call('managerA', 'get', '/api/tickets')).status, 400)
    assert.equal((await call('managerA', 'get', `/api/tickets?buildingId=${B.id}`)).status, 403)
    const a = await call('managerA', 'get', `/api/tickets?buildingId=${A.id}`)
    assert.equal(a.body.total, 2)
    assert.deepEqual(a.body.summary, { NEW: 2, IN_PROGRESS: 0, DONE: 0, REJECTED: 0 })
    assert.equal((await call('admin', 'get', `/api/tickets?buildingId=${B.id}`)).body.total, 1)
  })

  test('phiếu gấp lên đầu; lọc theo trạng thái, loại, từ khóa', async () => {
    await create('tenantA', { title: 'Vòi nước rỉ', category: 'WATER' })
    await create('other', { title: 'Mất mạng', category: 'INTERNET', priority: 'URGENT' })
    const all = await call('managerA', 'get', `/api/tickets?buildingId=${A.id}`)
    assert.equal(all.body.items[0].priority, 'URGENT')
    assert.equal((await call('managerA', 'get', `/api/tickets?buildingId=${A.id}&category=WATER`)).body.total, 1)
    assert.equal((await call('managerA', 'get', `/api/tickets?buildingId=${A.id}&q=mất`)).body.total, 1)
    assert.equal((await call('managerA', 'get', `/api/tickets?buildingId=${A.id}&q=P102`)).body.total, 1)
    assert.equal((await call('managerA', 'get', `/api/tickets?buildingId=${A.id}&status=DONE`)).body.total, 0)
  })
})

describe('Ảnh / video đính kèm', () => {
  test('gắn tệp đã tải lên; chi tiết trả đường dẫn có chữ ký tải được; người ngoài không thấy tệp', async () => {
    const img = (await upload('tenantA', JPEG)).body
    const vid = (await upload('tenantA', MP4, 'v.mp4')).body
    const res = await create('tenantA', { mediaIds: [img.id, vid.id] })
    assert.equal(res.status, 201, JSON.stringify(res.body))
    assert.deepEqual(
      res.body.media.map((m) => m.kind),
      ['IMAGE', 'VIDEO'],
    )
    const file = await as.admin.agent.get(res.body.media[0].url)
    assert.equal(file.status, 200)
    assert.equal((await prisma.mediaFile.findUniqueOrThrow({ where: { id: img.id } })).ticketId, res.body.id)
    // Người phòng khác không xem được phiếu nên không lấy được đường dẫn tệp
    assert.equal((await call('other', 'get', `/api/tickets/${res.body.id}`)).status, 404)
  })

  test('không gắn được tệp của người khác, tệp của tòa khác, tệp đã dùng, tệp không tồn tại', async () => {
    const mine = (await upload('tenantA', JPEG)).body
    const theirs = (await upload('other', JPEG)).body
    assert.equal((await create('tenantA', { mediaIds: [theirs.id] })).status, 400)
    assert.equal((await create('tenantA', { mediaIds: [999999] })).status, 400)
    assert.equal(await prisma.ticket.count(), 0, 'lỗi tệp thì không tạo phiếu')

    const ok = await create('tenantA', { mediaIds: [mine.id] })
    assert.equal(ok.status, 201)
    assert.equal((await create('mate', { mediaIds: [mine.id] })).status, 400, 'đã gắn vào phiếu khác')
    const staffFile = (
      await as.managerA.agent
        .post('/api/media')
        .set({ Authorization: `Bearer ${as.managerA.token}` })
        .field('buildingId', A.id)
        .attach('file', JPEG, 'a.jpg')
    ).body
    assert.equal((await create('tenantA', { mediaIds: [staffFile.id] })).status, 400)
  })
})

describe('Xử lý phiếu', () => {
  test('Mới → Đang xử lý → Hoàn thành; ghi người xử lý, thời điểm, audit và báo người tạo', async () => {
    const t = (await create()).body
    const start = await call('managerA', 'post', `/api/tickets/${t.id}/status`, { action: 'start' })
    assert.equal(start.status, 200, JSON.stringify(start.body))
    assert.equal(start.body.status, 'IN_PROGRESS')
    assert.equal(start.body.assignee.id, users.managerA.id)

    const done = await call('managerA2', 'post', `/api/tickets/${t.id}/status`, { action: 'done' })
    assert.equal(done.body.status, 'DONE')
    assert.ok(done.body.resolvedAt)
    assert.equal(done.body.assignee.id, users.managerA.id, 'người nhận xử lý không bị đổi')

    assert.equal((await notificationsOf('tenantA', 'TICKET_UPDATED')).length, 2)
    assert.equal(await prisma.auditLog.count({ where: { action: 'TICKET_STATUS_CHANGED' } }), 2)
  })

  test('từ chối bắt buộc lý do và lý do được báo cho người tạo; phiếu đã kết thúc không đổi được nữa', async () => {
    const t = (await create()).body
    assert.equal((await call('managerA', 'post', `/api/tickets/${t.id}/status`, { action: 'reject' })).status, 400)
    const res = await call('managerA', 'post', `/api/tickets/${t.id}/status`, {
      action: 'reject',
      reason: 'Thuộc phần chủ nhà tự sửa',
    })
    assert.equal(res.body.status, 'REJECTED')
    assert.equal(res.body.rejectReason, 'Thuộc phần chủ nhà tự sửa')
    const n = (await notificationsOf('tenantA', 'TICKET_UPDATED'))[0]
    assert.equal(n.body, 'Thuộc phần chủ nhà tự sửa')

    for (const action of ['start', 'done']) {
      assert.equal((await call('managerA', 'post', `/api/tickets/${t.id}/status`, { action })).status, 409, action)
    }
    assert.equal(
      (await call('managerA', 'post', `/api/tickets/${t.id}/status`, { action: 'reject', reason: 'lại từ chối' }))
        .status,
      409,
    )
  })

  test('ma trận quyền đổi trạng thái / hẹn giờ: chỉ quản lý đúng tòa', async () => {
    const t = (await create()).body
    const url = `/api/tickets/${t.id}/status`
    for (const who of ['tenantA', 'mate', 'other', 'tenantB', 'former']) {
      assert.equal((await call(who, 'post', url, { action: 'start' })).status, 403, who)
      assert.equal(
        (await call(who, 'put', `/api/tickets/${t.id}/appointment`, { appointmentAt: null })).status,
        403,
        who,
      )
    }
    assert.equal((await call('managerB', 'post', url, { action: 'start' })).status, 403)
    assert.equal(
      (await call('managerB', 'put', `/api/tickets/${t.id}/appointment`, { appointmentAt: null })).status,
      403,
    )
    assert.equal((await call('managerA', 'post', url, { action: 'bay' })).status, 400)
    assert.equal((await call('admin', 'post', url, { action: 'start' })).status, 200)
    assert.equal((await prisma.ticket.findUniqueOrThrow({ where: { id: t.id } })).status, 'IN_PROGRESS')
  })

  test('hai quản lý bấm cùng lúc: chỉ một thao tác thành công', async () => {
    const t = (await create()).body
    const results = await Promise.all([
      call('managerA', 'post', `/api/tickets/${t.id}/status`, { action: 'reject', reason: 'Từ chối bởi A' }),
      call('managerA2', 'post', `/api/tickets/${t.id}/status`, { action: 'done' }),
    ])
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409])
  })

  test('hẹn giờ vào phòng: đặt, xóa, báo người tạo; phiếu đã kết thúc thì không hẹn được', async () => {
    const t = (await create()).body
    const at = new Date(Date.now() + 86_400_000).toISOString()
    const res = await call('managerA', 'put', `/api/tickets/${t.id}/appointment`, { appointmentAt: at })
    assert.equal(res.status, 200, JSON.stringify(res.body))
    assert.equal(new Date(res.body.appointmentAt).toISOString(), at)
    assert.equal((await notificationsOf('tenantA', 'TICKET_UPDATED')).length, 1)
    const cleared = await call('managerA', 'put', `/api/tickets/${t.id}/appointment`, { appointmentAt: null })
    assert.equal(cleared.body.appointmentAt, null)
    assert.equal(
      (await call('managerA', 'put', `/api/tickets/${t.id}/appointment`, { appointmentAt: 'ngày mai' })).status,
      400,
    )
    await call('managerA', 'post', `/api/tickets/${t.id}/status`, { action: 'done' })
    assert.equal((await call('managerA', 'put', `/api/tickets/${t.id}/appointment`, { appointmentAt: at })).status, 409)
  })
})

describe('Báo cho đúng người', () => {
  test('phiếu mới báo quản lý của tòa (không báo tòa khác); phiếu gấp ghi rõ', async () => {
    await create('tenantA', { priority: 'URGENT' })
    const got = await notificationsOf('managerA', 'TICKET_NEW')
    assert.equal(got.length, 1)
    assert.match(got[0].title, /gấp/)
    assert.equal((await notificationsOf('managerA2', 'TICKET_NEW')).length, 1)
    assert.equal((await notificationsOf('managerB')).length, 0)
    assert.equal((await notificationsOf('tenantA')).length, 0)
  })

  test('bình luận: người thuê → quản lý (người đã nhận xử lý nếu có); quản lý → người tạo phiếu; không tự báo mình', async () => {
    const t = (await create()).body
    assert.equal(
      (await call('mate', 'post', `/api/tickets/${t.id}/comments`, { body: 'Mình cũng thấy vậy' })).status,
      201,
    )
    assert.equal((await notificationsOf('managerA', 'TICKET_COMMENT')).length, 1)
    assert.equal((await notificationsOf('managerA2', 'TICKET_COMMENT')).length, 1)

    await call('managerA', 'post', `/api/tickets/${t.id}/status`, { action: 'start' })
    await call('tenantA', 'post', `/api/tickets/${t.id}/comments`, { body: 'Bao giờ anh qua?' })
    assert.equal((await notificationsOf('managerA', 'TICKET_COMMENT')).length, 2, 'người đã nhận xử lý được báo')
    assert.equal((await notificationsOf('managerA2', 'TICKET_COMMENT')).length, 1, 'quản lý khác không bị báo thêm')

    const reply = await call('managerA', 'post', `/api/tickets/${t.id}/comments`, { body: 'Chiều nay 3h nhé' })
    assert.equal(reply.body.comments.length, 3)
    assert.equal(reply.body.comments[2].author.role, 'MANAGER')
    assert.equal((await notificationsOf('tenantA', 'TICKET_COMMENT')).length, 1)
    assert.equal((await notificationsOf('mate', 'TICKET_COMMENT')).length, 0)
  })

  test('bình luận: phòng khác, tòa khác, người đã chuyển đi không bình luận được; nội dung trống hoặc quá dài bị từ chối', async () => {
    const t = (await create()).body
    const url = `/api/tickets/${t.id}/comments`
    assert.equal((await call('other', 'post', url, { body: 'xin chào' })).status, 404)
    assert.equal((await call('tenantB', 'post', url, { body: 'xin chào' })).status, 404)
    assert.equal((await call('managerB', 'post', url, { body: 'xin chào' })).status, 403)
    assert.equal((await call('former', 'post', url, { body: 'xin chào' })).status, 403)
    assert.equal((await call('tenantA', 'post', url, { body: '  ' })).status, 400)
    assert.equal((await call('tenantA', 'post', url, { body: 'x'.repeat(1001) })).status, 400)
  })
})

describe('Đánh giá', () => {
  test('chỉ người tạo phiếu, chỉ khi đã hoàn thành, chỉ một lần, 1–5 sao; báo người xử lý', async () => {
    const t = (await create()).body
    const url = `/api/tickets/${t.id}/rating`
    assert.equal((await call('tenantA', 'post', url, { rating: 5 })).status, 409, 'chưa hoàn thành')
    await call('managerA', 'post', `/api/tickets/${t.id}/status`, { action: 'start' })
    await call('managerA', 'post', `/api/tickets/${t.id}/status`, { action: 'done' })

    assert.equal((await call('mate', 'post', url, { rating: 5 })).status, 403, 'bạn cùng phòng không phải người tạo')
    assert.equal((await call('managerA', 'post', url, { rating: 5 })).status, 403)
    assert.equal((await call('other', 'post', url, { rating: 5 })).status, 404)
    assert.equal((await call('tenantA', 'post', url, { rating: 0 })).status, 400)
    assert.equal((await call('tenantA', 'post', url, { rating: 6 })).status, 400)
    assert.equal((await call('tenantA', 'post', url, { rating: 3.5 })).status, 400)

    const ok = await call('tenantA', 'post', url, { rating: 4, comment: 'Nhanh gọn' })
    assert.equal(ok.status, 200, JSON.stringify(ok.body))
    assert.equal(ok.body.rating, 4)
    assert.equal(ok.body.ratingComment, 'Nhanh gọn')
    assert.equal((await call('tenantA', 'post', url, { rating: 1 })).status, 409, 'chỉ đánh giá một lần')
    assert.equal((await notificationsOf('managerA', 'TICKET_RATED')).length, 1)
  })

  test('phiếu bị từ chối không đánh giá được', async () => {
    const t = (await create()).body
    await call('managerA', 'post', `/api/tickets/${t.id}/status`, { action: 'reject', reason: 'Không thuộc phạm vi' })
    assert.equal((await call('tenantA', 'post', `/api/tickets/${t.id}/rating`, { rating: 1 })).status, 409)
  })
})

describe('Ẩn danh người đã chuyển đi', () => {
  test('xóa ảnh/video họ tải lên, nội dung bình luận và lời đánh giá; giữ phiếu', async () => {
    const { anonymizeUser } = await import('../src/modules/users/anonymize.service.js')
    const img = (await upload('tenantA', JPEG)).body
    const t = (await create('tenantA', { mediaIds: [img.id] })).body
    await call('tenantA', 'post', `/api/tickets/${t.id}/comments`, { body: 'Số điện thoại mình 0912345678' })
    await call('managerA', 'post', `/api/tickets/${t.id}/status`, { action: 'done' })
    await call('tenantA', 'post', `/api/tickets/${t.id}/rating`, { rating: 5, comment: 'Cảm ơn anh Ba' })

    // Cho người này đã chuyển đi từ lâu
    await prisma.contractMember.updateMany({
      where: { userId: users.tenantA.id },
      data: { status: 'LEFT', leftOn: new Date(Date.UTC(2026, 0, 5)) },
    })
    assert.equal(await anonymizeUser(users.tenantA.id), true)

    assert.equal(await prisma.mediaFile.count(), 0)
    const ticket = await prisma.ticket.findUniqueOrThrow({ where: { id: t.id } })
    assert.equal(ticket.ratingComment, null)
    assert.equal(ticket.rating, 5)
    const comment = await prisma.ticketComment.findFirstOrThrow({ where: { ticketId: t.id } })
    assert.ok(!comment.body.includes('0912345678'))
  })
})

describe('Thứ tự danh sách', () => {
  test('phiếu còn mở lên trước; phiếu gấp đã hoàn thành không chiếm đầu danh sách', async () => {
    const urgentOld = (await create('tenantA', { title: 'Gấp đã xong', priority: 'URGENT' })).body
    await call('managerA', 'post', `/api/tickets/${urgentOld.id}/status`, { action: 'done' })
    await create('other', { title: 'Phiếu thường mới' })
    await create('mate', { title: 'Phiếu gấp mới', priority: 'URGENT' })
    const res = await call('managerA', 'get', `/api/tickets?buildingId=${A.id}`)
    assert.deepEqual(
      res.body.items.map((t) => t.title),
      ['Phiếu gấp mới', 'Phiếu thường mới', 'Gấp đã xong'],
    )
  })
})
