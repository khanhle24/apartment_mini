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
