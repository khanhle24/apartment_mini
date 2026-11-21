import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Button, Result, Spin } from 'antd'
import { useAuth } from '../auth/AuthContext'
import AppLayout from '../layouts/AppLayout'
import { menuFor } from '../navigation'
import ChangePasswordPage from '../pages/ChangePasswordPage'
import ComingSoonPage from '../pages/ComingSoonPage'
import HomePage from '../pages/HomePage'
import LoginPage from '../pages/LoginPage'

function FullScreenSpin() {
  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
      <Spin size="large" />
    </div>
  )
}

/** Chặn trang khi chưa đăng nhập, hoặc khi còn dùng mật khẩu tạm. */
function RequireAuth({ children }: { children: JSX.Element }) {
  const { profile, loading } = useAuth()
  const location = useLocation()
  if (loading) return <FullScreenSpin />
  if (!profile) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  if (profile.user.mustChangePassword && location.pathname !== '/change-password') {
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
        {pages.map((item) => (
          <Route key={item.path} path={item.path.slice(1)} element={<ComingSoonPage item={item} />} />
        ))}
        <Route
          path="*"
          element={
            <Result status="404" title="Không tìm thấy trang" extra={<Button href="/">Về trang chủ</Button>} />
          }
        />
      </Route>
    </Routes>
  )
}
