import assert from 'node:assert/strict'
import { beforeEach, describe, test } from 'node:test'
import { subtractMonths, vnToday } from '../src/lib/time.js'
import { ANONYMIZED_NAME, anonymizeFormerResidents, anonymizeUser } from '../src/modules/users/anonymize.service.js'
import { prisma, resetDb } from './helpers/db.js'
import { PASSWORD, createBuilding, createManager, createUser, loginAs, newClient } from './helpers/factory.js'

const TODAY = vnToday()
const monthsAgo = (n, extraDays = 0) => new Date(subtractMonths(TODAY, n).getTime() + extraDays * 86_400_000)
const START = new Date(Date.UTC(2025, 0, 1))

let building, manager, seq

beforeEach(async () => {
  await resetDb()
  building = await createBuilding('Tòa A')
  manager = await createManager(building)
  seq = 0
})

/** Một phòng, một hợp đồng, một người thuê (đại diện) đã chuyển đi vào ngày `leftOn` (null = còn ở). */
async function tenantWhoLeft(leftOn, { withVehicle = false } = {}) {
  seq++
  const user = await createUser({ fullName: `Người Thuê ${seq}` })
  await prisma.user.update({ where: { id: user.id }, data: { email: `thue${seq}@example.com` } })
  const room = await prisma.room.create({ data: { buildingId: building.id, code: `P${seq}00`, status: 'VACANT' } })
  const contract = await prisma.contract.create({
    data: {
      buildingId: building.id,
      roomId: room.id,
      representativeId: user.id,
      rent: 3_000_000,
      startDate: START,
      status: leftOn ? 'ENDED' : 'ACTIVE',
    },
  })
  const member = await prisma.contractMember.create({
    data: { contractId: contract.id, userId: user.id, joinedOn: START, leftOn, status: leftOn ? 'LEFT' : 'ACTIVE' },
  })
  if (withVehicle) {
    await prisma.vehicle.create({
      data: {
        buildingId: building.id,
        memberId: member.id,
        ownerId: user.id,
        plate: `29B1${seq}2345`,
        description: 'Xe tay ga màu đỏ',
        status: 'INACTIVE',
        deactivatedAt: leftOn,
      },
    })
  }
  return { user, room, contract, member }
}

const invoiceFor = (t, data) =>
  prisma.invoice.create({
    data: {
      code: `HD2501${t.room.code}`,
      buildingId: building.id,
      roomId: t.room.id,
      contractId: t.contract.id,
      period: START,
      dueDate: START,
      recipientId: t.user.id,
      peopleCount: 1,
      parkingCount: 0,
      ...data,
    },
  })

const reload = (id) => prisma.user.findUniqueOrThrow({ where: { id } })

describe('Ẩn danh người đã chuyển đi sau 2 tháng', () => {
  test('đủ 2 tháng: xóa thông tin cá nhân, đăng xuất, giữ hóa đơn; chưa đủ hoặc còn ở thì giữ nguyên', async () => {
    const old = await tenantWhoLeft(monthsAgo(3), { withVehicle: true })
    const recent = await tenantWhoLeft(monthsAgo(1))
    const staying = await tenantWhoLeft(null)
    const invoice = await invoiceFor(old, { status: 'PAID', total: 4_000_000, paidAmount: 4_000_000 })
    await loginAs(old.user) // có phiên đăng nhập + thông báo để kiểm tra bị xóa
    await prisma.notification.create({ data: { userId: old.user.id, type: 'INVOICE_ISSUED', title: 'Hóa đơn' } })

    assert.deepEqual(await anonymizeFormerResidents(), { anonymized: 1, waiting: 0, failed: 0 })

    const gone = await reload(old.user.id)
    assert.equal(gone.fullName, ANONYMIZED_NAME)
    assert.equal(gone.email, null)
    assert.match(gone.phone, /^da-an-danh-/)
    assert.equal(gone.isActive, false)
    assert.ok(gone.anonymizedAt)
    assert.equal(await prisma.refreshToken.count({ where: { userId: old.user.id } }), 0)
    assert.equal(await prisma.notification.count({ where: { userId: old.user.id } }), 0)
    const vehicle = await prisma.vehicle.findFirstOrThrow({ where: { ownerId: old.user.id } })
    assert.match(vehicle.plate, /^AN-DANH-/)
    assert.equal(vehicle.description, null)
    // Số liệu tiền vẫn còn, gắn với tài khoản đã ẩn danh
    const kept = await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } })
    assert.equal(kept.total, 4_000_000)
    assert.equal(kept.recipientId, old.user.id)

    for (const other of [recent, staying]) {
      const user = await reload(other.user.id)
      assert.equal(user.anonymizedAt, null)
      assert.equal(user.isActive, true)
      assert.ok(user.email)
    }
    assert.deepEqual(
      await anonymizeFormerResidents(),
      { anonymized: 0, waiting: 0, failed: 0 },
      'chạy lại không đổi gì',
    )
  })

  test('tài khoản đã ẩn danh không đăng nhập được; SĐT và email cũ dùng lại cho tài khoản mới', async () => {
    const old = await tenantWhoLeft(monthsAgo(4))
    await anonymizeFormerResidents()
    const login = await newClient().post('/api/auth/login').send({ phone: old.user.phone, password: PASSWORD })
    assert.notEqual(login.status, 200)
    const fresh = await prisma.user.create({
      data: { phone: old.user.phone, email: 'thue1@example.com', fullName: 'Người mới', passwordHash: 'x' },
    })
    assert.ok(fresh.id)
  })

  test('mốc đúng 2 tháng: đúng ngày thì ẩn danh, thiếu một ngày thì chưa', async () => {
    const exact = await tenantWhoLeft(monthsAgo(2))
    const notYet = await tenantWhoLeft(monthsAgo(2, 1))
    await anonymizeFormerResidents()
    assert.ok((await reload(exact.user.id)).anonymizedAt)
    assert.equal((await reload(notYet.user.id)).anonymizedAt, null)
  })

  test('còn ở một phòng khác thì chưa ẩn danh', async () => {
    const left = await tenantWhoLeft(monthsAgo(5))
    const room2 = await prisma.room.create({ data: { buildingId: building.id, code: 'P999', status: 'OCCUPIED' } })
    const contract2 = await prisma.contract.create({
      data: { buildingId: building.id, roomId: room2.id, representativeId: left.user.id, rent: 1, startDate: START },
    })
    await prisma.contractMember.create({ data: { contractId: contract2.id, userId: left.user.id, joinedOn: START } })
    assert.equal((await anonymizeFormerResidents()).anonymized, 0)
    assert.equal((await reload(left.user.id)).anonymizedAt, null)
  })

  test('còn hóa đơn chưa thu đủ hoặc cọc chưa quyết toán thì chờ; xong việc tiền thì ẩn danh', async () => {
    const debtor = await tenantWhoLeft(monthsAgo(3))
    const invoice = await invoiceFor(debtor, { status: 'OVERDUE', total: 1_000_000, paidAmount: 0 })
    const depositor = await tenantWhoLeft(monthsAgo(3))
    const held = await prisma.deposit.create({
      data: { contractId: depositor.contract.id, amount: 3_000_000, receivedOn: START, status: 'HOLDING' },
    })

    assert.deepEqual(await anonymizeFormerResidents(), { anonymized: 0, waiting: 2, failed: 0 })
    assert.equal((await reload(debtor.user.id)).anonymizedAt, null)

    await prisma.invoice.update({ where: { id: invoice.id }, data: { status: 'PAID', paidAmount: 1_000_000 } })
    await prisma.deposit.update({ where: { id: held.id }, data: { status: 'REFUNDED', refundedAmount: 3_000_000 } })
    assert.deepEqual(await anonymizeFormerResidents(), { anonymized: 2, waiting: 0, failed: 0 })
  })

  test('không ẩn danh quản lý; audit không chứa thông tin cá nhân; quản lý không đặt lại mật khẩu được tài khoản đã ẩn danh', async () => {
    const old = await tenantWhoLeft(monthsAgo(3))
    const m = await loginAs(manager)
    await anonymizeFormerResidents()
    assert.equal((await reload(manager.id)).anonymizedAt, null)
    const log = await prisma.auditLog.findFirstOrThrow({ where: { action: 'USER_ANONYMIZED' } })
    assert.equal(log.entityId, String(old.user.id))
    assert.equal(log.meta, null)

    const res = await m.agent.post(`/api/users/${old.user.id}/reset-password`).set(m.auth)
    assert.equal(res.status, 400, JSON.stringify(res.body))
  })

  test('xóa IP và trình duyệt trong nhật ký của người đó, giữ lại hành động; không ẩn danh nếu vừa được thêm vào hợp đồng', async () => {
    const old = await tenantWhoLeft(monthsAgo(3))
    await prisma.auditLog.create({
      data: { action: 'AUTH_LOGIN', actorId: old.user.id, ip: '203.0.113.9', userAgent: 'Mozilla/5.0 (Test)' },
    })
    assert.equal(await anonymizeUser(old.user.id), true)
    const log = await prisma.auditLog.findFirstOrThrow({ where: { action: 'AUTH_LOGIN', actorId: old.user.id } })
    assert.equal(log.ip, null)
    assert.equal(log.userAgent, null)

    // Vừa được thêm vào hợp đồng mới đúng lúc tác vụ chạy: bỏ qua, giữ nguyên tài khoản
    const back = await tenantWhoLeft(monthsAgo(3))
    const room = await prisma.room.create({ data: { buildingId: building.id, code: 'P888', status: 'OCCUPIED' } })
    const contract = await prisma.contract.create({
      data: { buildingId: building.id, roomId: room.id, representativeId: back.user.id, rent: 1, startDate: START },
    })
    await prisma.contractMember.create({ data: { contractId: contract.id, userId: back.user.id, joinedOn: TODAY } })
    assert.equal(await anonymizeUser(back.user.id), false)
    assert.equal((await reload(back.user.id)).anonymizedAt, null)
  })

  test('xóa ghi chú gõ tay ở hợp đồng, cọc, thanh toán; giữ lý do khấu trừ cọc; không đụng ghi chú của người khác', async () => {
    const old = await tenantWhoLeft(monthsAgo(3))
    const other = await tenantWhoLeft(monthsAgo(1))
    for (const t of [old, other]) {
      await prisma.contract.update({ where: { id: t.contract.id }, data: { note: 'Gọi anh Ba 0912345678' } })
    }
    const deposit = await prisma.deposit.create({
      data: {
        contractId: old.contract.id,
        amount: 3_000_000,
        receivedOn: START,
        status: 'REFUNDED',
        refundedAmount: 2_500_000,
        note: 'Cọc do mẹ chuyển',
        deductions: { create: { reason: 'Hỏng cửa', amount: 500_000 } },
      },
    })
    const inv = await invoiceFor(old, { status: 'PAID', total: 1_000_000, paidAmount: 1_000_000 })
    await prisma.payment.create({
      data: { invoiceId: inv.id, amount: 1_000_000, status: 'CONFIRMED', method: 'CASH', note: 'Chị Lan nộp hộ' },
    })

    const bankTxn = await prisma.bankTransaction.create({
      data: {
        buildingId: building.id,
        provider: 'SEPAY',
        externalId: 't1',
        amount: 1_000_000,
        content: 'NGUYEN VAN A chuyen HD2611P100',
        referenceCode: 'FT123',
        occurredAt: new Date(),
        status: 'MATCHED',
        invoiceId: inv.id,
      },
    })

    await anonymizeFormerResidents()

    const cleaned = await prisma.bankTransaction.findUniqueOrThrow({ where: { id: bankTxn.id } })
    assert.equal(cleaned.content, '')
    assert.equal(cleaned.referenceCode, null)
    assert.equal(cleaned.amount, 1_000_000) // số tiền giữ lại để đối soát
    assert.equal((await prisma.contract.findUniqueOrThrow({ where: { id: old.contract.id } })).note, null)
    assert.equal((await prisma.deposit.findUniqueOrThrow({ where: { id: deposit.id } })).note, null)
    assert.equal((await prisma.payment.findFirstOrThrow({ where: { invoiceId: inv.id } })).note, null)
    const deduction = await prisma.depositDeduction.findFirstOrThrow({ where: { depositId: deposit.id } })
    assert.equal(deduction.reason, 'Hỏng cửa')
    assert.equal(deduction.amount, 500_000)
    // Người chưa đủ hạn: ghi chú còn nguyên
    assert.equal(
      (await prisma.contract.findUniqueOrThrow({ where: { id: other.contract.id } })).note,
      'Gọi anh Ba 0912345678',
    )
  })
})
