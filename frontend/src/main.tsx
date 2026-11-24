import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { App as AntApp, ConfigProvider } from 'antd'
import viVN from 'antd/locale/vi_VN'
import dayjs from 'dayjs'
import 'dayjs/locale/vi'
import { AuthProvider } from './auth/AuthContext'
import { CurrentBuildingProvider } from './building/CurrentBuilding'
import AppRoutes from './routes/AppRoutes'
import { applyCssVariables, lightTheme } from './theme'
import './styles.css'

dayjs.locale('vi')
// Chế độ tối: token đã có sẵn (darkTheme), nút đổi sẽ làm ở bước sau — xem docs/design-system.md
applyCssVariables('light')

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
    <ConfigProvider theme={lightTheme} locale={viVN}>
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
    </ConfigProvider>
  </StrictMode>,
)
