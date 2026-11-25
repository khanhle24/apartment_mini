import { expect, type Page } from '@playwright/test'

/** Tài khoản do e2e/seed.mjs tạo (chỉ có trong DB test). Giữ đồng bộ với tệp đó. */
export const PASSWORD = 'E2e-MatKhau1'
export const USERS = {
  manager: '0911000001',
  tenant: '0911000002', // đại diện P101, có xe đã duyệt
  newcomer: '0911000003', // P102, chưa đồng ý quyền riêng tư, còn mật khẩu tạm
}

/** Kỳ hóa đơn hiện tại theo giờ Việt Nam, dạng YYYY-MM */
export function currentPeriod() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit' })
    .formatToParts(new Date())
    .reduce<Record<string, string>>((acc, p) => ({ ...acc, [p.type]: p.value }), {})
  return `${parts.year}-${parts.month}`
}

export async function login(page: Page, phone: string, password = PASSWORD) {
  await page.goto('/login')
  await page.getByLabel('Số điện thoại').fill(phone)
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
}

/** Đăng nhập và chờ vào tới trang chủ */
export async function loginHome(page: Page, phone: string) {
  await login(page, phone)
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Chào')
}
