import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { App as AntApp } from 'antd'
import viVN from 'antd/locale/vi_VN'
import dayjs from 'dayjs'
import 'dayjs/locale/vi'
import { AuthProvider } from './auth/AuthContext'
import { CurrentBuildingProvider } from './building/CurrentBuilding'
import AppRoutes from './routes/AppRoutes'
import { applyInitialThemeMode } from './themeInit'
import { ThemeModeProvider } from './themeMode'
import './styles.css'

dayjs.locale('vi')
// Màu sáng/tối phải có trước lần vẽ đầu tiên (nếu không, chế độ tối lóe trắng lúc mở app)
applyInitialThemeMode()

// PWA + Web Push: service worker chỉ nhận thông báo đẩy, không lưu cache
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined)
  })
}

// Sau lần triển khai mới, tệp JS cũ của trang con không còn trên máy chủ: tải lại trang một lần để lấy bản mới
window.addEventListener('vite:preloadError', (event) => {
  const key = 'chunk-reload-at'
  const last = Number(sessionStorage.getItem(key) ?? 0)
  if (Date.now() - last < 10_000) return // vừa tải lại mà vẫn lỗi: để lỗi hiện ra, tránh lặp vô hạn
  sessionStorage.setItem(key, String(Date.now()))
  event.preventDefault()
  window.location.reload()
})

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 30_000 } },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeModeProvider locale={viVN}>
      <AntApp>
        <QueryClientProvider client={queryClient}>
          <BrowserRouter>
            <AuthProvider>
              <CurrentBuildingProvider>
                <AppRoutes />
              </CurrentBuildingProvider>
            </AuthProvider>
          </BrowserRouter>
        </QueryClientProvider>
      </AntApp>
    </ThemeModeProvider>
  </StrictMode>,
)
