import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { prisma, resetDb } from './helpers/db.js'
import { createBuilding, createManager, loginAs } from './helpers/factory.js'

let A, manager
before(async () => {
  await resetDb()
  A = await createBuilding('Tòa A')
  manager = await loginAs(await createManager(A))
})
after(() => prisma.$disconnect())

const patch = (body) => manager.agent.patch(`/api/buildings/${A.id}`).set(manager.auth).send(body)

describe('Cài đặt tòa', () => {
  test('lưu tài khoản ngân hàng hợp lệ rồi xóa bằng null / chuỗi rỗng', async () => {
    let res = await patch({ bankBin: '970436', bankAccountNo: '0123456789', bankAccountName: 'NGUYEN VAN A' })
    assert.equal(res.status, 200)
    assert.equal(res.body.bankAccountNo, '0123456789')
    res = await patch({ bankBin: null, bankAccountNo: '', bankAccountName: '' })
    assert.equal(res.status, 200)
    assert.equal(res.body.bankBin, null)
    assert.equal(res.body.bankAccountNo, null)
  })

  test('từ chối mã BIN và số tài khoản sai định dạng', async () => {
    assert.equal((await patch({ bankBin: '12' })).status, 400)
    assert.equal((await patch({ bankAccountNo: '12ab' })).status, 400)
  })

  test('giờ lấy xe: bắt đầu phải trước kết thúc, đúng dạng HH:mm', async () => {
    assert.equal((await patch({ pickupFrom: '09:00', pickupTo: '04:00' })).status, 400)
    assert.equal((await patch({ pickupCutoff: '25:00' })).status, 400)
    const ok = await patch({ pickupFrom: '04:00', pickupTo: '09:00', pickupCutoff: '21:30' })
    assert.equal(ok.status, 200)
  })

  test('hạn thanh toán trong khoảng 1–28', async () => {
    assert.equal((await patch({ invoiceDueDay: 31 })).status, 400)
    assert.equal((await patch({ invoiceDueDay: 15 })).status, 200)
  })
})
