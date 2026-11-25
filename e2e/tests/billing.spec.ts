import { expect, test, type Browser } from '@playwright/test'
import { currentPeriod, loginHome, USERS } from '../fixtures'

/**
 * Một vòng hóa đơn trọn vẹn: quản lý chốt số → tạo nháp → phát hành;
 * người thuê (điện thoại) nhận hóa đơn → báo đã chuyển khoản; quản lý xác nhận → hóa đơn đã thanh toán.
 */
test.describe.configure({ mode: 'serial' })

const DESKTOP = { width: 1366, height: 900 }
const PHONE = { width: 390, height: 844 }

async function openAs(browser: Browser, phone: string, viewport: { width: number; height: number }) {
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  await loginHome(page, phone)
  return page
}

test('vòng hóa đơn: chốt số, phát hành, báo chuyển khoản, xác nhận', async ({ browser }) => {
  const manager = await openAs(browser, USERS.manager, DESKTOP)

  // 1. Chốt số phòng P101 (lần đầu: nhập cả số cũ)
  await manager.goto(`/billing?tab=board&period=${currentPeriod()}`)
  const row = manager.getByRole('row', { name: /P101/ })
  await row.getByRole('button', { name: 'Chốt số' }).click()
  const sheet = manager.getByRole('dialog', { name: /Chốt số phòng P101/ })
  await sheet.locator('#electricOld').fill('1200')
  await sheet.locator('#electricNew').fill('1320')
  await sheet.locator('#waterOld').fill('50')
  await sheet.locator('#waterNew').fill('54')
  await sheet.getByRole('button', { name: 'Lưu', exact: true }).click()
  await expect(manager.getByText('Đã lưu chỉ số phòng P101')).toBeVisible()

  // 2. Tạo nháp rồi phát hành
  await manager.getByRole('button', { name: /Tạo hóa đơn nháp \(1\)/ }).click()
  await expect(manager.getByText(/Đã tạo 1 hóa đơn nháp/)).toBeVisible()
  await manager.getByRole('button', { name: /Phát hành tất cả nháp \(1\)/ }).click()
  await manager.getByRole('dialog').getByRole('button', { name: 'Phát hành' }).click()
  await expect(manager.getByText('Đã phát hành 1 hóa đơn')).toBeVisible()

  // 3. Người thuê thấy hóa đơn trên trang chủ và báo đã chuyển khoản
  const tenant = await openAs(browser, USERS.tenant, PHONE)
  await expect(tenant.getByText('Còn phải trả').first()).toBeVisible()
  await tenant.getByRole('button', { name: 'Thanh toán' }).click()
  await expect(tenant).toHaveURL(/\/invoices\/\d+/)
  await tenant.getByRole('button', { name: 'Tôi đã chuyển khoản' }).click()
  await tenant.getByRole('button', { name: 'Gửi báo' }).click()
  await expect(tenant.getByText(/Chờ xác nhận/).first()).toBeVisible()

  // 4. Quản lý xác nhận khoản chờ
  await manager.goto('/billing?tab=payments')
  await manager.getByRole('button', { name: 'Xác nhận' }).first().click()
  await manager.getByRole('dialog').getByRole('button', { name: 'Xác nhận đã nhận tiền' }).click()
  await expect(manager.getByText('Đã xác nhận thanh toán')).toBeVisible()

  // 5. Hóa đơn của người thuê đã thanh toán đủ
  await tenant.reload()
  await expect(tenant.getByText(/Đã thanh toán đủ/)).toBeVisible()
})
