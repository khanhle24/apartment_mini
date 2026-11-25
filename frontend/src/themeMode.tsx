import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ConfigProvider } from 'antd'
import type { Locale } from 'antd/es/locale'
import { applyCssVariables, buildTheme, semantic, type ThemeMode } from './theme'

/** Lựa chọn của người dùng: sáng, tối, hoặc theo cài đặt của máy (mặc định) */
export type ThemePreference = ThemeMode | 'system'

const STORAGE_KEY = 'theme-mode'
const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)')

function readPreference(): ThemePreference {
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    return v === 'light' || v === 'dark' ? v : 'system'
  } catch {
    // localStorage bị chặn (chế độ riêng tư cũ): theo máy
    return 'system'
  }
}

interface ThemeModeValue {
  /** Chế độ đang hiển thị */
  mode: ThemeMode
  preference: ThemePreference
  setPreference: (p: ThemePreference) => void
}

const ThemeModeContext = createContext<ThemeModeValue | null>(null)

/**
 * Chế độ sáng/tối (design-system mục 7): lưu lựa chọn trên máy, "Theo máy" thì theo prefers-color-scheme.
 * Mỗi lần đổi: truyền theme Ant Design tương ứng và gắn lại CSS variables lên <html>.
 */
export function ThemeModeProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>(readPreference)
  const [systemDark, setSystemDark] = useState(() => darkQuery().matches)

  useEffect(() => {
    const mq = darkQuery()
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const mode: ThemeMode = preference === 'system' ? (systemDark ? 'dark' : 'light') : preference

  useEffect(() => {
    applyCssVariables(mode)
    // Màu thanh trình duyệt trên điện thoại trùng nền header
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', semantic[mode].bgSurface)
  }, [mode])

  const value = useMemo<ThemeModeValue>(
    () => ({
      mode,
      preference,
      setPreference: (p) => {
        setPreferenceState(p)
        try {
          if (p === 'system') localStorage.removeItem(STORAGE_KEY)
          else localStorage.setItem(STORAGE_KEY, p)
        } catch {
          // Không lưu được thì vẫn đổi trong phiên này
        }
      },
    }),
    [mode, preference],
  )
  const antdTheme = useMemo(() => buildTheme(mode), [mode])

  return (
    <ThemeModeContext.Provider value={value}>
      <ConfigProvider theme={antdTheme} locale={locale}>
        {children}
      </ConfigProvider>
    </ThemeModeContext.Provider>
  )
}

export function useThemeMode() {
  const ctx = useContext(ThemeModeContext)
  if (!ctx) throw new Error('useThemeMode phải nằm trong ThemeModeProvider')
  return ctx
}
