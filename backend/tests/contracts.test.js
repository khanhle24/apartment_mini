import assert from 'node:assert/strict'
import { after, beforeEach, describe, test } from 'node:test'
import { vnToday } from '../src/lib/time.js'
import { prisma, resetDb } from './helpers/db.js'
import { createBuilding, createManager, createTenant, createUser, loginAs, newClient } from './helpers/factory.js'

/** Ngày dạng YYYY-MM-DD cách hôm nay (giờ VN) `days` ngày */
const day = (days = 0) => new Date(vnToday().getTime() + days * 86_400_000).toISOString().slice(0, 10)

let A, B, room201, room202, group, as, users
beforeEach(async () => {
  await resetDb()
  A = await createBuilding('Tòa A')
  B = await createBuilding('Tòa B')
  room201 = await prisma.room.create({ data: { buildingId: A.id, code: 'P201', defaultRent: 3_000_000 } })
  room202 = await prisma.room.create({ data: { buildingId: A.id, code: 'P202' } })
  group = await prisma.conversation.create({ data: { buildingId: A.id, type: 'BUILDING' } })
  users = {
    admin: await createUser({ role: 'ADMIN' }),
    managerA: await createManager(A),
    managerB: await createManager(B),
    tenantA: await createTenant(A, { roomCode: 'P101' }),
  }
  as = {}
  for (const key of Object.keys(users)) as[key] = await loginAs(users[key])
})
after(() => prisma.$disconnect())

const call = (who, method, url, body) => as[who].agent[method](url).set(as[who].auth).send(body)

const newContract = (overrides = {}) => ({
  roomId: room201.id,
  rent: 3_500_000,
  startDate: day(0),
  deposit: { amount: 3_500_000, receivedOn: day(0) },
  members: [
    { fullName: 'Trần Đại Diện', phone: '0981000001', isRepresentative: true },
    { fullName: 'Lê Ở Cùng', phone: '0981000002' },
  ],
  ...overrides,
})

async function createAs(who = 'managerA', overrides) {
  const res = await call(who, 'post', '/api/contracts', newContract(overrides))
  assert.equal(res.status, 201, JSON.stringify(res.body))
  return res.body
}

const memberOf = (contract, phone) => contract.members.find((m) => m.user.phone === phone)

describe('Ma trận quyền hợp đồng', () => {
  test('quản lý tòa khác / người thuê không xem, không tạo, không sửa được', async () => {
    const { contract } = await createAs()
    for (const who of ['managerB', 'tenantA']) {
      assert.equal((await call(who, 'get', `/api/contracts?buildingId=${A.id}`)).status, 403, who)
      assert.equal((await call(who, 'get', `/api/contracts/${contract.id}`)).status, 403, who)
      assert.equal((await call(who, 'patch', `/api/contracts/${contract.id}`, { rent: 1 })).status, 403, who)
      assert.equal(
        (await call(who, 'put', `/api/contracts/${contract.id}/deposit`, { amount: 1, receivedOn: day() })).status,
        403,
        who,
      )
      const member = contract.members[0]
      assert.equal(
        (await call(who, 'post', `/api/contracts/${contract.id}/members/${member.id}/handover`, { leftOn: day() }))
          .status,
        403,
        who,
      )
    }
    const created = await call('managerB', 'post', '/api/contracts', newContract({ roomId: room202.id }))
    assert.equal(created.status, 403)
    assert.equal((await call('admin', 'get', `/api/contracts/${contract.id}`)).status, 200)
  })
})

describe('Tạo hợp đồng', () => {
  test('tạo tài khoản mới, trả mật khẩu tạm, phòng thành Đang thuê, vào nhóm chat tòa', async () => {
    const { contract, credentials } = await createAs()
    assert.equal(credentials.length, 2)
    assert.equal(contract.representative.phone, '0981000001')
    assert.equal(contract.members.length, 2)
    assert.equal(contract.deposit.status, 'HOLDING')
    assert.equal((await prisma.room.findUnique({ where: { id: room201.id } })).status, 'OCCUPIED')
    assert.equal(await prisma.conversationMember.count({ where: { conversationId: group.id } }), 2)

    const login = await newClient()
      .post('/api/auth/login')
      .send({ phone: '0981000002', password: credentials[1].tempPassword })
    assert.equal(login.status, 200)
    assert.ok(await prisma.auditLog.findFirst({ where: { action: 'CONTRACT_CREATED' } }))
  })

  test('phòng đang thuê / đang sửa → 409', async () => {
    await createAs()
    assert.equal(
      (
        await call(
          'managerA',
          'post',
          '/api/contracts',
          newContract({ members: [{ fullName: 'Ai Đó', phone: '0981000009', isRepresentative: true }] }),
        )
      ).status,
      409,
    )
    await prisma.room.update({ where: { id: room202.id }, data: { status: 'MAINTENANCE' } })
    const res = await call('managerA', 'post', '/api/contracts', newContract({ roomId: room202.id }))
    assert.equal(res.status, 409)
    assert.match(res.body.error, /sửa chữa/)
  })

  test('hai người tạo hợp đồng cùng lúc cho một phòng: chỉ một thành công', async () => {
    const bodies = ['0982000001', '0982000002'].map((phone) =>
      newContract({ members: [{ fullName: 'Người Thuê', phone, isRepresentative: true }] }),
    )
    const results = await Promise.all(bodies.map((b) => call('managerA', 'post', '/api/contracts', b)))
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409])
    assert.equal(await prisma.contract.count({ where: { roomId: room201.id, status: 'ACTIVE' } }), 1)
  })

  test('kiểm tra dữ liệu: đúng 1 đại diện, SĐT không trùng, ngày kết thúc sau ngày bắt đầu', async () => {
    const noRep = newContract({ members: [{ fullName: 'Không Đại Diện', phone: '0981000003' }] })
    assert.equal((await call('managerA', 'post', '/api/contracts', noRep)).status, 400)
    const dupPhone = newContract({
      members: [
        { fullName: 'Một', phone: '0981000004', isRepresentative: true },
        { fullName: 'Hai', phone: '0981000004' },
      ],
    })
    assert.equal((await call('managerA', 'post', '/api/contracts', dupPhone)).status, 400)
    assert.equal((await call('managerA', 'post', '/api/contracts', newContract({ endDate: day(-1) }))).status, 400)
  })

  test('người đang ở phòng khác hoặc tài khoản quản lý → 409, người thuê cũ đã chuyển đi được dùng lại', async () => {
    const busy = newContract({ members: [{ fullName: 'Đang Ở', phone: users.tenantA.phone, isRepresentative: true }] })
    const res = await call('managerA', 'post', '/api/contracts', busy)
    assert.equal(res.status, 409)
    assert.match(res.body.error, /P101/)

    const staff = newContract({ members: [{ fullName: 'QL', phone: users.managerA.phone, isRepresentative: true }] })
    assert.equal((await call('managerA', 'post', '/api/contracts', staff)).status, 409)

    const former = await createTenant(A, { roomCode: 'P103', status: 'LEFT' })
    const back = await call(
      'managerA',
      'post',
      '/api/contracts',
      newContract({ members: [{ fullName: former.fullName, phone: former.phone, isRepresentative: true }] }),
    )
    assert.equal(back.status, 201)
    assert.equal(back.body.credentials.length, 0, 'người cũ quay lại dùng mật khẩu của họ')
  })
})

describe('Sửa hợp đồng, thêm người', () => {
  test('đổi giá phòng ghi audit giá cũ/mới; đại diện phải là người đang ở', async () => {
    const { contract } = await createAs()
    const res = await call('managerA', 'patch', `/api/contracts/${contract.id}`, { rent: 3_800_000 })
    assert.equal(res.body.rent, 3_800_000)
    const log = await prisma.auditLog.findFirst({ where: { action: 'CONTRACT_UPDATED' } })
    assert.deepEqual([log.meta.oldRent, log.meta.newRent], [3_500_000, 3_800_000])
    assert.equal(
      (await call('managerA', 'patch', `/api/contracts/${contract.id}`, { representativeId: users.tenantA.id })).status,
      400,
    )
    const other = memberOf(contract, '0981000002').user.id
    const changed = await call('managerA', 'patch', `/api/contracts/${contract.id}`, { representativeId: other })
    assert.equal(changed.body.representative.id, other)
  })

  test('thêm thành viên giữa chừng', async () => {
    const { contract } = await createAs()
    const res = await call('managerA', 'post', `/api/contracts/${contract.id}/members`, {
      fullName: 'Người Mới',
      phone: '0981000005',
      joinedOn: day(0),
    })
    assert.equal(res.status, 201)
    assert.equal(res.body.contract.members.length, 3)
    assert.equal(res.body.credentials.length, 1)
    const early = await call('managerA', 'post', `/api/contracts/${contract.id}/members`, {
      fullName: 'Vào Sớm',
      phone: '0981000006',
      joinedOn: day(-30),
    })
    assert.equal(early.status, 400)
  })
})

describe('Báo chuyển đi', () => {
  test('quản lý báo hộ: cảnh báo khi báo trễ hơn 30 ngày, hủy được', async () => {
    const { contract } = await createAs()
    const m = memberOf(contract, '0981000002')
    const url = `/api/contracts/${contract.id}/members/${m.id}`
    const late = await call('managerA', 'post', `${url}/move-out-notice`, { plannedLeaveOn: day(10) })
    assert.equal(late.status, 200)
    assert.equal(late.body.notice.lateNotice, true)
    assert.equal(memberOf(late.body.contract, '0981000002').status, 'LEAVING')
    const ok = await call('managerA', 'post', `${url}/move-out-notice`, { plannedLeaveOn: day(40) })
    assert.equal(ok.body.notice.lateNotice, false)
    assert.equal((await call('managerA', 'post', `${url}/move-out-notice`, { plannedLeaveOn: day(-1) })).status, 400)
    const cancelled = await call('managerA', 'post', `${url}/cancel-move-out`)
    assert.equal(memberOf(cancelled.body, '0981000002').status, 'ACTIVE')
  })

  test('người thuê tự báo và tự hủy; người đã chuyển đi thì không', async () => {
    const res = await call('tenantA', 'post', '/api/me/move-out-notice', { plannedLeaveOn: day(31) })
    assert.equal(res.status, 200)
    assert.equal(res.body.lateNotice, false)
    const me = await call('tenantA', 'get', '/api/me/residence')
    assert.equal(me.body.membership.status, 'LEAVING')
    assert.equal((await call('tenantA', 'post', '/api/me/cancel-move-out')).status, 204)

    const former = await loginAs(await createTenant(A, { roomCode: 'P104', status: 'LEFT' }))
    const blocked = await former.agent
      .post('/api/me/move-out-notice')
      .set(former.auth)
      .send({ plannedLeaveOn: day(31) })
    assert.equal(blocked.status, 403)
  })

  test('quản lý không báo chuyển đi trên /api/me', async () => {
    assert.equal((await call('managerA', 'post', '/api/me/move-out-notice', { plannedLeaveOn: day(31) })).status, 403)
  })
})

describe('Bàn giao', () => {
  test('đại diện rời đi khi còn người: bắt buộc chọn đại diện mới', async () => {
    const { contract } = await createAs()
    const rep = memberOf(contract, '0981000001')
    const other = memberOf(contract, '0981000002')
    const url = `/api/contracts/${contract.id}/members/${rep.id}/handover`
    assert.equal((await call('managerA', 'post', url, { leftOn: day(0) })).status, 400)
    const res = await call('managerA', 'post', url, { leftOn: day(0), newRepresentativeId: other.user.id })
    assert.equal(res.status, 200)
    assert.equal(res.body.contract.representative.id, other.user.id)
    assert.equal(res.body.contractEnded, false)
  })

  test('khóa xe, gỡ bài chợ, rời nhóm chat, mất quyền nhưng vẫn xem được chỗ ở cũ', async () => {
    const { contract, credentials } = await createAs()
    const leaver = memberOf(contract, '0981000002')
    await prisma.vehicle.create({
      data: { buildingId: A.id, memberId: leaver.id, ownerId: leaver.user.id, plate: '29A12345', status: 'APPROVED' },
    })
    await prisma.listing.create({
      data: {
        buildingId: A.id,
        sellerId: leaver.user.id,
        category: 'OTHER',
        title: 'Quạt',
        price: 0,
        quantity: 1,
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    })
    // Một cuộc chat 1-1 của người sắp đi với quản lý
    const manager = await prisma.user.findFirstOrThrow({ where: { role: 'MANAGER' } })
    const direct = await prisma.conversation.create({
      data: {
        buildingId: A.id,
        type: 'DIRECT',
        members: { create: [{ userId: leaver.user.id }, { userId: manager.id }] },
      },
    })
    const res = await call('managerA', 'post', `/api/contracts/${contract.id}/members/${leaver.id}/handover`, {
      leftOn: day(0),
    })
    assert.equal(res.status, 200)
    const directMember = await prisma.conversationMember.findUniqueOrThrow({
      where: { conversationId_userId: { conversationId: direct.id, userId: leaver.user.id } },
    })
    assert.ok(directMember.leftAt)
    assert.equal(
      (
        await prisma.conversationMember.findUniqueOrThrow({
          where: { conversationId_userId: { conversationId: direct.id, userId: manager.id } },
        })
      ).leftAt,
      null,
    )
    assert.equal((await prisma.vehicle.findFirst({ where: { memberId: leaver.id } })).status, 'INACTIVE')
    assert.equal((await prisma.listing.findFirst({ where: { sellerId: leaver.user.id } })).status, 'WITHDRAWN')
    const chat = await prisma.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId: group.id, userId: leaver.user.id } },
    })
    assert.ok(chat.leftAt)

    // Người đã chuyển đi: không còn thấy tòa, vẫn xem được chỗ ở cũ
    const agent = newClient()
    const login = await agent
      .post('/api/auth/login')
      .send({ phone: '0981000002', password: credentials[1].tempPassword })
    assert.equal(login.status, 200)
    await prisma.user.update({
      where: { id: leaver.user.id },
      data: { mustChangePassword: false, privacyAcceptedAt: new Date() },
    })
    const auth = { Authorization: `Bearer ${login.body.accessToken}` }
    assert.deepEqual((await agent.get('/api/buildings').set(auth)).body, [])
    const residence = await agent.get('/api/me/residence').set(auth)
    assert.equal(residence.body.membership.status, 'LEFT')
  })

  test('người cuối cùng rời đi: hợp đồng kết thúc, phòng về Trống', async () => {
    const { contract } = await createAs('managerA', {
      members: [{ fullName: 'Một Mình', phone: '0981000007', isRepresentative: true }],
    })
    const res = await call(
      'managerA',
      'post',
      `/api/contracts/${contract.id}/members/${contract.members[0].id}/handover`,
      {
        leftOn: day(0),
      },
    )
    assert.equal(res.body.contractEnded, true)
    assert.equal(res.body.contract.status, 'ENDED')
    assert.equal((await prisma.room.findUnique({ where: { id: room201.id } })).status, 'VACANT')
    // Phòng trống lại cho hợp đồng mới
    await createAs('managerA', { members: [{ fullName: 'Người Sau', phone: '0981000008', isRepresentative: true }] })
  })

  test('không bàn giao trước ngày (ngày tương lai), không bàn giao 2 lần', async () => {
    const { contract } = await createAs()
    const m = memberOf(contract, '0981000002')
    const url = `/api/contracts/${contract.id}/members/${m.id}/handover`
    assert.equal((await call('managerA', 'post', url, { leftOn: day(3) })).status, 400)
    assert.equal((await call('managerA', 'post', url, { leftOn: day(0) })).status, 200)
    assert.equal((await call('managerA', 'post', url, { leftOn: day(0) })).status, 400)
  })
})

describe('Tiền cọc', () => {
  async function endedContract(phone = '0981000010') {
    const { contract } = await createAs('managerA', {
      members: [{ fullName: 'Một Mình', phone, isRepresentative: true }],
    })
    await call('managerA', 'post', `/api/contracts/${contract.id}/members/${contract.members[0].id}/handover`, {
      leftOn: day(0),
    })
    return contract
  }

  test('chỉ quyết toán khi hợp đồng đã kết thúc', async () => {
    const { contract } = await createAs()
    const res = await call('managerA', 'post', `/api/contracts/${contract.id}/deposit/settle`, { deductions: [] })
    assert.equal(res.status, 400)
  })

  test('hoàn một phần, ghi từng khoản khấu trừ, không quyết toán lần 2', async () => {
    const contract = await endedContract()
    const url = `/api/contracts/${contract.id}/deposit/settle`
    const over = await call('managerA', 'post', url, { deductions: [{ reason: 'Quá nhiều', amount: 9_000_000 }] })
    assert.equal(over.status, 400)
    const res = await call('managerA', 'post', url, {
      deductions: [
        { reason: 'Hỏng khóa cửa', amount: 300_000 },
        { reason: 'Nợ tiền điện', amount: 200_000 },
      ],
    })
    assert.equal(res.status, 200)
    assert.equal(res.body.deposit.status, 'PARTIAL_REFUNDED')
    assert.equal(res.body.deposit.refundedAmount, 3_000_000)
    assert.equal(res.body.deposit.deductions.length, 2)
    assert.equal((await call('managerA', 'post', url, { deductions: [] })).status, 409)
    assert.equal(
      (await call('managerA', 'put', `/api/contracts/${contract.id}/deposit`, { amount: 1, receivedOn: day() })).status,
      400,
    )
  })

  test('không khấu trừ → Đã hoàn; khấu trừ hết → Mất cọc', async () => {
    const c1 = await endedContract()
    const r1 = await call('managerA', 'post', `/api/contracts/${c1.id}/deposit/settle`, { deductions: [] })
    assert.equal(r1.body.deposit.status, 'REFUNDED')
    assert.equal(r1.body.deposit.refundedAmount, 3_500_000)
    const c2 = await endedContract('0981000011')
    const r2 = await call('managerA', 'post', `/api/contracts/${c2.id}/deposit/settle`, {
      deductions: [{ reason: 'Báo chuyển đi muộn', amount: 3_500_000 }],
    })
    assert.equal(r2.body.deposit.status, 'FORFEITED')
    assert.equal(r2.body.deposit.refundedAmount, 0)
  })
})

describe('Người thuê xem chỗ ở của mình', () => {
  test('thấy bạn cùng phòng; chỉ người đại diện thấy tiền cọc', async () => {
    const { credentials } = await createAs()
    const sessions = []
    for (const c of credentials) {
      const agent = newClient()
      const login = await agent.post('/api/auth/login').send({ phone: c.phone, password: c.tempPassword })
      await prisma.user.update({
        where: { phone: c.phone },
        data: { mustChangePassword: false, privacyAcceptedAt: new Date() },
      })
      sessions.push({ agent, auth: { Authorization: `Bearer ${login.body.accessToken}` } })
    }
    const [rep, mate] = await Promise.all(sessions.map((s) => s.agent.get('/api/me/residence').set(s.auth)))
    assert.equal(rep.body.isRepresentative, true)
    assert.equal(rep.body.contract.deposit.amount, 3_500_000)
    assert.equal(mate.body.isRepresentative, false)
    assert.equal(mate.body.contract.deposit, null)
    assert.equal(mate.body.contract.roommates.length, 2)
    assert.equal(JSON.stringify(mate.body).includes('0981000001'), false, 'không lộ SĐT bạn cùng phòng')
  })

  test('chưa từng ở → null', async () => {
    const lonely = await loginAs(await createUser({ role: 'TENANT' }))
    const res = await lonely.agent.get('/api/me/residence').set(lonely.auth)
    assert.equal(res.status, 200)
    assert.equal(res.body, null)
  })
})

describe('Tìm hợp đồng', () => {
  test('gõ mã phòng không khớp nhầm theo SĐT; gõ số thì tìm theo SĐT', async () => {
    // Người ở P201 có SĐT chứa "101" — tìm "P101" không được ra P201
    await createAs('managerA', { members: [{ fullName: 'Số Gần Giống', phone: '0981101999', isRepresentative: true }] })
    const byRoom = await call('managerA', 'get', `/api/contracts?buildingId=${A.id}&q=P101`)
    assert.deepEqual(
      byRoom.body.items.map((c) => c.room.code),
      ['P101'],
    )
    const byPhone = await call('managerA', 'get', `/api/contracts?buildingId=${A.id}&q=0981 101`)
    assert.deepEqual(
      byPhone.body.items.map((c) => c.room.code),
      ['P201'],
    )
  })
})
