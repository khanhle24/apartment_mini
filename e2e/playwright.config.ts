import { defineConfig } from '@playwright/test'

/**
 * Kiểm thử giao diện các luồng chính (đăng nhập, hóa đơn, lịch lấy xe) trên trình duyệt thật.
 * Tự bật API (cổng 3101, DB chungcu_test — bị xóa sạch mỗi lần chạy) và giao diện (cổng 5174),
 * không đụng tới bản đang chạy để phát triển (3001 / 5173). Chạy: npm run e2e
 */
const API_PORT = 3101
const WEB_PORT = 5174

export default defineConfig({
  testDir: './tests',
  // Các bài dùng chung một DB: chạy lần lượt
  workers: 1,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  globalSetup: './global-setup.ts',
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    locale: 'vi-VN',
    timezoneId: 'Asia/Ho_Chi_Minh',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: [
    {
      command: 'node --env-file=../backend/.env.test ../backend/src/server.js',
      url: `http://localhost:${API_PORT}/api/health`,
      env: { PORT: String(API_PORT), CLIENT_ORIGIN: `http://localhost:${WEB_PORT}`, NODE_ENV: 'test' },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `npm run dev -w frontend -- --port ${WEB_PORT} --strictPort`,
      cwd: '..',
      url: `http://localhost:${WEB_PORT}`,
      env: { VITE_API_TARGET: `http://localhost:${API_PORT}` },
      // Vite in lỗi "ws proxy socket error" mỗi khi đóng trình duyệt giữa chừng: bỏ để dễ đọc kết quả
      stderr: 'ignore',
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
})
