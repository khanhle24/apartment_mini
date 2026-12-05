import { lazy, Suspense, type ComponentType } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Button, Result, Spin } from 'antd'
import { useAuth } from '../auth/AuthContext'
import AppLayout from '../layouts/AppLayout'
import { menuFor } from '../navigation'
import LoginPage from '../pages/LoginPage'

// Mỗi trang là một tệp JS riêng, chỉ tải khi mở trang đó (trang đăng nhập tải ngay vì là trang đầu tiên)
const ChangePasswordPage = lazy(() => import('../pages/ChangePasswordPage'))
const ComingSoonPage = lazy(() => import('../pages/ComingSoonPage'))
const HomePage = lazy(() => import('../pages/HomePage'))
const ForgotPasswordPage = lazy(() => import('../pages/ForgotPasswordPage'))
const ResetPasswordPage = lazy(() => import('../pages/ResetPasswordPage'))
const PrivacyPage = lazy(() => import('../pages/PrivacyPage'))
const ProfilePage = lazy(() => import('../pages/ProfilePage'))
const BuildingsPage = lazy(() => import('../pages/admin/BuildingsPage'))
const ManagersPage = lazy(() => import('../pages/admin/ManagersPage'))
const SettingsPage = lazy(() => import('../pages/manager/SettingsPage'))
const RoomsPage = lazy(() => import('../pages/manager/RoomsPage'))
const TenantsPage = lazy(() => import('../pages/manager/TenantsPage'))
const ContractCreatePage = lazy(() => import('../pages/manager/ContractCreatePage'))
const ContractDetailPage = lazy(() => import('../pages/manager/ContractDetailPage'))
const MyRoomPage = lazy(() => import('../pages/tenant/MyRoomPage'))
const VehiclesPage = lazy(() => import('../pages/manager/VehiclesPage'))
const BillingPage = lazy(() => import('../pages/manager/BillingPage'))
const PricesPage = lazy(() => import('../pages/manager/PricesPage'))
const MyInvoicesPage = lazy(() => import('../pages/tenant/MyInvoicesPage'))
const InvoiceDetailPage = lazy(() => import('../pages/InvoiceDetailPage'))
const ImportPage = lazy(() => import('../pages/manager/ImportPage'))
const NotificationsPage = lazy(() => import('../pages/NotificationsPage'))
const AnnouncementsPage = lazy(() => import('../pages/AnnouncementsPage'))
const PickupsPage = lazy(() => import('../pages/PickupsPage'))
const TicketsPage = lazy(() => import('../pages/tickets/TicketsPage'))
const TicketCreatePage = lazy(() => import('../pages/tickets/TicketCreatePage'))
const TicketDetailPage = lazy(() => import('../pages/tickets/TicketDetailPage'))
const ChatPage = lazy(() => import('../pages/chat/ChatPage'))
const MarketPage = lazy(() => import('../pages/market/MarketPage'))
const ListingCreatePage = lazy(() => import('../pages/market/ListingCreatePage'))
const ListingDetailPage = lazy(() => import('../pages/market/ListingDetailPage'))

/** Trang đã làm, theo đường dẫn menu. Đường dẫn chưa có ở đây hiển thị "Đang xây dựng". */
const PAGES: Record<string, ComponentType> = {
  '/buildings': BuildingsPage,
  '/managers': ManagersPage,
  '/settings': SettingsPage,
  '/rooms': RoomsPage,
  '/tenants': TenantsPage,
  '/my-room': MyRoomPage,
  '/vehicles': VehiclesPage,
  '/billing': BillingPage,
  '/prices': PricesPage,
  '/invoices': MyInvoicesPage,
  '/announcements': AnnouncementsPage,
  '/pickups': PickupsPage,
  '/tickets': TicketsPage,
  '/chat': ChatPage,
  '/market': MarketPage,
}

function FullScreenSpin() {
  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
      <Spin size="large" />
    </div>
  )
}

/**
 * Chặn trang khi chưa đăng nhập. Người mới phải đi qua 2 bước theo thứ tự:
 * 1) đồng ý Thông báo quyền riêng tư  2) đổi mật khẩu tạm.
 */
function RequireAuth({ children }: { children: JSX.Element }) {
  const { profile, loading } = useAuth()
  const location = useLocation()
  if (loading) return <FullScreenSpin />
  if (!profile) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  if (!profile.user.privacyAcceptedAt && location.pathname !== '/privacy') {
    return <Navigate to="/privacy" replace />
  }
  if (profile.user.privacyAcceptedAt && profile.user.mustChangePassword && location.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />
  }
  return children
}

export default function AppRoutes() {
  const { profile, loading } = useAuth()
  if (loading) return <FullScreenSpin />

  // Mỗi role chỉ có route của menu mình; trang chưa làm hiển thị "Sắp có".
  const pages = profile ? menuFor(profile).filter((item) => item.path !== '/') : []

  return (
    <Suspense fallback={<FullScreenSpin />}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route
          path="/privacy"
          element={
            <RequireAuth>
              <PrivacyPage />
            </RequireAuth>
          }
        />
        <Route
          path="/change-password"
          element={
            <RequireAuth>
              <ChangePasswordPage />
            </RequireAuth>
          }
        />
        <Route
          element={
            <RequireAuth>
              <AppLayout />
            </RequireAuth>
          }
        >
          <Route index element={<HomePage />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="notifications" element={<NotificationsPage />} />
          {profile && !profile.readOnly && profile.user.role !== 'ADMIN' && (
            <>
              <Route path="tickets/new" element={<TicketCreatePage />} />
              <Route path="tickets/:id" element={<TicketDetailPage />} />
              <Route path="chat/:id" element={<ChatPage />} />
            </>
          )}
          {profile && !profile.readOnly && (
            <>
              {profile.user.role === 'TENANT' && <Route path="market/new" element={<ListingCreatePage />} />}
              <Route path="market/:id" element={<ListingDetailPage />} />
            </>
          )}
          <Route path="invoices/:id" element={<InvoiceDetailPage />} />
          {profile && profile.user.role !== 'TENANT' && (
            <>
              <Route path="tenants/new" element={<ContractCreatePage />} />
              <Route path="tenants/import" element={<ImportPage />} />
              <Route path="tenants/:id" element={<ContractDetailPage />} />
            </>
          )}
          {pages.map((item) => {
            const Page = PAGES[item.path]
            return (
              <Route
                key={item.path}
                path={item.path.slice(1)}
                element={Page ? <Page /> : <ComingSoonPage item={item} />}
              />
            )
          })}
          <Route
            path="*"
            element={
              <Result status="404" title="Không tìm thấy trang" extra={<Button href="/">Về trang chủ</Button>} />
            }
          />
        </Route>
      </Routes>
    </Suspense>
  )
}
