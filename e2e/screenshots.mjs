/**
 * Chụp ảnh màn hình cho README từ bản demo đang chạy (không thuộc bộ kiểm thử `npm run e2e`).
 * Cần bật trước API với DEMO_MODE=true và giao diện, rồi chạy ở thư mục gốc:
 *   node e2e/screenshots.mjs [địa chỉ giao diện, mặc định http://localhost:5175]
 * Ảnh ghi vào docs/screenshots/.
 */
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const BASE = process.argv[2] ?? 'http://localhost:5175'
const OUT = fileURLToPath(new URL('../docs/screenshots/', import.meta.url))

const DESKTOP = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 }
const MOBILE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }

const ROLE_BUTTON = { MANAGER: /Vào vai Quản lý/, TENANT: /Vào vai Người thuê/ }

const shots = [
  { file: 'login-mobile.png', device: MOBILE },
  { file: 'manager-dashboard.png', device: DESKTOP, role: 'MANAGER', path: '/' },
  { file: 'manager-billing.png', device: DESKTOP, role: 'MANAGER', path: '/billing' },
  { file: 'tenant-home.png', device: MOBILE, role: 'TENANT', path: '/' },
  {
    file: 'tenant-invoice.png',
    device: MOBILE,
    role: 'TENANT',
    path: '/invoices',
    openFirst: '.ui-row-card--clickable',
  },
  { file: 'tenant-pickups.png', device: MOBILE, role: 'TENANT', path: '/pickups' },
  { file: 'tenant-chat.png', device: MOBILE, role: 'TENANT', path: '/chat', openFirst: 'text=Nhóm chung' },
]

/** Đợi trang tải xong dữ liệu: hết yêu cầu mạng và hết vòng quay chờ */
async function settle(page) {
  await page.waitForLoadState('networkidle')
  await page
    .locator('.ant-spin-spinning, .app-page-loading')
    .first()
    .waitFor({ state: 'detached', timeout: 10_000 })
    .catch(() => {})
  await page.waitForTimeout(400)
}

const browser = await chromium.launch()
await mkdir(OUT, { recursive: true })
try {
  for (const shot of shots) {
    const context = await browser.newContext({
      ...shot.device,
      baseURL: BASE,
      locale: 'vi-VN',
      timezoneId: 'Asia/Ho_Chi_Minh',
      colorScheme: 'light',
      reducedMotion: 'reduce',
    })
    const page = await context.newPage()
    await page.goto('/login')
    await settle(page)
    if (shot.role) {
      await page.getByRole('button', { name: ROLE_BUTTON[shot.role] }).click()
      await page.waitForURL((url) => !url.pathname.startsWith('/login'))
      await page.goto(shot.path)
      await settle(page)
      if (shot.openFirst) {
        await page.locator(shot.openFirst).first().click()
        await settle(page)
      }
    }
    await page.screenshot({ path: OUT + shot.file })
    console.log(`Đã chụp ${shot.file}`)
    await context.close()
  }
} finally {
  await browser.close()
}
