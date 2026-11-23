import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { calculateInvoice, DEFAULT_PRICES, invoiceCode, meterUsage } from '../src/modules/billing/calculate.js'
import { vietQrUrl } from '../src/modules/billing/qr.js'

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

test('mã hóa đơn lập lại thêm hậu tố R2, R3 và vẫn chỉ gồm chữ số/chữ cái', () => {
  const period = new Date(Date.UTC(2026, 10, 1))
  assert.equal(invoiceCode(period, 'P-301', 2), 'HD2611P301R2')
  assert.equal(invoiceCode(period, 'p.3/01', 3), 'HD2611P301R3')
})

test('thay đồng hồ: cộng phần đồng hồ cũ dùng nốt với phần đồng hồ mới', () => {
  // Số cũ 9900, đồng hồ cũ chạy tới 9999 (99 số), đồng hồ mới bắt đầu 0 và hiện 45 (45 số) → 144
  const used = meterUsage({ label: 'điện', oldValue: 9900, newValue: 45, replacement: { oldFinal: 9999, newStart: 0 } })
  assert.equal(used, 144)
  assert.throws(() => meterUsage({ label: 'điện', oldValue: 9900, newValue: 45 }), /Thay đồng hồ/)
  assert.throws(
    () => meterUsage({ label: 'điện', oldValue: 100, newValue: 5, replacement: { oldFinal: 50, newStart: 0 } }),
    /nhỏ hơn số cũ/,
  )
})

test('tính tiền khi có thay đồng hồ dùng lượng đã tính', () => {
  const { items } = calculateInvoice({
    rent: 1_000_000,
    reading: { electricOld: 9900, electricNew: 45, waterOld: 0, waterNew: 0, electricUsed: 144, waterUsed: 0 },
    peopleCount: 1,
    parkingCount: 0,
    prices: DEFAULT_PRICES,
  })
  assert.equal(items.find((i) => i.code === 'ELECTRICITY').amount, 144 * 3800)
})

describe('QR VietQR', () => {
  const base = {
    bin: '970436',
    accountNo: '0123456789',
    accountName: 'NGUYEN VAN A',
    amount: 4_501_000,
    content: 'HD2611P301',
  }
  test('đủ thông tin: có số tài khoản, số tiền và nội dung là mã hóa đơn', () => {
    const url = vietQrUrl(base)
    assert.match(url, /^https:\/\/img\.vietqr\.io\/image\/970436-0123456789-compact2\.png\?/)
    assert.match(url, /amount=4501000/)
    assert.match(url, /addInfo=HD2611P301/)
    assert.match(url, /accountName=NGUYEN%20VAN%20A/)
  })
  test('chưa cấu hình tài khoản hoặc số tiền không hợp lệ thì không có QR', () => {
    assert.equal(vietQrUrl({ ...base, bin: null }), null)
    assert.equal(vietQrUrl({ ...base, accountNo: '12ab' }), null)
    assert.equal(vietQrUrl({ ...base, amount: 0 }), null)
    assert.equal(vietQrUrl({ ...base, amount: 10.5 }), null)
  })
  test('không chèn được tham số lạ qua nội dung hoặc tên chủ tài khoản', () => {
    const url = vietQrUrl({ ...base, content: 'HD1&amount=1', accountName: 'A&B#C' })
    assert.equal(new URL(url).searchParams.get('amount'), '4501000')
    assert.equal(new URL(url).searchParams.get('accountName'), 'A&B#C')
  })
})
