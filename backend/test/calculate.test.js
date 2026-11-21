import assert from 'node:assert/strict'
import { test } from 'node:test'
import { calculateInvoice, DEFAULT_PRICES, invoiceCode } from '../src/modules/billing/calculate.js'

test('ví dụ trong SPEC 3.5: tổng 4.501.000đ', () => {
  const { items, total } = calculateInvoice({
    rent: 3_500_000,
    reading: { electricOld: 1200, electricNew: 1320, waterOld: 50, waterNew: 54 },
    peopleCount: 2,
    parkingCount: 2,
    prices: DEFAULT_PRICES,
  })
  assert.equal(total, 4_501_000)
  assert.equal(items.find((i) => i.code === 'ELECTRICITY').amount, 456_000)
  assert.equal(items.find((i) => i.code === 'WATER').amount, 120_000)
})

test('người không gửi xe thì không tính tiền xe', () => {
  const { items } = calculateInvoice({
    rent: 3_000_000,
    reading: { electricOld: 0, electricNew: 0, waterOld: 0, waterNew: 0 },
    peopleCount: 3,
    parkingCount: 1,
    prices: DEFAULT_PRICES,
  })
  assert.equal(items.find((i) => i.code === 'PARKING').amount, 75_000)
  assert.equal(items.find((i) => i.code === 'HYGIENE').amount, 75_000)
})

test('chỉ số mới nhỏ hơn số cũ thì báo lỗi', () => {
  assert.throws(() =>
    calculateInvoice({
      rent: 1,
      reading: { electricOld: 100, electricNew: 90, waterOld: 0, waterNew: 0 },
      peopleCount: 1,
      parkingCount: 0,
      prices: DEFAULT_PRICES,
    }),
  )
})

test('mã hóa đơn', () => {
  assert.equal(invoiceCode(new Date(Date.UTC(2026, 10, 1)), 'P-301'), 'HD2611P301')
})
