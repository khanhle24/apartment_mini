import assert from 'node:assert/strict'
import { after, beforeEach, describe, test } from 'node:test'
import { addMonths, periodOf } from '../src/lib/time.js'
import { matchInvoice, mayContainInvoiceCode, normalizeText } from '../src/modules/bank/match.js'
import { prisma, resetDb } from './helpers/db.js'
import { createBuilding, createManager, createTenant, createUser, loginAs, newClient } from './helpers/factory.js'

const ACCOUNT = '0123456789'
const START = new Date(Date.UTC(2026, 0, 1))

describe('Khớp mã hóa đơn trong nội dung chuyển khoản (hàm thuần)', () => {
  const invoices = [
    { id: 1, code: 'HD2611P30' },
    { id: 2, code: 'HD2611P301' },
    { id: 3, code: 'HD2611P302-2' },
  ]
  const idOf = (content) => matchInvoice(content, invoices)?.invoice?.id ?? null

  test('bỏ khoảng trắng, dấu và chữ hoa/thường', () => {
    assert.equal(normalizeText('hd2611 p301 - tien phong'), 'HD2611P301TIENPHONG')
    assert.equal(idOf('hd2611 p301 tien phong'), 2)
    assert.equal(idOf('MBVCB.123.HD2611-P301.CT tu A'), 2)
  })

  test('mã dài nhất thắng, mã ngắn không khớp nhầm khi sau nó còn chữ số', () => {
    assert.equal(idOf('HD2611P301'), 2)
    assert.equal(idOf('HD2611P30 thanh toan'), 1)
    assert.equal(idOf('HD2611P3011'), null) // P301 + "1": không đoán
  })

  test('mã có hậu tố -n', () => {
    assert.equal(idOf('chuyen HD2611P302-2'), 3)
  })

  test('không có mã → null; hai hóa đơn cùng độ dài → mơ hồ', () => {
    assert.equal(matchInvoice('chuyen tien nha thang 11', invoices), null)
    const twice = matchInvoice('HD2611P301 va HD2611P302-2'.replace('P302-2', 'P30A'), [
      { id: 1, code: 'HD2611P301' },
      { id: 2, code: 'HD2611P30A' },
    ])
    assert.deepEqual(twice, { ambiguous: true })
  })

  test('mayContainInvoiceCode', () => {
    assert.equal(mayContainInvoiceCode('hd 2611 p301'), true)
    assert.equal(mayContainInvoiceCode('tien nha'), false)
  })
})

let A, B, room, contract, rep, as, key

beforeEach(async () => {
  await resetDb()
  A = await prisma.building.create({ data: { name: 'Tòa A', bankAccountNo: ACCOUNT, bankBin: '970436' } })
  B = await createBuilding('Tòa B')
  const users = {
    admin: await createUser({ role: 'ADMIN' }),
    managerA: await createManager(A),
    managerB: await createManager(B),
    rep: await createUser({ fullName: 'Người Đại Diện' }),
    tenantA: await createTenant(A, { roomCode: 'P202' }),
  }
  rep = users.rep
  room = await prisma.room.create({ data: { buildingId: A.id, code: 'P301', status: 'OCCUPIED' } })
  contract = await prisma.contract.create({
    data: { buildingId: A.id, roomId: room.id, representativeId: rep.id, rent: 3_000_000, startDate: START },
  })
  as = {}
  for (const k of ['admin', 'managerA', 'managerB', 'tenantA']) as[k] = await loginAs(users[k])
  key = (await call('managerA', 'post', '/api/bank/webhook/rotate', { buildingId: A.id })).body.key
})
after(() => prisma.$disconnect())

const call = (who, method, url, body) => as[who].agent[method](url).set(as[who].auth).send(body)

let roomSeq = 0
/** Tạo hóa đơn; `fresh` = dùng phòng + hợp đồng mới (mỗi hợp đồng/kỳ chỉ có một hóa đơn chưa hủy). */
const makeInvoice = async ({ fresh, ...overrides } = {}) => {
  let { id: roomId } = room
  let { id: contractId } = contract
  if (fresh) {
    const r = await prisma.room.create({ data: { buildingId: A.id, code: `F${++roomSeq}`, status: 'OCCUPIED' } })
    const c = await prisma.contract.create({
      data: { buildingId: A.id, roomId: r.id, representativeId: rep.id, rent: 1, startDate: START },
    })
    roomId = r.id
    contractId = c.id
  }
  return prisma.invoice.create({
    data: {
      code: 'HD2611P301',
      buildingId: A.id,
      roomId,
      contractId,
      period: addMonths(periodOf(), -1),
      status: 'UNPAID',
      peopleCount: 1,
      parkingCount: 0,
      total: 3_000_000,
      dueDate: new Date(Date.UTC(2099, 0, 15)),
      recipientId: rep.id,
      issuedAt: new Date(),
      ...overrides,
    },
  })
}

let seq = 1000
const sepay = (over = {}) => ({
  id: ++seq,
  gateway: 'Vietcombank',
  transactionDate: '2026-11-24 10:30:00',
  accountNumber: ACCOUNT,
  content: 'HD2611P301 tien nha',
  transferType: 'in',
  transferAmount: 3_000_000,
  referenceCode: 'FT26',
  ...over,
})
const hook = (body, { buildingId = A.id, token = key } = {}) => {
  const req = newClient().post(`/api/webhooks/sepay/${buildingId}`)
  if (token) req.set('Authorization', `Apikey ${token}`)
  return req.send(body)
}

describe('Webhook SePay — xác thực', () => {
  test('thiếu khóa, sai khóa, khóa của tòa khác, tòa không tồn tại → 401, không ghi gì', async () => {
    await makeInvoice()
    const keyB = (await call('admin', 'post', '/api/bank/webhook/rotate', { buildingId: B.id })).body.key
    assert.equal((await hook(sepay(), { token: null })).status, 401)
    assert.equal((await hook(sepay(), { token: 'whk_sai' })).status, 401)
    assert.equal((await hook(sepay(), { token: keyB })).status, 401)
    assert.equal((await hook(sepay(), { buildingId: 99999 })).status, 401)
    assert.equal(
      (await newClient().post(`/api/webhooks/sepay/${A.id}`).set('Authorization', key).send(sepay())).status,
      401,
    )
    assert.equal(await prisma.bankTransaction.count(), 0)
    assert.equal(await prisma.payment.count(), 0)
  })

  test('khóa chỉ lưu dạng băm; đổi khóa thì khóa cũ hết hiệu lực', async () => {
    const stored = await prisma.bankWebhook.findUnique({ where: { buildingId: A.id } })
    assert.notEqual(stored.keyHash, key)
    assert.ok(!stored.keyHash.includes(key))
    assert.equal((await hook(sepay({ content: 'khong ma' }))).status, 200)
    const fresh = (await call('managerA', 'post', '/api/bank/webhook/rotate', { buildingId: A.id })).body.key
    assert.equal((await hook(sepay())).status, 401)
    assert.equal((await hook(sepay(), { token: fresh })).status, 200)
  })

  test('tắt webhook → khóa không dùng được', async () => {
    assert.equal((await call('managerA', 'delete', `/api/bank/webhook?buildingId=${A.id}`)).status, 204)
    assert.equal((await hook(sepay())).status, 401)
    const info = await call('managerA', 'get', `/api/bank/webhook?buildingId=${A.id}`)
    assert.equal(info.body.configured, false)
  })

  test('dữ liệu sai định dạng → 400', async () => {
    assert.equal((await hook({ id: 1, transferType: 'in', transferAmount: -5 })).status, 400)
    assert.equal((await hook({})).status, 400)
  })
})

describe('Webhook SePay — đối chiếu hóa đơn', () => {
  test('khớp mã + đủ tiền → ghi thanh toán, hóa đơn Đã thanh toán, báo người nhận', async () => {
    const invoice = await makeInvoice()
    const res = await hook(sepay())
    assert.equal(res.status, 200)
    assert.deepEqual(res.body, { success: true })
    const after = await prisma.invoice.findUnique({ where: { id: invoice.id } })
    assert.equal(after.status, 'PAID')
    assert.equal(after.paidAmount, 3_000_000)
    const payment = await prisma.payment.findFirstOrThrow({ where: { invoiceId: invoice.id } })
    assert.equal(payment.status, 'CONFIRMED')
    assert.equal(payment.confirmedById, null)
    assert.ok(payment.bankTxnRef.startsWith('SEPAY:'))
    const txn = await prisma.bankTransaction.findFirstOrThrow()
    assert.equal(txn.status, 'MATCHED')
    assert.equal(txn.paymentId, payment.id)
    assert.equal(await prisma.notification.count({ where: { userId: rep.id, type: 'PAYMENT_CONFIRMED' } }), 1)
    assert.equal(await prisma.auditLog.count({ where: { action: 'PAYMENT_AUTO_CONFIRMED' } }), 1)
  })

  test('trả một phần → Thanh toán một phần, rồi trả nốt → Đã thanh toán', async () => {
    const invoice = await makeInvoice()
    await hook(sepay({ transferAmount: 1_000_000 }))
    assert.equal((await prisma.invoice.findUnique({ where: { id: invoice.id } })).status, 'PARTIAL')
    await hook(sepay({ transferAmount: 2_000_000 }))
    const done = await prisma.invoice.findUnique({ where: { id: invoice.id } })
    assert.equal(done.status, 'PAID')
    assert.equal(done.paidAmount, 3_000_000)
  })

  test('gửi lại cùng giao dịch (kể cả đồng thời) chỉ ghi tiền một lần', async () => {
    const invoice = await makeInvoice()
    const body = sepay({ transferAmount: 1_000_000 })
    const results = await Promise.all([hook(body), hook(body), hook(body)])
    assert.deepEqual(
      results.map((r) => r.status),
      [200, 200, 200],
    )
    assert.equal(await prisma.payment.count({ where: { invoiceId: invoice.id } }), 1)
    assert.equal((await prisma.invoice.findUnique({ where: { id: invoice.id } })).paidAmount, 1_000_000)
    assert.equal(await prisma.bankTransaction.count(), 1)
  })

  test('trả đủ qua ngân hàng thì khoản người thuê báo trước đó được đóng, trả thiếu thì giữ nguyên', async () => {
    const invoice = await makeInvoice()
    const pending = await prisma.payment.create({
      data: {
        invoiceId: invoice.id,
        amount: 3_000_000,
        status: 'PENDING',
        submittedById: rep.id,
        note: 'Tôi chuyển rồi',
      },
    })
    await hook(sepay({ transferAmount: 1_000_000 }))
    assert.equal((await prisma.payment.findUnique({ where: { id: pending.id } })).status, 'PENDING')
    await hook(sepay({ transferAmount: 2_000_000 }))
    const closed = await prisma.payment.findUnique({ where: { id: pending.id } })
    assert.equal(closed.status, 'REJECTED')
    assert.match(closed.note, /^Tôi chuyển rồi — Đã gộp vào khoản ngân hàng/) // giữ ghi chú cũ, nối thêm lý do
  })

  test('số tài khoản có khoảng trắng vẫn khớp', async () => {
    await makeInvoice()
    await hook(sepay({ accountNumber: '0123 456 789' }))
    assert.equal((await prisma.bankTransaction.findFirstOrThrow()).status, 'MATCHED')
  })

  test('chuyển khoản đi (transferType out) bị bỏ qua', async () => {
    await makeInvoice()
    assert.equal((await hook(sepay({ transferType: 'out' }))).status, 200)
    assert.equal(await prisma.bankTransaction.count(), 0)
  })

  const unmatchedCases = [
    ['nội dung không có mã hóa đơn', { content: 'tien nha thang 11' }, null, /không có mã/],
    ['mã hóa đơn không tồn tại', { content: 'HD2611P999' }, null, /Không tìm thấy hóa đơn khớp/],
    ['số tiền vượt số còn nợ', { transferAmount: 3_000_001 }, null, /vượt số còn nợ/],
    ['hóa đơn đã thanh toán đủ', {}, { status: 'PAID', paidAmount: 3_000_000 }, /đã thanh toán đủ/],
    ['hóa đơn đã hủy', {}, { status: 'CANCELLED' }, /Không tìm thấy hóa đơn khớp/],
    ['hóa đơn còn nháp', {}, { status: 'DRAFT' }, /Không tìm thấy hóa đơn khớp/],
    ['tài khoản nhận khác cài đặt tòa', { accountNumber: '999999999' }, null, /không khớp/],
  ]
  for (const [name, bodyOver, invoiceOver, reason] of unmatchedCases) {
    test(`chưa khớp: ${name} → vào hàng chờ, không ghi tiền, báo quản lý`, async () => {
      const invoice = await makeInvoice(invoiceOver ?? {})
      const before = await prisma.invoice.findUnique({ where: { id: invoice.id } })
      assert.equal((await hook(sepay(bodyOver))).status, 200)
      const txn = await prisma.bankTransaction.findFirstOrThrow()
      assert.equal(txn.status, 'UNMATCHED')
      assert.match(txn.reason, reason)
      assert.equal(await prisma.payment.count(), 0)
      const after = await prisma.invoice.findUnique({ where: { id: invoice.id } })
      assert.equal(after.paidAmount, before.paidAmount)
      assert.equal(after.status, before.status)
      // Khoản không có dạng mã hóa đơn (có thể là tiền cá nhân) vẫn lưu nhưng không báo quản lý
      const expectedNotifications = name === 'nội dung không có mã hóa đơn' ? 0 : 1
      assert.equal(await prisma.notification.count({ where: { type: 'BANK_TXN_UNMATCHED' } }), expectedNotifications)
    })
  }

  test('giao dịch vào sai tài khoản nhận: quản lý không gán tay được, vẫn bỏ qua được', async () => {
    const invoice = await makeInvoice()
    await hook(sepay({ accountNumber: '999999999' }))
    const txn = await prisma.bankTransaction.findFirstOrThrow()
    assert.equal(txn.wrongAccount, true)
    const res = await call('managerA', 'post', `/api/bank/transactions/${txn.id}/assign`, { invoiceId: invoice.id })
    assert.equal(res.status, 409)
    assert.match(res.body.error ?? res.body.message ?? JSON.stringify(res.body), /tài khoản/)
    assert.equal(await prisma.payment.count(), 0)
    assert.equal((await call('managerA', 'post', `/api/bank/transactions/${txn.id}/dismiss`)).status, 200)
  })

  test('giao dịch đúng tài khoản nhưng chưa khớp thì không bị đánh dấu sai tài khoản', async () => {
    await makeInvoice()
    await hook(sepay({ content: 'tien nha' }))
    assert.equal((await prisma.bankTransaction.findFirstOrThrow()).wrongAccount, false)
  })

  test('không khớp nhầm sang hóa đơn của tòa khác có cùng mã', async () => {
    const roomB = await prisma.room.create({ data: { buildingId: B.id, code: 'P301' } })
    const contractB = await prisma.contract.create({
      data: { buildingId: B.id, roomId: roomB.id, representativeId: rep.id, rent: 1, startDate: START },
    })
    const other = await makeInvoice({ buildingId: B.id, roomId: roomB.id, contractId: contractB.id })
    await hook(sepay())
    assert.equal((await prisma.invoice.findUnique({ where: { id: other.id } })).paidAmount, 0)
  })
})

describe('Hàng chờ giao dịch — phân quyền và xử lý', () => {
  test('ma trận quyền', async () => {
    const urls = [
      ['get', `/api/bank/transactions?buildingId=${A.id}`],
      ['get', `/api/bank/webhook?buildingId=${A.id}`],
      ['post', '/api/bank/webhook/rotate', { buildingId: A.id }],
    ]
    for (const [method, url, body] of urls) {
      assert.equal((await newClient()[method](url).send(body)).status, 401, `${url} chưa đăng nhập`)
      assert.equal((await call('tenantA', method, url, body)).status, 403, `${url} người thuê`)
      assert.equal((await call('managerB', method, url, body)).status, 403, `${url} quản lý tòa khác`)
      assert.equal((await call('managerA', method, url, body)).status, 200, `${url} quản lý đúng tòa`)
      assert.equal((await call('admin', method, url, body)).status, 200, `${url} admin`)
    }
    assert.equal((await call('managerB', 'delete', `/api/bank/webhook?buildingId=${A.id}`)).status, 403)
    assert.equal((await call('tenantA', 'delete', `/api/bank/webhook?buildingId=${A.id}`)).status, 403)
  })

  test('quản lý tòa khác không gán / bỏ qua được giao dịch', async () => {
    const invoice = await makeInvoice()
    await hook(sepay({ content: 'khong ma' }))
    const txn = await prisma.bankTransaction.findFirstOrThrow()
    assert.equal((await call('tenantA', 'post', `/api/bank/transactions/${txn.id}/dismiss`)).status, 403)
    assert.equal((await call('managerB', 'post', `/api/bank/transactions/${txn.id}/dismiss`)).status, 403)
    assert.equal(
      (await call('managerB', 'post', `/api/bank/transactions/${txn.id}/assign`, { invoiceId: invoice.id })).status,
      403,
    )
    assert.equal((await prisma.bankTransaction.findUnique({ where: { id: txn.id } })).status, 'UNMATCHED')
  })

  test('danh sách lọc theo trạng thái, không lộ khóa', async () => {
    await makeInvoice()
    await hook(sepay())
    await hook(sepay({ content: 'khong ma' }))
    const unmatched = await call('managerA', 'get', `/api/bank/transactions?buildingId=${A.id}&status=UNMATCHED`)
    assert.equal(unmatched.body.total, 1)
    const all = await call('managerA', 'get', `/api/bank/transactions?buildingId=${A.id}`)
    assert.equal(all.body.total, 2)
    assert.ok(!JSON.stringify(all.body).includes(key))
    const info = await call('managerA', 'get', `/api/bank/webhook?buildingId=${A.id}`)
    assert.equal(info.body.configured, true)
    assert.equal(info.body.keyHash, undefined)
  })

  test('quản lý gán giao dịch chưa khớp vào hóa đơn đúng tòa', async () => {
    const invoice = await makeInvoice()
    await hook(sepay({ content: 'tien nha' }))
    const txn = await prisma.bankTransaction.findFirstOrThrow()
    const res = await call('managerA', 'post', `/api/bank/transactions/${txn.id}/assign`, { invoiceId: invoice.id })
    assert.equal(res.status, 200)
    const paid = await prisma.invoice.findUnique({ where: { id: invoice.id } })
    assert.equal(paid.status, 'PAID')
    const payment = await prisma.payment.findFirstOrThrow({ where: { invoiceId: invoice.id } })
    assert.ok(payment.confirmedById)
    assert.equal((await prisma.bankTransaction.findUnique({ where: { id: txn.id } })).status, 'MATCHED')
    // Gán lần hai: đã xử lý
    assert.equal(
      (await call('managerA', 'post', `/api/bank/transactions/${txn.id}/assign`, { invoiceId: invoice.id })).status,
      409,
    )
    assert.equal(await prisma.payment.count({ where: { invoiceId: invoice.id } }), 1)
  })

  test('gán vào hóa đơn tòa khác hoặc vượt số nợ → 409, không ghi gì', async () => {
    const roomB = await prisma.room.create({ data: { buildingId: B.id, code: 'P301' } })
    const contractB = await prisma.contract.create({
      data: { buildingId: B.id, roomId: roomB.id, representativeId: rep.id, rent: 1, startDate: START },
    })
    const other = await makeInvoice({ buildingId: B.id, roomId: roomB.id, contractId: contractB.id, code: 'HD2611B' })
    const small = await makeInvoice({ fresh: true, code: 'HD2611P302', total: 500_000 })
    await hook(sepay({ content: 'tien nha' }))
    const txn = await prisma.bankTransaction.findFirstOrThrow()
    assert.equal(
      (await call('managerA', 'post', `/api/bank/transactions/${txn.id}/assign`, { invoiceId: other.id })).status,
      409,
    )
    assert.equal(
      (await call('managerA', 'post', `/api/bank/transactions/${txn.id}/assign`, { invoiceId: small.id })).status,
      409,
    )
    assert.equal(await prisma.payment.count(), 0)
    assert.equal((await prisma.bankTransaction.findUnique({ where: { id: txn.id } })).status, 'UNMATCHED')
  })

  test('bỏ qua giao dịch: chỉ một lần, có audit', async () => {
    await hook(sepay({ content: 'khong ma' }))
    const txn = await prisma.bankTransaction.findFirstOrThrow()
    assert.equal((await call('managerA', 'post', `/api/bank/transactions/${txn.id}/dismiss`)).status, 200)
    assert.equal((await call('managerA', 'post', `/api/bank/transactions/${txn.id}/dismiss`)).status, 409)
    assert.equal(await prisma.auditLog.count({ where: { action: 'BANK_TXN_DISMISSED' } }), 1)
  })
})

describe('Bảng điều khiển', () => {
  const dash = (who, query = `buildingId=${A.id}`) => call(who, 'get', `/api/dashboard?${query}`)

  test('ma trận quyền', async () => {
    assert.equal((await newClient().get(`/api/dashboard?buildingId=${A.id}`)).status, 401)
    assert.equal((await dash('tenantA')).status, 403)
    assert.equal((await dash('managerB')).status, 403)
    assert.equal((await dash('managerA')).status, 200)
    assert.equal((await dash('admin')).status, 200)
    assert.equal((await dash('managerA', 'buildingId=abc')).status, 400)
    assert.equal((await dash('managerA', `buildingId=${A.id}&period=2026-13`)).status, 400)
  })

  test('tổng hợp doanh thu, công nợ, việc cần xử lý', async () => {
    const period = addMonths(periodOf(), -1)
    const ym = period.toISOString().slice(0, 7)
    const day = (d) => new Date(Date.UTC(2026, 0, d))
    await makeInvoice({ fresh: true, code: 'HD1', total: 3_000_000, paidAmount: 3_000_000, status: 'PAID', period })
    await makeInvoice({ fresh: true, code: 'HD2', total: 2_000_000, paidAmount: 500_000, status: 'PARTIAL', period })
    await makeInvoice({ fresh: true, code: 'HD3', total: 1_000_000, status: 'OVERDUE', period, dueDate: day(15) })
    await makeInvoice({ fresh: true, code: 'HD4', total: 9_000_000, status: 'DRAFT', period })
    await makeInvoice({ fresh: true, code: 'HD5', total: 7_000_000, status: 'CANCELLED', period })
    // hóa đơn quá hạn của kỳ cũ hơn vẫn nằm trong công nợ nhưng không tính vào doanh thu kỳ đang xem
    await makeInvoice({
      code: 'HD6',
      total: 4_000_000,
      status: 'OVERDUE',
      period: addMonths(period, -2),
      dueDate: day(15),
    })
    // tòa khác không lẫn vào
    const roomB = await prisma.room.create({ data: { buildingId: B.id, code: 'P1' } })
    const contractB = await prisma.contract.create({
      data: { buildingId: B.id, roomId: roomB.id, representativeId: rep.id, rent: 1, startDate: START },
    })
    await makeInvoice({
      code: 'HDB',
      buildingId: B.id,
      roomId: roomB.id,
      contractId: contractB.id,
      total: 50_000_000,
      status: 'OVERDUE',
      period,
      dueDate: day(15),
    })
    await prisma.payment.create({
      data: {
        invoiceId: (await prisma.invoice.findFirstOrThrow({ where: { code: 'HD2' } })).id,
        amount: 1,
        status: 'PENDING',
      },
    })

    const res = await dash('managerA', `buildingId=${A.id}&period=${ym}`)
    assert.equal(res.status, 200)
    const d = res.body
    assert.equal(d.period, ym)
    assert.equal(d.month.invoiced, 3_000_000 + 2_000_000 + 1_000_000)
    assert.equal(d.month.collected, 3_500_000)
    assert.equal(d.month.outstanding, 2_500_000)
    assert.equal(d.month.draftCount, 1)
    assert.equal(d.month.paidCount, 1)
    assert.equal(d.month.partialCount, 1)
    assert.equal(d.month.overdueCount, 1)
    assert.equal(d.overdue.count, 2)
    assert.equal(d.overdue.amount, 5_000_000)
    assert.equal(d.overdue.top[0].code, 'HD6')
    assert.equal(d.overdue.top[0].remaining, 4_000_000)
    assert.ok(d.overdue.top[0].daysOverdue >= 1)
    assert.equal(d.trend.length, 6)
    assert.equal(d.trend.at(-1).period, ym)
    assert.equal(d.trend.at(-1).invoiced, 6_000_000)
    assert.equal(d.trend.at(0).invoiced, 0)
    assert.equal(d.todo.pendingPayments, 1)
    const roomsA = await prisma.room.count({ where: { buildingId: A.id } })
    assert.equal(d.rooms.total, roomsA)
    assert.equal(d.rooms.occupied, roomsA)
  })

  test('mặc định là kỳ hiện tại, tòa trống vẫn trả số 0', async () => {
    const res = await dash('admin', `buildingId=${B.id}`)
    assert.equal(res.status, 200)
    assert.equal(res.body.period, periodOf().toISOString().slice(0, 7))
    assert.equal(res.body.month.invoiced, 0)
    assert.equal(res.body.overdue.count, 0)
    assert.equal(res.body.overdue.top.length, 0)
  })
})
