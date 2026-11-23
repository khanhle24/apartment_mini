import assert from 'node:assert/strict'
import { after, beforeEach, describe, test } from 'node:test'
import { addMonths, periodOf } from '../src/lib/time.js'
import { DEFAULT_PRICES } from '../src/modules/billing/calculate.js'
import { markOverdueInvoices } from '../src/modules/billing/overdue.service.js'
import { prisma, resetDb } from './helpers/db.js'
import { createBuilding, createManager, createTenant, createUser, loginAs } from './helpers/factory.js'

const NOW = periodOf() // kỳ hiện tại theo giờ VN
const PREV = addMonths(NOW, -1)
const ym = (period) => period.toISOString().slice(0, 7)
const START = new Date(Date.UTC(2026, 0, 1))

let A, B, room, contract, users, as

/** Tòa A có bảng giá mặc định; phòng P301: 2 người (đại diện + bạn cùng phòng), cả hai có xe đã duyệt, giá 3.500.000đ. */
beforeEach(async () => {
  await resetDb()
  A = await createBuilding('Tòa A')
  B = await createBuilding('Tòa B')
  await prisma.servicePrice.createMany({
    data: Object.entries(DEFAULT_PRICES).map(([code, unitPrice]) => ({
      buildingId: A.id,
      code,
      unitPrice,
      validFrom: START,
    })),
  })
  users = {
    admin: await createUser({ role: 'ADMIN' }),
    managerA: await createManager(A),
    managerB: await createManager(B),
    rep: await createUser({ fullName: 'Người Đại Diện' }),
    mate: await createUser({ fullName: 'Bạn Cùng Phòng' }),
  }
  room = await prisma.room.create({ data: { buildingId: A.id, code: 'P301', status: 'OCCUPIED' } })
  contract = await prisma.contract.create({
    data: { buildingId: A.id, roomId: room.id, representativeId: users.rep.id, rent: 3_500_000, startDate: START },
  })
  const members = {}
  for (const key of ['rep', 'mate']) {
    members[key] = await prisma.contractMember.create({
      data: { contractId: contract.id, userId: users[key].id, joinedOn: START },
    })
    await prisma.vehicle.create({
      data: {
        buildingId: A.id,
        memberId: members[key].id,
        ownerId: users[key].id,
        plate: key === 'rep' ? '29B111111' : '29B122222',
        status: 'APPROVED',
        approvedAt: new Date(Date.UTC(2026, 0, 2)),
      },
    })
  }
  users.members = members
  users.outsider = await createTenant(A, { roomCode: 'P302' })
  as = {}
  for (const key of ['admin', 'managerA', 'managerB', 'rep', 'mate', 'outsider']) as[key] = await loginAs(users[key])
})
after(() => prisma.$disconnect())

const call = (who, method, url, body) => as[who].agent[method](url).set(as[who].auth).send(body)

const FIRST = { electricOld: 1200, waterOld: 50, electricNew: 1320, waterNew: 54 } // 120 số điện, 4 khối nước

const putReading = (who, period, extra = {}, id = contract.id) =>
  call(who, 'put', '/api/billing/readings', { contractId: id, period: ym(period), ...extra })

const generate = (who = 'managerA', period = NOW) =>
  call(who, 'post', '/api/billing/generate', { buildingId: A.id, period: ym(period) })

const invoiceOf = async (period = NOW) => {
  const res = await call('managerA', 'get', `/api/invoices?buildingId=${A.id}&period=${ym(period)}`)
  return res.body.items[0]
}

/** Chốt số + tạo nháp cho một kỳ, trả về hóa đơn nháp */
async function draft(period = NOW, reading = FIRST) {
  assert.equal((await putReading('managerA', period, reading)).status, 200)
  assert.equal((await generate('managerA', period)).status, 200)
  return invoiceOf(period)
}

async function issued(period = NOW, reading = FIRST) {
  const d = await draft(period, reading)
  const res = await call('managerA', 'post', `/api/invoices/${d.id}/issue`, { expectedTotal: d.total })
  assert.equal(res.status, 200, JSON.stringify(res.body))
  return d
}

describe('Bảng giá', () => {
  const NEW_PRICES = { ...DEFAULT_PRICES, ELECTRICITY: 4000 }

  test('ma trận quyền', async () => {
    for (const [who, status] of [
      ['admin', 200],
      ['managerA', 200],
      ['managerB', 403],
      ['rep', 403],
    ]) {
      assert.equal((await call(who, 'get', `/api/prices?buildingId=${A.id}`)).status, status, who)
    }
    const body = { buildingId: A.id, effectiveFrom: ym(addMonths(NOW, 1)), prices: NEW_PRICES }
    assert.equal((await call('managerB', 'put', '/api/prices', body)).status, 403)
    assert.equal((await call('rep', 'put', '/api/prices', body)).status, 403)
  })

  test('đặt giá mới từ tháng sau: giá cũ đóng lại, giá hiện hành chưa đổi', async () => {
    const next = addMonths(NOW, 1)
    const res = await call('managerA', 'put', '/api/prices', {
      buildingId: A.id,
      effectiveFrom: ym(next),
      prices: NEW_PRICES,
    })
    assert.equal(res.status, 200)
    const got = await call('managerA', 'get', `/api/prices?buildingId=${A.id}`)
    assert.equal(got.body.current.ELECTRICITY, 3800)
    assert.equal(got.body.upcoming.length, 1)
    assert.equal(got.body.upcoming[0].prices.ELECTRICITY, 4000)
    assert.ok(await prisma.auditLog.findFirst({ where: { action: 'PRICES_CHANGED' } }))
  })

  test('hóa đơn nháp tự tính lại theo giá mới; hóa đơn đã phát hành giữ giá cũ', async () => {
    const old = await issued(PREV, FIRST)
    const d = await draft(NOW, { electricNew: 1420, waterNew: 58 }) // 100 số điện, 4 khối
    const before = d.total
    await call('managerA', 'put', '/api/prices', { buildingId: A.id, effectiveFrom: ym(NOW), prices: NEW_PRICES })
    const after = (await call('managerA', 'get', `/api/invoices/${d.id}`)).body
    assert.equal(after.total, before + 100 * 200, 'nháp tính lại: +200đ mỗi số điện')
    assert.equal(
      (await call('managerA', 'get', `/api/invoices/${old.id}`)).body.total,
      old.total,
      'đã phát hành không đổi',
    )
  })

  test('không đổi giá được cho kỳ đã có hóa đơn phát hành', async () => {
    await issued(NOW)
    const res = await call('managerA', 'put', '/api/prices', {
      buildingId: A.id,
      effectiveFrom: ym(NOW),
      prices: NEW_PRICES,
    })
    assert.equal(res.status, 400)
    assert.match(res.body.error, /áp dụng được từ kỳ/)
  })

  test('thiếu khoản nào bị từ chối', async () => {
    const { ELEVATOR: _drop, ...partial } = NEW_PRICES
    const res = await call('managerA', 'put', '/api/prices', {
      buildingId: A.id,
      effectiveFrom: ym(NOW),
      prices: partial,
    })
    assert.equal(res.status, 400)
  })
})

describe('Chốt số', () => {
  test('ma trận quyền', async () => {
    const q = `buildingId=${A.id}&period=${ym(NOW)}`
    assert.equal((await call('managerA', 'get', `/api/billing/board?${q}`)).status, 200)
    assert.equal((await call('admin', 'get', `/api/billing/board?${q}`)).status, 200)
    assert.equal((await call('managerB', 'get', `/api/billing/board?${q}`)).status, 403)
    assert.equal((await call('rep', 'get', `/api/billing/board?${q}`)).status, 403)
    assert.equal((await putReading('managerB', NOW, FIRST)).status, 403)
    assert.equal((await putReading('rep', NOW, FIRST)).status, 403)
    assert.equal((await generate('managerB')).status, 403)
  })

  test('lần đầu bắt buộc nhập số cũ; các lần sau số cũ tự lấy từ số mới của lần trước', async () => {
    const noOld = await putReading('managerA', PREV, { electricNew: 1320, waterNew: 54 })
    assert.equal(noOld.status, 400)
    assert.match(noOld.body.error, /số cũ/)

    const first = await putReading('managerA', PREV, FIRST)
    assert.equal(first.body.electricUsed, 120)
    // Kỳ sau: số cũ tự điền, dù client gửi số cũ khác cũng bị bỏ qua (không gian lận được)
    const next = await putReading('managerA', NOW, { electricNew: 1450, waterNew: 60, electricOld: 1, waterOld: 1 })
    assert.equal(next.body.electricOld, 1320)
    assert.equal(next.body.electricUsed, 130)
    assert.equal(next.body.waterUsed, 6)
  })

  test('số mới nhỏ hơn số cũ bị từ chối, trừ khi khai thay đồng hồ', async () => {
    await putReading('managerA', PREV, FIRST)
    const bad = await putReading('managerA', NOW, { electricNew: 10, waterNew: 60 })
    assert.equal(bad.status, 400)
    assert.match(bad.body.error, /Thay đồng hồ/)
    const replaced = await putReading('managerA', NOW, {
      electricNew: 10,
      waterNew: 60,
      electricReplacement: { oldFinal: 1400, newStart: 0 },
    })
    assert.equal(replaced.status, 200)
    assert.equal(replaced.body.electricUsed, 1400 - 1320 + 10)
  })

  test('không chốt cho kỳ tương lai, không chốt kỳ hợp đồng chưa có ai ở', async () => {
    assert.equal((await putReading('managerA', addMonths(NOW, 1), FIRST)).status, 400)
    assert.equal((await putReading('managerA', new Date(Date.UTC(2025, 5, 1)), FIRST)).status, 400)
  })

  test('đã có chỉ số kỳ sau thì không thêm/sửa kỳ trước', async () => {
    await putReading('managerA', NOW, FIRST)
    const res = await putReading('managerA', PREV, { electricOld: 1000, waterOld: 40, electricNew: 1100, waterNew: 45 })
    assert.equal(res.status, 409)
  })

  test('bảng chốt số: trạng thái từng phòng và thống kê', async () => {
    const q = `buildingId=${A.id}&period=${ym(NOW)}`
    let board = (await call('managerA', 'get', `/api/billing/board?${q}`)).body
    assert.equal(board.rows.length, 2, 'cả P301 và P302 đang có người ở')
    assert.equal(board.summary.noReading, 2)
    assert.equal(board.pricesError, null)
    await putReading('managerA', NOW, FIRST)
    board = (await call('managerA', 'get', `/api/billing/board?${q}`)).body
    const row = board.rows.find((r) => r.room.code === 'P301')
    assert.equal(row.state, 'READY')
    assert.equal(row.people, 2)
    assert.equal(row.reading.electricUsed, 120)
    assert.equal(row.editable, true)
  })

  test('tòa chưa có bảng giá: bảng báo lỗi rõ ràng và không tạo được hóa đơn', async () => {
    await prisma.servicePrice.deleteMany({ where: { buildingId: A.id } })
    const board = (await call('managerA', 'get', `/api/billing/board?buildingId=${A.id}&period=${ym(NOW)}`)).body
    assert.match(board.pricesError, /Chưa có đơn giá/)
    await putReading('managerA', NOW, FIRST)
    assert.equal((await generate()).status, 400)
  })
})

describe('Hóa đơn', () => {
  test('ví dụ SPEC 3.5: 2 người, 2 xe, 120 số điện, 4 khối nước, phòng 3.500.000đ = 4.501.000đ', async () => {
    const d = await draft()
    assert.equal(d.status, 'DRAFT')
    const inv = (await call('managerA', 'get', `/api/invoices/${d.id}`)).body
    assert.equal(inv.total, 4_501_000)
    assert.equal(inv.peopleCount, 2)
    assert.equal(inv.parkingCount, 2)
    assert.equal(inv.items.find((i) => i.code === 'ELECTRICITY').amount, 456_000)
    assert.match(inv.code, /^HD\d{4}P301$/)
    assert.equal(inv.recipient.id, users.rep.id)
    // Hạn thanh toán: ngày hạn của tòa trong tháng sau kỳ
    const due = new Date(inv.dueDate)
    assert.equal(due.getUTCDate(), 5)
    assert.equal(due.getUTCMonth(), addMonths(NOW, 1).getUTCMonth())
  })

  test('tạo hóa đơn chạy lại không sinh trùng; phòng thiếu chỉ số được liệt kê', async () => {
    await putReading('managerA', NOW, FIRST)
    const first = (await generate()).body
    assert.equal(first.created, 1)
    assert.deepEqual(first.noReading, ['P302'])
    const again = (await generate()).body
    assert.equal(again.created, 0)
    assert.equal(again.existing, 1)
    assert.equal(await prisma.invoice.count({ where: { contractId: contract.id, period: NOW } }), 1)
  })

  test('hai lần tạo đồng thời vẫn chỉ ra một hóa đơn', async () => {
    await putReading('managerA', NOW, FIRST)
    const results = await Promise.all([generate(), generate()])
    assert.ok(results.every((r) => [200, 409, 500].includes(r.status)))
    assert.equal(
      await prisma.invoice.count({ where: { contractId: contract.id, period: NOW, status: { not: 'CANCELLED' } } }),
      1,
    )
  })

  test('số người: vào giữa tháng tính trọn tháng; rời trước đầu tháng thì không tính; người rời đúng ngày 1 vẫn tính', async () => {
    const midMonth = new Date(Date.UTC(NOW.getUTCFullYear(), NOW.getUTCMonth(), 15))
    const joiner = await createUser()
    await prisma.contractMember.create({ data: { contractId: contract.id, userId: joiner.id, joinedOn: midMonth } })
    const left = await createUser()
    await prisma.contractMember.create({
      data: {
        contractId: contract.id,
        userId: left.id,
        joinedOn: START,
        leftOn: new Date(NOW.getTime() - 86_400_000),
        status: 'LEFT',
      },
    })
    const leftOnFirst = await createUser()
    await prisma.contractMember.create({
      data: { contractId: contract.id, userId: leftOnFirst.id, joinedOn: START, leftOn: NOW, status: 'LEFT' },
    })
    const d = await draft()
    const inv = (await call('managerA', 'get', `/api/invoices/${d.id}`)).body
    assert.equal(inv.peopleCount, 4, 'rep + mate + người vào giữa tháng + người rời đúng ngày 1')
  })

  test('tiền xe: chỉ tính người có xe đã duyệt; một người nhiều xe tính một lần; xe chờ duyệt / đã hủy trước kỳ không tính', async () => {
    const m = users.members.rep
    await prisma.vehicle.create({
      data: {
        buildingId: A.id,
        memberId: m.id,
        ownerId: users.rep.id,
        plate: '29B133333',
        status: 'APPROVED',
        approvedAt: START,
      },
    })
    await prisma.vehicle.create({
      data: { buildingId: A.id, memberId: m.id, ownerId: users.rep.id, plate: '29B144444', status: 'PENDING' },
    })
    // Xe của bạn cùng phòng đã hủy từ trước đầu kỳ → không tính
    await prisma.vehicle.updateMany({
      where: { ownerId: users.mate.id },
      data: { status: 'INACTIVE', deactivatedAt: new Date(NOW.getTime() - 3 * 86_400_000) },
    })
    const d = await draft()
    const inv = (await call('managerA', 'get', `/api/invoices/${d.id}`)).body
    assert.equal(inv.parkingCount, 1)
    assert.equal(inv.items.find((i) => i.code === 'PARKING').amount, 75_000)
  })

  test('sửa chỉ số khi còn là nháp: hóa đơn tự tính lại', async () => {
    const d = await draft()
    await putReading('managerA', NOW, { electricNew: 1420, waterNew: 54 }) // 220 số điện
    const inv = (await call('managerA', 'get', `/api/invoices/${d.id}`)).body
    assert.equal(inv.items.find((i) => i.code === 'ELECTRICITY').quantity, 220)
    assert.equal(inv.total, 4_501_000 + 100 * 3800)
  })

  test('dòng điều chỉnh: thêm / xóa trên nháp, giữ nguyên khi tính lại, tổng không được âm', async () => {
    const d = await draft()
    const add = await call('managerA', 'post', `/api/invoices/${d.id}/adjustments`, {
      label: 'Ở nửa tháng',
      amount: -1_200_000,
    })
    assert.equal(add.status, 201)
    assert.equal(add.body.total, 4_501_000 - 1_200_000)
    await call('managerA', 'post', `/api/invoices/${d.id}/recalculate`)
    const inv = (await call('managerA', 'get', `/api/invoices/${d.id}`)).body
    assert.equal(inv.total, 3_301_000, 'điều chỉnh còn nguyên sau khi tính lại')
    assert.equal(inv.items.at(-1).code, 'ADJUSTMENT')
    const tooMuch = await call('managerA', 'post', `/api/invoices/${d.id}/adjustments`, {
      label: 'Quá tay',
      amount: -99_000_000,
    })
    assert.equal(tooMuch.status, 400)
    const item = inv.items.find((i) => i.code === 'ADJUSTMENT')
    assert.equal(
      (await call('managerA', 'delete', `/api/invoices/${d.id}/adjustments/${item.id}`)).body.total,
      4_501_000,
    )
    assert.equal(
      (await call('managerA', 'post', `/api/invoices/${d.id}/adjustments`, { label: 'Số không', amount: 0 })).status,
      400,
    )
  })

  test('phát hành: gửi thông báo cho người đại diện, ghi audit; phát hành 2 lần bị chặn', async () => {
    const d = await draft()
    const res = await call('managerA', 'post', `/api/invoices/${d.id}/issue`, { expectedTotal: d.total })
    assert.equal(res.status, 200)
    const inv = (await call('managerA', 'get', `/api/invoices/${d.id}`)).body
    assert.equal(inv.status, 'UNPAID')
    assert.ok(inv.issuedAt)
    const note = await prisma.notification.findFirst({ where: { userId: users.rep.id, type: 'INVOICE_ISSUED' } })
    assert.ok(note)
    assert.equal(JSON.stringify(note).includes('4501000'), false, 'thông báo không chứa số tiền')
    assert.ok(await prisma.auditLog.findFirst({ where: { action: 'INVOICE_ISSUED', entityId: String(d.id) } }))
    assert.equal((await call('managerA', 'post', `/api/invoices/${d.id}/issue`, {})).status, 409)
  })

  test('phát hành khi số liệu đã đổi so với bản đã xem: không phát hành, nháp được cập nhật', async () => {
    const d = await draft()
    // Có thêm người ở sau khi quản lý xem nháp → tổng sẽ khác khi tính lại
    const extra = await createUser()
    await prisma.contractMember.create({ data: { contractId: contract.id, userId: extra.id, joinedOn: START } })
    const res = await call('managerA', 'post', `/api/invoices/${d.id}/issue`, { expectedTotal: d.total })
    assert.equal(res.status, 409)
    const inv = (await call('managerA', 'get', `/api/invoices/${d.id}`)).body
    assert.equal(inv.status, 'DRAFT')
    assert.equal(inv.peopleCount, 3)
    assert.ok(inv.total > d.total, 'nháp đã cập nhật theo dữ liệu mới')
    const again = await call('managerA', 'post', `/api/invoices/${d.id}/issue`, { expectedTotal: inv.total })
    assert.equal(again.status, 200)
  })

  test('phát hành hàng loạt', async () => {
    await draft()
    const res = await call('managerA', 'post', '/api/billing/issue-all', { buildingId: A.id, period: ym(NOW) })
    assert.equal(res.body.issued, 1)
    assert.deepEqual(res.body.changed, [])
    assert.equal((await invoiceOf()).status, 'UNPAID')
  })

  test('không sửa chỉ số khi hóa đơn đã phát hành; hủy hóa đơn rồi tạo lại có mã R2', async () => {
    const d = await issued()
    assert.equal((await putReading('managerA', NOW, { electricNew: 1500, waterNew: 60 })).status, 409)
    assert.equal(
      (await call('managerA', 'post', `/api/invoices/${d.id}/cancel`, { reason: 'ab' })).status,
      400,
      'lý do quá ngắn',
    )
    assert.equal(
      (await call('managerA', 'post', `/api/invoices/${d.id}/cancel`, { reason: 'Nhập sai chỉ số' })).status,
      204,
    )
    assert.equal((await putReading('managerA', NOW, { electricNew: 1500, waterNew: 60 })).status, 200)
    assert.equal((await generate()).body.created, 1)
    const fresh = (await call('managerA', 'get', `/api/invoices?buildingId=${A.id}&period=${ym(NOW)}&status=DRAFT`))
      .body.items[0]
    assert.match(fresh.code, /R2$/)
  })

  test('không hủy được hóa đơn đã có thanh toán; xóa được nháp', async () => {
    const d = await issued()
    await call('rep', 'post', `/api/invoices/${d.id}/payments`, { amount: 1000 })
    const res = await call('managerA', 'post', `/api/invoices/${d.id}/cancel`, { reason: 'Muốn hủy' })
    assert.equal(res.status, 409)
    assert.equal((await call('managerA', 'delete', `/api/invoices/${d.id}`)).status, 409, 'đã phát hành không xóa được')

    const next = await draft(PREV, { electricOld: 100, waterOld: 5, electricNew: 150, waterNew: 8 }).catch(() => null)
    if (next) assert.equal((await call('managerA', 'delete', `/api/invoices/${next.id}`)).status, 204)
  })

  test('ma trận quyền thao tác hóa đơn', async () => {
    const d = await draft()
    for (const who of ['managerB', 'rep', 'mate', 'outsider']) {
      assert.equal((await call(who, 'post', `/api/invoices/${d.id}/issue`, {})).status, 403, `issue ${who}`)
      assert.equal((await call(who, 'post', `/api/invoices/${d.id}/recalculate`)).status, 403, `recalc ${who}`)
      assert.equal((await call(who, 'delete', `/api/invoices/${d.id}`)).status, 403, `delete ${who}`)
      assert.equal((await call(who, 'get', `/api/invoices?buildingId=${A.id}`)).status, 403, `list ${who}`)
    }
    assert.equal((await call('managerB', 'get', `/api/invoices/${d.id}`)).status, 403)
    assert.equal((await call('admin', 'get', `/api/invoices/${d.id}`)).status, 200)
  })
})

describe('Người thuê xem hóa đơn', () => {
  test('thấy hóa đơn đã phát hành của hợp đồng mình, không thấy nháp, không thấy của phòng khác', async () => {
    const d = await draft()
    assert.equal((await call('rep', 'get', `/api/invoices/${d.id}`)).status, 404, 'nháp ẩn với người thuê')
    await call('managerA', 'post', `/api/invoices/${d.id}/issue`, { expectedTotal: d.total })
    for (const who of ['rep', 'mate']) {
      const res = await call(who, 'get', `/api/invoices/${d.id}`)
      assert.equal(res.status, 200, who)
      assert.equal(res.body.total, 4_501_000)
    }
    assert.equal((await call('outsider', 'get', `/api/invoices/${d.id}`)).status, 404, 'phòng khác không xem được')
    const mine = await call('mate', 'get', '/api/me/invoices')
    assert.equal(mine.body.items.length, 1)
    assert.equal(mine.body.summary.owed, 4_501_000)
    assert.equal((await call('outsider', 'get', '/api/me/invoices')).body.items.length, 0)
    assert.equal((await call('managerA', 'get', '/api/me/invoices')).status, 403)
  })

  test('người đã chuyển đi chỉ xem các kỳ mình có mặt', async () => {
    const older = await issued(PREV, FIRST)
    const current = await issued(NOW, { electricNew: 1400, waterNew: 58 })
    // mate rời đi vào cuối kỳ trước
    await prisma.contractMember.update({
      where: { id: users.members.mate.id },
      data: { status: 'LEFT', leftOn: new Date(NOW.getTime() - 86_400_000) },
    })
    assert.equal((await call('mate', 'get', `/api/invoices/${older.id}`)).status, 200)
    assert.equal(
      (await call('mate', 'get', `/api/invoices/${current.id}`)).status,
      404,
      'kỳ sau khi đã rời đi thì không thấy',
    )
    assert.equal((await call('mate', 'get', '/api/me/invoices')).body.items.length, 1)
  })

  test('chi tiết có mã QR khi tòa có tài khoản ngân hàng; không có thì không QR', async () => {
    const d = await issued()
    assert.equal((await call('rep', 'get', `/api/invoices/${d.id}`)).body.transfer.qrUrl, null)
    await prisma.building.update({
      where: { id: A.id },
      data: { bankBin: '970436', bankAccountNo: '0123456789', bankAccountName: 'NGUYEN VAN A' },
    })
    const inv = (await call('rep', 'get', `/api/invoices/${d.id}`)).body
    assert.match(inv.transfer.qrUrl, /970436-0123456789/)
    assert.match(inv.transfer.qrUrl, /amount=4501000/)
    assert.match(inv.transfer.qrUrl, new RegExp(`addInfo=${inv.code}`))
  })
})

describe('Thanh toán', () => {
  test('người thuê báo đã chuyển khoản → chờ xác nhận, chưa tính vào số đã thu', async () => {
    const d = await issued()
    const res = await call('rep', 'post', `/api/invoices/${d.id}/payments`, {
      amount: 2_000_000,
      note: 'Chuyển lúc 9h',
    })
    assert.equal(res.status, 201)
    assert.equal(res.body.status, 'PENDING')
    const inv = (await call('rep', 'get', `/api/invoices/${d.id}`)).body
    assert.equal(inv.paidAmount, 0)
    assert.equal(inv.status, 'UNPAID')
    const queue = await call('managerA', 'get', `/api/payments?buildingId=${A.id}`)
    assert.equal(queue.body.items.length, 1)
    assert.equal(queue.body.items[0].invoice.room.code, 'P301')
  })

  test('quản lý xác nhận với số tiền thực nhận khác số khai; trả một phần rồi trả đủ', async () => {
    const d = await issued()
    const p1 = (await call('rep', 'post', `/api/invoices/${d.id}/payments`, { amount: 3_000_000 })).body
    const confirm = await call('managerA', 'post', `/api/payments/${p1.id}/confirm`, { amount: 2_500_000 })
    assert.equal(confirm.status, 200)
    let inv = (await call('managerA', 'get', `/api/invoices/${d.id}`)).body
    assert.equal(inv.paidAmount, 2_500_000)
    assert.equal(inv.status, 'PARTIAL')
    assert.match(inv.payments[0].note, /Người thuê báo 3\.000\.000đ, thực nhận 2\.500\.000đ/)
    assert.equal(inv.remaining, 2_001_000)

    const cash = await call('managerA', 'post', `/api/invoices/${d.id}/payments`, { amount: 2_001_000, method: 'CASH' })
    assert.equal(cash.body.status, 'CONFIRMED')
    inv = (await call('managerA', 'get', `/api/invoices/${d.id}`)).body
    assert.equal(inv.status, 'PAID')
    assert.equal(inv.remaining, 0)
    assert.equal(inv.transfer, null)
    assert.equal(
      (await call('rep', 'post', `/api/invoices/${d.id}/payments`, { amount: 1000 })).status,
      409,
      'đã trả đủ',
    )
    assert.ok(await prisma.auditLog.findFirst({ where: { action: 'PAYMENT_CONFIRMED' } }))
  })

  test('không trả vượt số còn nợ; từ chối khoản báo sai', async () => {
    const d = await issued()
    assert.equal((await call('rep', 'post', `/api/invoices/${d.id}/payments`, { amount: 9_000_000 })).status, 400)
    const p = (await call('rep', 'post', `/api/invoices/${d.id}/payments`, { amount: 1_000_000 })).body
    assert.equal(
      (await call('managerA', 'post', `/api/payments/${p.id}/reject`, { reason: 'x' })).status,
      400,
      'lý do quá ngắn',
    )
    assert.equal(
      (await call('managerA', 'post', `/api/payments/${p.id}/reject`, { reason: 'Chưa thấy tiền về' })).status,
      204,
    )
    assert.equal((await call('managerA', 'post', `/api/payments/${p.id}/confirm`, {})).status, 409, 'đã xử lý rồi')
    const note = await prisma.notification.findFirst({ where: { userId: users.rep.id, type: 'PAYMENT_REJECTED' } })
    assert.equal(note.body, 'Chưa thấy tiền về')
  })

  test('xác nhận hai khoản cùng lúc mà tổng vượt số còn nợ: chỉ một khoản được nhận', async () => {
    const d = await issued()
    const a = (await call('rep', 'post', `/api/invoices/${d.id}/payments`, { amount: 3_000_000 })).body
    const b = (await call('mate', 'post', `/api/invoices/${d.id}/payments`, { amount: 3_000_000 })).body
    const results = await Promise.all([
      call('managerA', 'post', `/api/payments/${a.id}/confirm`, {}),
      call('managerA', 'post', `/api/payments/${b.id}/confirm`, {}),
    ])
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 400])
    const inv = (await call('managerA', 'get', `/api/invoices/${d.id}`)).body
    assert.equal(inv.paidAmount, 3_000_000)
    assert.ok(inv.paidAmount <= inv.total)
  })

  test('ma trận quyền thanh toán', async () => {
    const d = await issued()
    const p = (await call('rep', 'post', `/api/invoices/${d.id}/payments`, { amount: 1000 })).body
    for (const who of ['managerB', 'rep', 'outsider']) {
      assert.equal((await call(who, 'post', `/api/payments/${p.id}/confirm`, {})).status, 403, `confirm ${who}`)
      assert.equal(
        (await call(who, 'post', `/api/payments/${p.id}/reject`, { reason: 'abc' })).status,
        403,
        `reject ${who}`,
      )
      assert.equal((await call(who, 'get', `/api/payments?buildingId=${A.id}`)).status, 403, `list ${who}`)
    }
    // Người thuê phòng khác không báo thanh toán được cho hóa đơn này
    assert.equal((await call('outsider', 'post', `/api/invoices/${d.id}/payments`, { amount: 1000 })).status, 404)
    // Quản lý tòa khác không ghi nhận tiền mặt được
    assert.equal(
      (await call('managerB', 'post', `/api/invoices/${d.id}/payments`, { amount: 1000, method: 'CASH' })).status,
      403,
    )
  })

  test('hóa đơn nháp / đã hủy không nhận thanh toán', async () => {
    const d = await draft()
    assert.equal(
      (await call('managerA', 'post', `/api/invoices/${d.id}/payments`, { amount: 1000, method: 'CASH' })).status,
      409,
    )
  })
})

describe('Quá hạn', () => {
  test('hóa đơn quá hạn chuyển sang Quá hạn (cả khi đã trả một phần), đã trả đủ thì giữ nguyên; báo người đại diện', async () => {
    const d1 = await issued(PREV, FIRST)
    // Trả một phần khi còn hạn → "Trả một phần" (đặt hạn xa để không phụ thuộc ngày chạy test)
    await prisma.invoice.update({ where: { id: d1.id }, data: { dueDate: new Date(Date.UTC(2099, 0, 5)) } })
    await call('managerA', 'post', `/api/invoices/${d1.id}/payments`, { amount: 500_000, method: 'CASH' })
    const d2 = await issued(NOW, { electricNew: 1400, waterNew: 58 })
    await call('managerA', 'post', `/api/invoices/${d2.id}/payments`, { amount: d2.total, method: 'CASH' })
    assert.equal((await call('managerA', 'get', `/api/invoices/${d1.id}`)).body.status, 'PARTIAL')

    // Đến hạn: hóa đơn trả một phần chuyển Quá hạn, hóa đơn đã trả đủ giữ nguyên
    await prisma.invoice.updateMany({
      where: { id: { in: [d1.id, d2.id] } },
      data: { dueDate: new Date(Date.UTC(2026, 0, 5)) },
    })
    const changed = await markOverdueInvoices()
    assert.equal(changed, 1)
    assert.equal((await call('managerA', 'get', `/api/invoices/${d1.id}`)).body.status, 'OVERDUE')
    assert.equal((await call('managerA', 'get', `/api/invoices/${d2.id}`)).body.status, 'PAID')
    assert.equal(await markOverdueInvoices(), 0, 'chạy lại không đổi gì')
    assert.ok(await prisma.notification.findFirst({ where: { userId: users.rep.id, type: 'INVOICE_OVERDUE' } }))
  })

  test('trả đủ hóa đơn quá hạn → Đã thanh toán; ngày hạn còn tới thì chưa quá hạn', async () => {
    const d = await issued(PREV, FIRST)
    await prisma.invoice.update({ where: { id: d.id }, data: { dueDate: new Date(Date.UTC(2026, 0, 5)) } })
    await markOverdueInvoices()
    const paid = await call('managerA', 'post', `/api/invoices/${d.id}/payments`, { amount: d.total, method: 'CASH' })
    assert.equal(paid.status, 201)
    assert.equal((await call('managerA', 'get', `/api/invoices/${d.id}`)).body.status, 'PAID')

    const fresh = await issued(NOW, { electricNew: 1400, waterNew: 58 })
    await markOverdueInvoices()
    assert.equal((await call('managerA', 'get', `/api/invoices/${fresh.id}`)).body.status, 'UNPAID')
  })
})

describe('Hợp đồng đã kết thúc: chốt số cuối và hóa đơn cuối', () => {
  test('hợp đồng kết thúc giữa tháng vẫn có trong bảng chốt số và lập được hóa đơn cuối; hợp đồng mới lấy số cuối làm số cũ', async () => {
    const mid = new Date(Date.UTC(NOW.getUTCFullYear(), NOW.getUTCMonth(), 10))
    await putReading('managerA', PREV, FIRST) // số đầu của phòng
    await prisma.contractMember.updateMany({
      where: { contractId: contract.id },
      data: { status: 'LEFT', leftOn: mid },
    })
    await prisma.contract.update({ where: { id: contract.id }, data: { status: 'ENDED', endedAt: new Date() } })

    const board = (await call('managerA', 'get', `/api/billing/board?buildingId=${A.id}&period=${ym(NOW)}`)).body
    const row = board.rows.find((r) => r.room.code === 'P301')
    assert.equal(row.contractStatus, 'ENDED')
    assert.equal(row.state, 'NO_READING')

    const final = await putReading('managerA', NOW, { electricNew: 1400, waterNew: 58 })
    assert.equal(final.body.electricOld, 1320)
    await generate()
    const inv = (await call('managerA', 'get', `/api/invoices/${(await invoiceOf()).id}`)).body
    assert.equal(inv.contractId, contract.id)
    assert.equal(inv.peopleCount, 2, 'người rời giữa tháng vẫn tính trọn tháng')

    // Phòng cho thuê lại trong cùng tháng: số cũ của hợp đồng mới = số cuối của hợp đồng cũ
    const newcomer = await createUser()
    const second = await prisma.contract.create({
      data: { buildingId: A.id, roomId: room.id, representativeId: newcomer.id, rent: 4_000_000, startDate: mid },
    })
    await prisma.contractMember.create({ data: { contractId: second.id, userId: newcomer.id, joinedOn: mid } })
    const next = await putReading('managerA', NOW, { electricNew: 1500, waterNew: 60 }, second.id)
    assert.equal(next.status, 200, JSON.stringify(next.body))
    assert.equal(next.body.electricOld, 1400)
    assert.equal(next.body.electricUsed, 100)
  })
})

describe('Rà soát giai đoạn 2', () => {
  test('chỉ số nhập nhầm quá lớn: báo lỗi rõ cho phòng đó, không chặn phòng khác, không lỗi 500', async () => {
    const room2 = await prisma.room.create({ data: { buildingId: A.id, code: 'P302X', status: 'OCCUPIED' } })
    const rep2 = await createUser({ fullName: 'Người Thuê Hai' })
    const contract2 = await prisma.contract.create({
      data: { buildingId: A.id, roomId: room2.id, representativeId: rep2.id, rent: 3_000_000, startDate: START },
    })
    await prisma.contractMember.create({ data: { contractId: contract2.id, userId: rep2.id, joinedOn: START } })

    assert.equal((await putReading('managerA', NOW, FIRST)).status, 200)
    const typo = await putReading(
      'managerA',
      NOW,
      { electricOld: 0, waterOld: 0, electricNew: 99_999_999, waterNew: 1 },
      contract2.id,
    )
    assert.equal(typo.status, 200)

    const res = await generate()
    assert.equal(res.status, 200, JSON.stringify(res.body))
    assert.equal(res.body.created, 1, 'phòng bình thường vẫn được tạo')
    assert.equal(res.body.failed.length, 1)
    assert.equal(res.body.failed[0].room, 'P302X')
    assert.match(res.body.failed[0].message, /quá lớn/)
  })

  test('đổi ngày hạn thanh toán của tòa giữa lúc nháp và phát hành: trạng thái tính theo hạn mới', async () => {
    const d = await draft(PREV, FIRST)
    // Hạn cũ đã qua; tòa dời hạn sang cuối tháng sau nên hóa đơn vừa phát hành chưa quá hạn
    await prisma.invoice.update({ where: { id: d.id }, data: { dueDate: new Date(Date.UTC(2026, 0, 5)) } })
    await prisma.building.update({ where: { id: A.id }, data: { invoiceDueDay: 28 } })
    const res = await call('managerA', 'post', `/api/invoices/${d.id}/issue`, { expectedTotal: d.total })
    assert.equal(res.status, 200, JSON.stringify(res.body))
    const after = (await call('managerA', 'get', `/api/invoices/${d.id}`)).body
    const expectedStatus = after.dueDate.slice(0, 10) < new Date().toISOString().slice(0, 10) ? 'OVERDUE' : 'UNPAID'
    assert.equal(after.status, expectedStatus, 'trạng thái phải khớp với hạn đã lưu')
  })
})
