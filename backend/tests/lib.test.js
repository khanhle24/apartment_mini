import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { loadConfig } from '../src/config.js'
import { normalizePhone, normalizePlate } from '../src/lib/phone.js'
import { addMonths, isPastTimeOfDay, periodOf, vnToday } from '../src/lib/time.js'

describe('Cấu hình môi trường', () => {
  const base = {
    DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
    JWT_ACCESS_SECRET: 'dev-access-secret-change-me',
    JWT_REFRESH_SECRET: 'dev-refresh-secret-change-me',
  }
  const strong = (s) => s.repeat(40).slice(0, 48)

  test('development chấp nhận secret mặc định', () => {
    assert.equal(loadConfig({ ...base, NODE_ENV: 'development' }).isProduction, false)
  })

  test('production từ chối secret mặc định', () => {
    assert.throws(() => loadConfig({ ...base, NODE_ENV: 'production', CLIENT_ORIGIN: 'https://x.vn' }), /secret/)
  })

  const prodEnv = {
    ...base,
    NODE_ENV: 'production',
    TRUST_PROXY: '1',
    CLIENT_ORIGIN: 'https://x.vn',
    JWT_ACCESS_SECRET: strong('aB3'),
    JWT_REFRESH_SECRET: strong('xY9'),
  }

  test('production hợp lệ thì chạy được', () => {
    assert.equal(loadConfig(prodEnv).isProduction, true)
  })

  test('production từ chối CLIENT_ORIGIN không phải https', () => {
    assert.throws(() => loadConfig({ ...prodEnv, CLIENT_ORIGIN: 'http://x.vn' }), /https/)
  })

  test('production bắt buộc TRUST_PROXY ≥ 1', () => {
    assert.throws(() => loadConfig({ ...prodEnv, TRUST_PROXY: '0' }), /TRUST_PROXY/)
  })

  test('secret ngẫu nhiên tình cờ chứa chữ "dev" hay "secret" vẫn hợp lệ', () => {
    const lucky = 'k9Qz-DevX_7pLsecretR2vT8nWq4bYc0eHjM5uA1gF6iO3'
    assert.equal(loadConfig({ ...prodEnv, JWT_ACCESS_SECRET: lucky }).isProduction, true)
  })

  test('thiếu DATABASE_URL thì báo lỗi rõ ràng', () => {
    assert.throws(
      () => loadConfig({ JWT_ACCESS_SECRET: 'a'.repeat(20), JWT_REFRESH_SECRET: 'b'.repeat(20) }),
      /DATABASE_URL/,
    )
  })
})

describe('Giờ Việt Nam', () => {
  test('23:30 ngày 31/12 giờ VN (16:30 UTC) vẫn là ngày 31/12', () => {
    assert.equal(vnToday(new Date('2026-12-31T16:30:00Z')).toISOString(), '2026-12-31T00:00:00.000Z')
  })

  test('00:30 ngày 1/1 giờ VN (17:30 UTC hôm trước) đã là ngày 1/1 và kỳ tháng 1', () => {
    const now = new Date('2026-12-31T17:30:00Z')
    assert.equal(vnToday(now).toISOString(), '2027-01-01T00:00:00.000Z')
    assert.equal(periodOf(now).toISOString(), '2027-01-01T00:00:00.000Z')
  })

  test('cộng tháng qua năm', () => {
    assert.equal(addMonths(new Date(Date.UTC(2026, 11, 1)), 1).toISOString(), '2027-01-01T00:00:00.000Z')
  })

  test('mốc chốt 21:30 giờ VN', () => {
    assert.equal(isPastTimeOfDay('21:30', new Date('2026-11-21T14:29:00Z')), false) // 21:29 VN
    assert.equal(isPastTimeOfDay('21:30', new Date('2026-11-21T14:30:00Z')), true) // 21:30 VN
  })
})

describe('Chuẩn hóa', () => {
  test('số điện thoại', () => {
    assert.equal(normalizePhone('+84 912 345 678'), '0912345678')
    assert.equal(normalizePhone('0912.345.678'), '0912345678')
    assert.equal(normalizePhone('12345'), null)
  })

  test('biển số', () => {
    assert.equal(normalizePlate('29B1-123.45'), '29B112345')
  })
})
