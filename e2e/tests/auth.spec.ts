import { expect, test } from '@playwright/test'
import { login, PASSWORD, USERS } from '../fixtures'

test.use({ viewport: { width: 390, height: 844 } })

test('sai mật khẩu: báo lỗi, không vào được', async ({ page }) => {
  await login(page, USERS.tenant, 'SaiMatKhau9')
  await expect(page.getByText('Số điện thoại hoặc mật khẩu không đúng')).toBeVisible()
  await expect(page).toHaveURL(/\/login/)
})

test('người mới: đồng ý quyền riêng tư → đổi mật khẩu tạm → vào trang chủ', async ({ page }) => {
  await login(page, USERS.newcomer)
  await expect(page).toHaveURL(/\/privacy/)
  await page.getByText('Tôi đã đọc và đồng ý').click()
  await page.getByRole('button', { name: 'Đồng ý và tiếp tục' }).click()

  await expect(page).toHaveURL(/\/change-password/)
  await page.getByLabel('Mật khẩu hiện tại').fill(PASSWORD)
  await page.getByLabel('Mật khẩu mới', { exact: true }).fill('MatKhauMoi2026')
  await page.getByLabel('Nhập lại mật khẩu mới').fill('MatKhauMoi2026')
  await page.getByRole('button', { name: 'Lưu mật khẩu mới' }).click()

  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Mới')
})
