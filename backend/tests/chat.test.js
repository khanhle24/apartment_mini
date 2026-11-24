import assert from 'node:assert/strict'
import { beforeEach, describe, test } from 'node:test'
import { cleanBody, groupRecipientIds } from '../src/modules/chat/chat.service.js'
import { anonymizeUser } from '../src/modules/users/anonymize.service.js'
import { prisma, resetDb } from './helpers/db.js'
import { createBuilding, createManager, createTenant, createUser, loginAs } from './helpers/factory.js'

let A, B, users, as
const call = (who, method, url, body) =>
  as[who].agent[method](url)
    .set({ Authorization: `Bearer ${as[who].token}` })
    .send(body)

/** Id nhóm chung của tòa A, lấy qua API (nhóm được tạo khi mở lần đầu). */
const groupId = async (who = 'tenantA') => {
  const res = await call(
    who,
    'get',
    who.startsWith('manager') ? `/api/chat/conversations?buildingId=${A.id}` : '/api/chat/conversations',
  )
  assert.equal(res.status, 200, JSON.stringify(res.body))
  return res.body.items.find((c) => c.type === 'BUILDING').id
}
const say = (who, id, body) => call(who, 'post', `/api/chat/conversations/${id}/messages`, { body })
const directId = async (who, otherKey, extra = {}) => {
  const res = await call(who, 'post', '/api/chat/direct', { userId: users[otherKey].id, ...extra })
  assert.equal(res.status, 200, JSON.stringify(res.body))
  return res.body.id
}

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
    third: await createTenant(A, { roomCode: 'P103' }),
    tenantB: await createTenant(B, { roomCode: 'P201' }),
    former: await createTenant(A, { roomCode: 'P104', status: 'LEFT' }),
  }
  as = {}
  for (const key of Object.keys(users)) as[key] = await loginAs(users[key])
})

describe('Quyền vào chat (ma trận)', () => {
  test('người đang ở và quản lý đúng tòa mở được danh sách; admin, người đã chuyển đi, chưa đăng nhập thì không', async () => {
    assert.equal((await call('tenantA', 'get', '/api/chat/conversations')).status, 200)
    assert.equal((await call('managerA', 'get', `/api/chat/conversations?buildingId=${A.id}`)).status, 200)
    // Quản lý chỉ phụ trách một tòa thì không cần chỉ rõ
    assert.equal((await call('managerA', 'get', '/api/chat/conversations')).status, 200)
    assert.equal((await call('admin', 'get', '/api/chat/conversations')).status, 403)
    assert.equal((await call('former', 'get', '/api/chat/conversations')).status, 403)
    assert.equal((await as.tenantA.agent.get('/api/chat/conversations')).status, 401)
  })

  test('quản lý tòa khác không vào được chat tòa này; người thuê không chọn được tòa qua query', async () => {
    assert.equal((await call('managerB', 'get', `/api/chat/conversations?buildingId=${A.id}`)).status, 403)
    const mine = await call('tenantB', 'get', `/api/chat/conversations?buildingId=${A.id}`)
    assert.equal(mine.status, 200)
    assert.equal(mine.body.buildingId, B.id)
  })

  test('chưa đồng ý quyền riêng tư thì bị chặn', async () => {
    const fresh = await createUser({ onboarded: false })
    const client = await loginAs(fresh)
    const res = await client.agent.get('/api/chat/unread').set(client.auth)
    assert.equal(res.status, 403)
  })
})

describe('Nhóm chung của tòa', () => {
  test('người đang ở gửi tin, mọi người cùng tòa đọc được, tòa khác thì không', async () => {
    const id = await groupId()
    const sent = await say('tenantA', id, 'Chào mọi người')
    assert.equal(sent.status, 201, JSON.stringify(sent.body))
    assert.equal(sent.body.senderId, users.tenantA.id)
    assert.equal(sent.body.senderRoom, 'P101')

    for (const who of ['other', 'third']) {
      const list = await call(who, 'get', `/api/chat/conversations/${id}/messages`)
      assert.equal(list.status, 200)
      assert.equal(list.body.items[0].body, 'Chào mọi người')
    }
    const asManager = await call('managerA', 'get', `/api/chat/conversations/${id}/messages`)
    assert.equal(asManager.status, 200)

    for (const who of ['tenantB', 'managerB']) {
      assert.equal((await call(who, 'get', `/api/chat/conversations/${id}/messages`)).status, 404, who)
      assert.equal((await say(who, id, 'xâm nhập')).status, 404, who)
    }
    assert.equal((await call('former', 'get', `/api/chat/conversations/${id}/messages`)).status, 403)
    assert.equal((await say('admin', id, 'xin chào')).status, 403)
  })

  test('người gửi lấy từ token, không nhận từ body', async () => {
    const id = await groupId()
    const res = await call('tenantA', 'post', `/api/chat/conversations/${id}/messages`, {
      body: 'xin chào',
      senderId: users.other.id,
    })
    assert.equal(res.status, 201)
    assert.equal(res.body.senderId, users.tenantA.id)
  })

  test('tin là văn bản thuần: giữ nguyên thẻ HTML, bỏ ký tự điều khiển, từ chối rỗng hoặc quá dài', async () => {
    const id = await groupId()
    const html = await say('tenantA', id, '<img src=x onerror=alert(1)>\u0000 a‮b')
    assert.equal(html.status, 201)
    assert.equal(html.body.body, '<img src=x onerror=alert(1)> ab')
    assert.equal((await say('tenantA', id, '   ')).status, 400)
    assert.equal((await say('tenantA', id, 'a'.repeat(2001))).status, 400)
    assert.equal((await say('tenantA', id, 'a'.repeat(2000))).status, 201)
  })

  test('giới hạn 20 tin mỗi phút cho mỗi tài khoản', async () => {
    const id = await groupId()
    for (let i = 0; i < 20; i++) assert.equal((await say('tenantA', id, `tin ${i}`)).status, 201)
    assert.equal((await say('tenantA', id, 'tin thứ 21')).status, 429)
    // Người khác không bị ảnh hưởng
    assert.equal((await say('other', id, 'vẫn gửi được')).status, 201)
  })

  test('tải tin cũ theo con trỏ: mới nhất trước, có hasMore', async () => {
    const id = await groupId()
    for (let i = 1; i <= 35; i++) {
      await prisma.message.create({ data: { conversationId: id, senderId: users.other.id, body: `tin ${i}` } })
    }
    const first = await call('tenantA', 'get', `/api/chat/conversations/${id}/messages`)
    assert.equal(first.body.items.length, 30)
    assert.equal(first.body.items[0].body, 'tin 35')
    assert.equal(first.body.hasMore, true)
    const oldest = first.body.items.at(-1).id
    const second = await call('tenantA', 'get', `/api/chat/conversations/${id}/messages?before=${oldest}`)
    assert.equal(second.body.items.length, 5)
    assert.equal(second.body.items.at(-1).body, 'tin 1')
    assert.equal(second.body.hasMore, false)
  })

  test('đếm tin chưa đọc: tin của mình không tính, đánh dấu đã đọc thì về 0', async () => {
    const id = await groupId()
    await groupId('other')
    await say('tenantA', id, 'một')
    await say('tenantA', id, 'hai')
    assert.equal((await call('tenantA', 'get', '/api/chat/unread')).body.count, 0)
    assert.equal((await call('other', 'get', '/api/chat/unread')).body.count, 2)

    const list = await call('other', 'get', '/api/chat/conversations')
    assert.equal(list.body.items[0].unread, 2)
    assert.equal(list.body.items[0].last.body, 'hai')

    assert.equal((await call('other', 'post', `/api/chat/conversations/${id}/read`)).status, 200)
    assert.equal((await call('other', 'get', '/api/chat/unread')).body.count, 0)
    // Người tòa khác không đánh dấu đọc được
    assert.equal((await call('tenantB', 'post', `/api/chat/conversations/${id}/read`)).status, 404)
  })

  test('người mới chuyển vào không thấy tin cũ là chưa đọc', async () => {
    const id = await groupId()
    for (let i = 0; i < 3; i++) await say('tenantA', id, `cũ ${i}`)
    const newcomer = await createTenant(A, { roomCode: 'P105' })
    as.newcomer = await loginAs(newcomer)
    assert.equal((await call('newcomer', 'get', '/api/chat/unread')).body.count, 0)
  })

  test('mỗi tòa chỉ có một nhóm dù nhiều người mở cùng lúc', async () => {
    await Promise.all(['tenantA', 'other', 'third', 'managerA'].map((who) => groupId(who)))
    assert.equal(await prisma.conversation.count({ where: { buildingId: A.id, type: 'BUILDING' } }), 1)
  })
})

describe('Quản lý ẩn tin vi phạm', () => {
  test('quản lý đúng tòa ẩn / hiện lại; người thuê xem thấy tin bị ẩn, quản lý vẫn thấy nội dung; có audit', async () => {
    const id = await groupId()
    const msg = (await say('tenantA', id, 'nội dung vi phạm')).body

    assert.equal((await call('other', 'post', `/api/chat/messages/${msg.id}/hide`)).status, 403)
    assert.equal((await call('managerB', 'post', `/api/chat/messages/${msg.id}/hide`)).status, 404)
    assert.equal((await call('admin', 'post', `/api/chat/messages/${msg.id}/hide`)).status, 403)

    assert.equal((await call('managerA', 'post', `/api/chat/messages/${msg.id}/hide`)).status, 200)
    const asTenant = (await call('other', 'get', `/api/chat/conversations/${id}/messages`)).body.items[0]
    assert.equal(asTenant.hidden, true)
    assert.equal(asTenant.body, null)
    const asManager = (await call('managerA2', 'get', `/api/chat/conversations/${id}/messages`)).body.items[0]
    assert.equal(asManager.hidden, true)
    assert.equal(asManager.body, 'nội dung vi phạm')

    const log = await prisma.auditLog.findFirstOrThrow({ where: { action: 'CHAT_MESSAGE_HIDDEN' } })
    assert.equal(log.actorId, users.managerA.id)
    assert.equal(JSON.stringify(log.meta).includes('vi phạm'), false)

    assert.equal((await call('managerA', 'delete', `/api/chat/messages/${msg.id}/hide`)).status, 200)
    assert.equal(
      (await call('other', 'get', `/api/chat/conversations/${id}/messages`)).body.items[0].body,
      'nội dung vi phạm',
    )
  })

  test('tin trong chat 1-1 là riêng tư: quản lý không ẩn được', async () => {
    const dm = await directId('tenantA', 'other')
    const msg = (await say('tenantA', dm, 'riêng tư')).body
    assert.equal((await call('managerA', 'post', `/api/chat/messages/${msg.id}/hide`)).status, 404)
  })
})

describe('Chat 1-1', () => {
  test('mở cuộc chat với người cùng tòa; mở lại từ phía kia vẫn là cuộc cũ', async () => {
    const id = await directId('tenantA', 'other')
    assert.equal(await directId('other', 'tenantA'), id)
    assert.equal(await directId('tenantA', 'other'), id)
    assert.equal(await prisma.conversation.count({ where: { type: 'DIRECT' } }), 1)

    // Nhắn với quản lý, và quản lý nhắn lại người thuê
    const withManager = await directId('tenantA', 'managerA')
    assert.equal(await directId('managerA', 'tenantA', { buildingId: A.id }), withManager)
  })

  test('không nhắn được với người tòa khác, người đã chuyển đi, admin, chính mình hay người không tồn tại', async () => {
    for (const who of ['tenantB', 'managerB', 'former', 'admin']) {
      const res = await call('tenantA', 'post', '/api/chat/direct', { userId: users[who].id })
      assert.equal(res.status, 404, who)
    }
    assert.equal((await call('tenantA', 'post', '/api/chat/direct', { userId: users.tenantA.id })).status, 400)
    assert.equal((await call('tenantA', 'post', '/api/chat/direct', { userId: 99999999 })).status, 404)
    assert.equal(
      (await call('managerB', 'post', '/api/chat/direct', { userId: users.tenantA.id, buildingId: A.id })).status,
      403,
    )
    assert.equal((await call('admin', 'post', '/api/chat/direct', { userId: users.tenantA.id })).status, 403)
  })

  test('chỉ hai người trong cuộc đọc và gửi được; quản lý và người cùng tòa không đọc trộm', async () => {
    const id = await directId('tenantA', 'other')
    assert.equal((await say('tenantA', id, 'chuyện riêng')).status, 201)
    assert.equal((await say('other', id, 'ok nhé')).status, 201)

    const mine = await call('other', 'get', `/api/chat/conversations/${id}/messages`)
    assert.deepEqual(
      mine.body.items.map((m) => m.body),
      ['ok nhé', 'chuyện riêng'],
    )
    for (const who of ['third', 'managerA', 'managerA2', 'tenantB', 'managerB']) {
      assert.equal((await call(who, 'get', `/api/chat/conversations/${id}/messages`)).status, 404, who)
      assert.equal((await say(who, id, 'chen vào')).status, 404, who)
      assert.equal((await call(who, 'post', `/api/chat/conversations/${id}/read`)).status, 404, who)
    }
    const list = await call('third', 'get', '/api/chat/conversations')
    assert.equal(list.body.items.length, 1) // chỉ có nhóm chung
  })

  test('danh sách hiện tên người kia, mã phòng, tin cuối và số tin chưa đọc', async () => {
    const id = await directId('tenantA', 'other')
    await say('tenantA', id, 'Bạn ơi')
    const list = await call('other', 'get', '/api/chat/conversations')
    const dm = list.body.items.find((c) => c.type === 'DIRECT')
    assert.equal(dm.title, users.tenantA.fullName)
    assert.equal(dm.subtitle, 'Phòng P101')
    assert.equal(dm.unread, 1)
    assert.equal(dm.last.body, 'Bạn ơi')
    assert.equal((await call('other', 'get', '/api/chat/unread')).body.count, 1)
  })

  test('khi một người chuyển đi: người đó mất quyền, người còn lại không gửi thêm được nhưng vẫn xem lại lịch sử', async () => {
    const id = await directId('tenantA', 'other')
    await say('tenantA', id, 'trước khi đi')
    await prisma.contractMember.updateMany({
      where: { userId: users.other.id },
      data: { status: 'LEFT', leftOn: new Date(Date.UTC(2026, 10, 1)) },
    })
    await prisma.conversationMember.updateMany({ where: { userId: users.other.id }, data: { leftAt: new Date() } })

    const gone = as.other
    assert.equal((await gone.agent.get(`/api/chat/conversations/${id}/messages`).set(gone.auth)).status, 403)
    const send = await say('tenantA', id, 'còn đó không?')
    assert.equal(send.status, 400)
    assert.match(send.body.error, /chuyển đi/)
    assert.equal((await call('tenantA', 'get', `/api/chat/conversations/${id}/messages`)).status, 200)
    // Không mở lại chat với người đã đi
    assert.equal((await call('tenantA', 'post', '/api/chat/direct', { userId: users.other.id })).status, 404)
  })
})

describe('Danh bạ nhắn riêng', () => {
  test('chỉ người cùng tòa; có tên và mã phòng, không có SĐT; tìm theo tên hoặc mã phòng', async () => {
    const res = await call('tenantA', 'get', '/api/chat/people')
    assert.equal(res.status, 200)
    const ids = res.body.items.map((p) => p.id)
    assert.ok(ids.includes(users.other.id) && ids.includes(users.managerA.id))
    for (const excluded of ['tenantA', 'tenantB', 'managerB', 'former', 'admin']) {
      assert.equal(ids.includes(users[excluded].id), false, excluded)
    }
    assert.equal(JSON.stringify(res.body).includes(users.other.phone), false)
    assert.equal(res.body.items.find((p) => p.id === users.other.id).roomCode, 'P102')

    const byRoom = await call('tenantA', 'get', '/api/chat/people?q=P103')
    assert.deepEqual(
      byRoom.body.items.map((p) => p.id),
      [users.third.id],
    )
    assert.equal((await call('admin', 'get', '/api/chat/people')).status, 403)
    assert.equal((await call('managerB', 'get', `/api/chat/people?buildingId=${A.id}`)).status, 403)
  })
})

describe('Bàn giao và ẩn danh', () => {
  test('ẩn danh tài khoản xóa nội dung tin nhắn đã gửi nhưng giữ thứ tự hội thoại', async () => {
    const group = await groupId()
    // Người đã chuyển đi từng nhắn trong nhóm lúc còn ở
    const sent = await prisma.message.create({
      data: { conversationId: group, senderId: users.former.id, body: 'Số của mình là 0912345678' },
    })
    assert.equal(await anonymizeUser(users.former.id, new Date(Date.UTC(2026, 10, 24))), true)
    const after = await prisma.message.findUniqueOrThrow({ where: { id: sent.id } })
    assert.equal(after.body, '')

    const list = (await call('tenantA', 'get', `/api/chat/conversations/${group}/messages`)).body.items[0]
    assert.equal(list.removed, true)
    assert.equal(list.senderName, 'Người đã chuyển đi')
  })
})

describe('Người nhận tin realtime', () => {
  test('nhóm chung chỉ gửi cho người đang ở và quản lý của chính tòa đó', async () => {
    const ids = new Set(await groupRecipientIds(A.id))
    for (const who of ['tenantA', 'other', 'third', 'managerA', 'managerA2']) assert.ok(ids.has(users[who].id), who)
    for (const who of ['tenantB', 'managerB', 'former', 'admin']) assert.equal(ids.has(users[who].id), false, who)

    // Tài khoản bị khóa không nhận
    await prisma.user.update({ where: { id: users.third.id }, data: { isActive: false } })
    assert.equal((await groupRecipientIds(A.id)).includes(users.third.id), false)
  })

  test('làm sạch tin: giữ emoji ghép (ZWJ), bỏ ký tự điều khiển và ký tự đảo chiều chữ', () => {
    const family = '\u{1F468}‍\u{1F469}‍\u{1F467}'
    assert.equal(cleanBody(` ${family}\u0007‮ `), family)
    assert.equal(cleanBody('a\r\nb'), 'a\nb')
  })
})

describe('Số tin chưa đọc: quyền và quay lại tòa', () => {
  test('ma trận quyền của /unread', async () => {
    assert.equal((await call('tenantA', 'get', '/api/chat/unread')).status, 200)
    assert.equal((await call('managerA', 'get', '/api/chat/unread')).status, 200)
    assert.equal((await call('admin', 'get', '/api/chat/unread')).status, 403)
    assert.equal((await call('former', 'get', '/api/chat/unread')).status, 403)
    assert.equal((await as.tenantA.agent.get('/api/chat/unread')).status, 401)
  })

  test('người rời nhóm rồi quay lại không thấy tin lúc vắng mặt là chưa đọc', async () => {
    const id = await groupId('other')
    await prisma.conversationMember.update({
      where: { conversationId_userId: { conversationId: id, userId: users.other.id } },
      data: { leftAt: new Date() },
    })
    for (let i = 0; i < 3; i++) {
      await prisma.message.create({ data: { conversationId: id, senderId: users.tenantA.id, body: `lúc vắng ${i}` } })
    }
    assert.equal((await call('other', 'get', '/api/chat/unread')).body.count, 0)
    await say('tenantA', id, 'tin mới sau khi quay lại')
    assert.equal((await call('other', 'get', '/api/chat/unread')).body.count, 1)
  })
})

describe('Chặn người và giới hạn chat riêng', () => {
  const blockUser = (who, target, extra) =>
    call(who, 'post', '/api/chat/blocks', { userId: users[target].id, ...extra })

  test('ma trận quyền của /blocks: admin, người đã chuyển đi, chưa đăng nhập bị chặn', async () => {
    assert.equal((await call('tenantA', 'get', '/api/chat/blocks')).status, 200)
    assert.equal((await call('admin', 'get', '/api/chat/blocks')).status, 403)
    assert.equal((await call('former', 'get', '/api/chat/blocks')).status, 403)
    assert.equal((await as.tenantA.agent.get('/api/chat/blocks')).status, 401)
    assert.equal((await blockUser('admin', 'other')).status, 403)
    assert.equal((await blockUser('former', 'other')).status, 403)
  })

  test('bị chặn thì không nhắn riêng được; người chặn bỏ chặn là nhắn lại được; nhóm chung không ảnh hưởng', async () => {
    const dm = await directId('tenantA', 'other')
    assert.equal((await say('other', dm, 'trước khi chặn')).status, 201)

    const blocked = await blockUser('tenantA', 'other')
    assert.equal(blocked.status, 200)
    assert.deepEqual(
      blocked.body.items.map((u) => u.id),
      [users.other.id],
    )

    const fromBlocked = await say('other', dm, 'nhắn tiếp')
    assert.equal(fromBlocked.status, 400)
    assert.match(fromBlocked.body.error, /không thể nhắn tin/)
    const fromBlocker = await say('tenantA', dm, 'tôi nhắn lại')
    assert.equal(fromBlocker.status, 400)
    assert.match(fromBlocker.body.error, /đã chặn/)

    const list = await call('tenantA', 'get', '/api/chat/conversations')
    const item = list.body.items.find((c) => c.id === dm)
    assert.equal(item.blockedByMe, true)
    assert.equal(item.otherUserId, users.other.id)
    // Tin cũ vẫn còn, nhóm chung vẫn nhắn được
    assert.equal((await call('tenantA', 'get', `/api/chat/conversations/${dm}/messages`)).body.items.length, 1)
    assert.equal((await say('other', await groupId('other'), 'vẫn nhắn nhóm được')).status, 201)

    // Người bị chặn không gỡ được chặn của người khác
    await call('other', 'delete', `/api/chat/blocks/${users.tenantA.id}`)
    assert.equal((await say('other', dm, 'vẫn bị chặn')).status, 400)

    assert.equal((await call('tenantA', 'delete', `/api/chat/blocks/${users.other.id}`)).status, 200)
    assert.equal((await say('other', dm, 'đã bỏ chặn')).status, 201)
  })

  test('bị chặn không mở được cuộc chat riêng mới', async () => {
    await blockUser('tenantA', 'third')
    const res = await call('third', 'post', '/api/chat/direct', { userId: users.tenantA.id })
    assert.equal(res.status, 400)
    const mine = await call('tenantA', 'post', '/api/chat/direct', { userId: users.third.id })
    assert.equal(mine.status, 400)
    assert.equal(await prisma.conversation.count({ where: { type: 'DIRECT' } }), 0)
  })

  test('không chặn được quản lý, chính mình, người tòa khác hay người đã chuyển đi', async () => {
    assert.equal((await blockUser('tenantA', 'managerA')).status, 400)
    assert.equal((await blockUser('tenantA', 'tenantA')).status, 400)
    assert.equal((await blockUser('tenantA', 'tenantB')).status, 404)
    assert.equal((await blockUser('tenantA', 'former')).status, 404)
    assert.equal((await blockUser('managerB', 'other', { buildingId: A.id })).status, 403)
    // Quản lý chặn được người thuê của tòa mình
    assert.equal((await blockUser('managerA', 'other', { buildingId: A.id })).status, 200)
    const dm = await prisma.conversation.count()
    assert.equal(dm, 0)
  })

  test('người thuê mở tối đa 10 cuộc chat riêng mới mỗi ngày; mở lại cuộc cũ không tính; quản lý không bị giới hạn', async () => {
    const extra = []
    for (let i = 0; i < 11; i++) extra.push(await createTenant(A, { roomCode: `P2${String(i).padStart(2, '0')}` }))
    const open = (who, user) => call(who, 'post', '/api/chat/direct', { userId: user.id })

    for (let i = 0; i < 10; i++) assert.equal((await open('tenantA', extra[i])).status, 200, `lần ${i + 1}`)
    const over = await open('tenantA', extra[10])
    assert.equal(over.status, 400)
    assert.match(over.body.error, /quá nhiều cuộc trò chuyện mới/)
    assert.equal((await open('tenantA', extra[0])).status, 200) // cuộc cũ

    for (const user of extra) assert.equal((await open('managerA', user)).status, 200)
  })
})
