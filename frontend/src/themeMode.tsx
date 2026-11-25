import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react'
import { ConfigProvider } from 'antd'
import type { Locale } from 'antd/es/locale'
import { buildTheme, type ThemeMode } from './theme'
import { applyMode, darkQuery, readPreference, STORAGE_KEY, type ThemePreference } from './themeInit'

export type { ThemePreference }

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

  // useLayoutEffect: đổi màu trước khi trình duyệt vẽ, không có khung hình lệch màu
  useLayoutEffect(() => applyMode(mode), [mode])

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
