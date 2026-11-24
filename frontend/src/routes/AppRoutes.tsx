import type { ComponentType } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Button, Result, Spin } from 'antd'
import { useAuth } from '../auth/AuthContext'
import AppLayout from '../layouts/AppLayout'
import { menuFor } from '../navigation'
import ChangePasswordPage from '../pages/ChangePasswordPage'
import ComingSoonPage from '../pages/ComingSoonPage'
import HomePage from '../pages/HomePage'
import LoginPage from '../pages/LoginPage'
import ForgotPasswordPage from '../pages/ForgotPasswordPage'
import ResetPasswordPage from '../pages/ResetPasswordPage'
import PrivacyPage from '../pages/PrivacyPage'
import ProfilePage from '../pages/ProfilePage'
import BuildingsPage from '../pages/admin/BuildingsPage'
import ManagersPage from '../pages/admin/ManagersPage'
import SettingsPage from '../pages/manager/SettingsPage'
import RoomsPage from '../pages/manager/RoomsPage'
import TenantsPage from '../pages/manager/TenantsPage'
import ContractCreatePage from '../pages/manager/ContractCreatePage'
import ContractDetailPage from '../pages/manager/ContractDetailPage'
import MyRoomPage from '../pages/tenant/MyRoomPage'
import VehiclesPage from '../pages/manager/VehiclesPage'
import BillingPage from '../pages/manager/BillingPage'
import PricesPage from '../pages/manager/PricesPage'
import MyInvoicesPage from '../pages/tenant/MyInvoicesPage'
import InvoiceDetailPage from '../pages/InvoiceDetailPage'
import ImportPage from '../pages/manager/ImportPage'
import NotificationsPage from '../pages/NotificationsPage'
import AnnouncementsPage from '../pages/AnnouncementsPage'
import PickupsPage from '../pages/PickupsPage'
import TicketsPage from '../pages/tickets/TicketsPage'
import TicketCreatePage from '../pages/tickets/TicketCreatePage'
import TicketDetailPage from '../pages/tickets/TicketDetailPage'
import ChatPage from '../pages/chat/ChatPage'
import MarketPage from '../pages/market/MarketPage'
import ListingCreatePage from '../pages/market/ListingCreatePage'
import ListingDetailPage from '../pages/market/ListingDetailPage'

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
          element={<Result status="404" title="Không tìm thấy trang" extra={<Button href="/">Về trang chủ</Button>} />}
        />
      </Route>
    </Routes>
  )
}
