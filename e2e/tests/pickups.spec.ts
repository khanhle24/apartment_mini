import { expect, test } from '@playwright/test'
import { loginHome, USERS } from '../fixtures'

test.use({ viewport: { width: 390, height: 844 } })

test('lịch lấy xe: chọn giờ chưa lưu, xác nhận mới lưu', async ({ page }) => {
  await loginHome(page, USERS.tenant)
  await page.goto('/pickups')

  await page.getByRole('radio', { name: '06:00' }).click()
  await expect(page.getByText('Đang chọn 06:00 · chưa lưu')).toBeVisible()

  // Giữ giờ cũ: bỏ lựa chọn, không gửi gì lên máy chủ
  await page.getByRole('button', { name: 'Bỏ chọn' }).click()
  await expect(page.getByText('Chưa chọn giờ')).toBeVisible()

  await page.getByRole('radio', { name: '06:00' }).click()
  await page.getByRole('button', { name: 'Xác nhận giờ 06:00' }).click()
  await expect(page.getByText('Đã lưu 06:00')).toBeVisible()

  // Tải lại trang: giờ đã lưu thật trên máy chủ
  await page.reload()
  await expect(page.getByText('Đã lưu 06:00')).toBeVisible()
})
