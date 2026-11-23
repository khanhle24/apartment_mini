import assert from 'node:assert/strict'
import { after, beforeEach, describe, test } from 'node:test'
import ExcelJS from 'exceljs'
import { cellDate, cellDecimal, cellInt } from '../src/modules/imports/excel.js'
import { buildTemplate } from '../src/modules/imports/excel.js'
import { prisma, resetDb } from './helpers/db.js'
import { createBuilding, createManager, createTenant, loginAs, newClient } from './helpers/factory.js'

let A, B, as, tenantA
beforeEach(async () => {
  await resetDb()
  A = await createBuilding('Tòa A')
  B = await createBuilding('Tòa B')
  tenantA = await createTenant(A, { roomCode: 'P101' }) // P101 đang có người
  as = {
    managerA: await loginAs(await createManager(A)),
    managerB: await loginAs(await createManager(B)),
    tenantA: await loginAs(tenantA),
  }
})
after(() => prisma.$disconnect())

/** Tạo file .xlsx từ file mẫu, điền các dòng cho 2 trang. */
async function makeFile({ rooms = [], tenants = [] }) {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(await buildTemplate())
  rooms.forEach((r) => wb.getWorksheet('Phong').addRow(r))
  tenants.forEach((t) => wb.getWorksheet('NguoiThue').addRow(t))
  return Buffer.from(await wb.xlsx.writeBuffer())
}

const send = (who, step, buffer, name = 'du-lieu.xlsx', buildingId = A.id) =>
  as[who].agent.post(`/api/imports/${step}?buildingId=${buildingId}`).set(as[who].auth).attach('file', buffer, {
    filename: name,
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })

const VALID = {
  rooms: [
    ['P201', 2, 20, 3500000, 3, ''],
    ['p 202', 2, 18, '3.200.000', 2, 'Cửa sổ'],
  ],
  tenants: [
    ['P201', 'Nguyễn Văn A', '0912 000 001', 'a@mail.com', 'x', 3500000, '01/11/2026', 3500000, '01/11/2026', 30],
    ['P201', 'Trần Thị B', '0912000002', '', '', '', '', '', '', ''],
    ['P202', 'Lê Văn C', '+84912000003', '', 'X', '3,200,000', new Date(Date.UTC(2026, 10, 5)), '', '', ''],
  ],
}

test('đọc ngày và số trong ô Excel ở nhiều dạng', () => {
  assert.equal(cellDate('05/11/2026').toISOString(), '2026-11-05T00:00:00.000Z')
  assert.equal(cellDate('2026-11-05').toISOString(), '2026-11-05T00:00:00.000Z')
  assert.equal(cellDate(46331).toISOString().slice(0, 10), '2026-11-05') // số seri Excel
  assert.equal(cellDate('31/02/2026'), undefined, 'ngày không tồn tại')
  assert.equal(cellDate(''), null)
  assert.equal(cellInt('3.500.000'), 3500000)
  assert.equal(cellInt('3,500,000đ'), 3500000)
  assert.ok(Number.isNaN(cellInt('ba triệu')))
  // Số lẻ không bị đọc nhầm thành số nghìn
  assert.ok(Number.isNaN(cellInt('20.5')), '"20.5" không phải 205')
  assert.ok(Number.isNaN(cellInt(20.5)))
  assert.equal(cellDecimal('20,5'), 20.5)
  assert.equal(cellDecimal('20.5'), 20.5)
  assert.equal(cellDecimal(18), 18)
  assert.ok(Number.isNaN(cellDecimal('2.500.000')))
})

describe('File mẫu', () => {
  test('quản lý tải được, có đủ các trang; tòa khác / người thuê bị chặn', async () => {
    const res = await as.managerA.agent
      .get(`/api/imports/template?buildingId=${A.id}`)
      .set(as.managerA.auth)
      .buffer(true)
      .parse((r, cb) => {
        const chunks = []
        r.on('data', (c) => chunks.push(c))
        r.on('end', () => cb(null, Buffer.concat(chunks)))
      })
    assert.equal(res.status, 200)
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(res.body)
    assert.deepEqual(
      wb.worksheets.map((w) => w.name),
      ['HuongDan', 'Phong', 'NguoiThue'],
    )
    assert.equal(
      (await as.managerB.agent.get(`/api/imports/template?buildingId=${A.id}`).set(as.managerB.auth)).status,
      403,
    )
    assert.equal(
      (await as.tenantA.agent.get(`/api/imports/template?buildingId=${A.id}`).set(as.tenantA.auth)).status,
      403,
    )
  })
})

describe('Xem trước', () => {
  test('file đúng: tóm tắt chính xác, không ghi gì vào DB', async () => {
    const res = await send('managerA', 'preview', await makeFile(VALID))
    assert.equal(res.status, 200, JSON.stringify(res.body))
    assert.deepEqual(res.body.errors, [])
    assert.deepEqual(res.body.summary, {
      newRooms: 2,
      existingRooms: 0,
      contracts: 2,
      people: 3,
      newAccounts: 3,
      errors: 0,
    })
    assert.equal(await prisma.room.count({ where: { buildingId: A.id } }), 1, 'chưa tạo phòng nào')
    assert.equal(await prisma.user.count({ where: { phone: '0912000001' } }), 0)
  })

  test('báo lỗi từng dòng', async () => {
    const res = await send(
      'managerA',
      'preview',
      await makeFile({
        rooms: [['P201'], ['P201']],
        tenants: [
          ['P201', 'Không Đại Diện', '0912000001', '', '', 3000000, '01/11/2026'],
          ['P201', 'Trùng Số', '0912000001'],
          ['P101', 'Phòng Có Người', '0912000004', '', 'x', 3000000, '01/11/2026'],
          ['P999', 'Phòng Ma', '0912000005', '', 'x', 3000000, '01/11/2026'],
          ['P201', 'Số Sai', '12345'],
          ['P201', 'Đang Ở Chỗ Khác', tenantA.phone],
          ['P201', 'Email Sai', '0912000006', 'khong-phai-email'],
        ],
      }),
    )
    assert.equal(res.status, 200)
    const messages = res.body.errors.map((e) => `${e.sheet}:${e.row}:${e.message}`).join('\n')
    for (const expected of [
      /Phong:3:.*lặp/,
      /NguoiThue:3:.*trùng với dòng 2/,
      /NguoiThue:4:.*P101 đang có người thuê/,
      /NguoiThue:5:.*P999 chưa có/,
      /NguoiThue:6:.*không hợp lệ/,
      /NguoiThue:7:.*đang ở phòng P101/,
      /NguoiThue:8:.*Email/,
      /NguoiThue:2:.*đúng một người ghi "x"/,
    ]) {
      assert.match(messages, expected)
    }
  })

  test('email trùng trong file và số lẻ ở cột số nguyên được báo theo dòng, tên cột tiếng Việt', async () => {
    const res = await send(
      'managerA',
      'preview',
      await makeFile({
        rooms: [['P201', '2.5', '20,5']],
        tenants: [
          ['P201', 'Người Một', '0912000001', 'chung@mail.com', 'x', 3000000, '01/11/2026'],
          ['P201', 'Người Hai', '0912000002', 'Chung@Mail.com'],
        ],
      }),
    )
    const messages = res.body.errors.map((e) => `${e.sheet}:${e.row}:${e.message}`).join('\n')
    assert.match(messages, /NguoiThue:3:.*chung@mail.com trùng với dòng 2/)
    assert.match(messages, /Phong:2:.*"Tầng" phải là số nguyên/)
    assert.doesNotMatch(messages, /Diện tích/, 'diện tích 20,5 hợp lệ')
    assert.equal(res.body.rooms[0].area, 20.5)
  })

  test('phòng đã có và đang trống: nhận người vào phòng đó, phòng không bị tạo lại', async () => {
    await prisma.room.create({ data: { buildingId: A.id, code: 'P201' } })
    const res = await send('managerA', 'preview', await makeFile(VALID))
    assert.equal(res.body.summary.existingRooms, 1)
    assert.equal(res.body.summary.newRooms, 1)
    assert.equal(res.body.errors.length, 0)
  })
})

describe('Nhập', () => {
  test('tạo phòng, hợp đồng, tài khoản trong một lần; mật khẩu tạm đăng nhập được', async () => {
    const res = await send('managerA', 'commit', await makeFile(VALID))
    assert.equal(res.status, 201, JSON.stringify(res.body))
    assert.equal(res.body.credentials.length, 3)
    assert.equal(await prisma.contract.count({ where: { buildingId: A.id, status: 'ACTIVE' } }), 3)
    const p202 = await prisma.room.findUnique({ where: { buildingId_code: { buildingId: A.id, code: 'P202' } } })
    assert.equal(p202.status, 'OCCUPIED')
    assert.equal(p202.defaultRent, 3200000)
    const contract = await prisma.contract.findFirst({ where: { roomId: p202.id }, include: { representative: true } })
    assert.equal(contract.rent, 3200000)
    assert.equal(contract.startDate.toISOString().slice(0, 10), '2026-11-05')
    const cred = res.body.credentials.find((c) => c.phone === '0912000003')
    assert.equal(cred.roomCode, 'P202')
    const login = await newClient().post('/api/auth/login').send({ phone: cred.phone, password: cred.tempPassword })
    assert.equal(login.status, 200)
    assert.ok(await prisma.auditLog.findFirst({ where: { action: 'BULK_IMPORT' } }))
  })

  test('còn lỗi thì không lưu gì cả', async () => {
    const bad = await makeFile({ ...VALID, tenants: [...VALID.tenants, ['P201', 'Lỗi', 'sai-so']] })
    const res = await send('managerA', 'commit', bad)
    assert.equal(res.status, 400)
    assert.ok(res.body.details.length >= 1)
    assert.equal(await prisma.room.count({ where: { buildingId: A.id } }), 1)
    assert.equal(await prisma.user.count({ where: { phone: { startsWith: '091200000' } } }), 0)
  })

  test('quản lý tòa khác không nhập vào tòa này', async () => {
    assert.equal((await send('managerB', 'commit', await makeFile(VALID))).status, 403)
  })
})

describe('Kiểm tra file tải lên', () => {
  test('file giả đuôi .xlsx, file sai đuôi, file quá 2MB đều bị từ chối', async () => {
    const fake = await send('managerA', 'preview', Buffer.from('xin chao, day khong phai excel'))
    assert.equal(fake.status, 400)
    const csv = await send('managerA', 'preview', await makeFile(VALID), 'du-lieu.csv')
    assert.equal(csv.status, 400)
    const big = Buffer.concat([Buffer.from('PK'), Buffer.alloc(2 * 1024 * 1024 + 10)])
    const huge = await send('managerA', 'preview', big)
    assert.equal(huge.status, 400)
    assert.match(huge.body.error, /quá lớn/)
  })

  test('file zip nhưng không phải bảng tính → báo lỗi dễ hiểu', async () => {
    const res = await send('managerA', 'preview', Buffer.concat([Buffer.from('PK'), Buffer.alloc(100)]))
    assert.equal(res.status, 400)
    assert.match(res.body.error, /Excel|mẫu/)
  })
})
