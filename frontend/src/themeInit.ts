// Chế độ sáng/tối: đọc lựa chọn đã lưu và gắn màu lên <html>. Tách khỏi themeMode.tsx để main.tsx gọi trước khi vẽ.
import { applyCssVariables, semantic, type ThemeMode } from './theme'

/** Lựa chọn của người dùng: sáng, tối, hoặc theo cài đặt của máy (mặc định) */
export type ThemePreference = ThemeMode | 'system'

export const STORAGE_KEY = 'theme-mode'
export const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)')

export function readPreference(): ThemePreference {
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    return v === 'light' || v === 'dark' ? v : 'system'
  } catch {
    // localStorage bị chặn (chế độ riêng tư cũ): theo máy
    return 'system'
  }
}

/** Gắn màu theo chế độ lên <html> và thanh trình duyệt */
export function applyMode(mode: ThemeMode) {
  applyCssVariables(mode)
  // Màu thanh trình duyệt trên điện thoại trùng nền header
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', semantic[mode].bgSurface)
}

/**
 * Gọi một lần trước khi React vẽ (main.tsx): gắn đúng màu sáng/tối ngay từ đầu,
 * tránh màn hình lóe trắng với người dùng chế độ tối.
 */
export function applyInitialThemeMode() {
  const preference = readPreference()
  applyMode(preference === 'system' ? (darkQuery().matches ? 'dark' : 'light') : preference)
}
