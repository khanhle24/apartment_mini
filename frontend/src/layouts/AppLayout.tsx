import { useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  Avatar,
  Badge,
  Button,
  Drawer,
  Dropdown,
  Flex,
  Grid,
  Layout,
  Menu,
  Select,
  Space,
  Typography,
  theme,
} from 'antd'
import {
  HomeFilled,
  LockOutlined,
  LogoutOutlined,
  MenuOutlined,
  SafetyCertificateOutlined,
  IdcardOutlined,
  UserOutlined,
} from '@ant-design/icons'
import { api } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import NotificationBell from '../components/NotificationBell'
import RealtimeListener from '../realtime/RealtimeListener'
import { useCurrentBuilding } from '../building/CurrentBuilding'
import { menuFor } from '../navigation'
import { ROLE_LABEL } from '../types'

const { Header, Sider, Content } = Layout

function Brand() {
  return (
    <div className="brand">
      <span className="brand-logo">
        <HomeFilled />
      </span>
      Chung Cư Mini
    </div>
  )
}

export default function AppLayout() {
  const { token } = theme.useToken()
  const { profile, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const screens = Grid.useBreakpoint()
  const isDesktop = Boolean(screens.lg)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const { buildingId, setBuildingId } = useCurrentBuilding()
  // Số tin nhắn chưa đọc (chỉ người đang ở và quản lý có chat). Realtime làm mới; thăm dò để dự phòng.
  const canChat = Boolean(profile && profile.user.role !== 'ADMIN' && !profile.readOnly)
  const { data: chatUnread = 0 } = useQuery({
    queryKey: ['chat-unread'],
    enabled: canChat,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    queryFn: async () => (await api.get<{ count: number }>('/chat/unread')).data.count,
  })

  if (!profile) return null
  const items = menuFor(profile)
  const selected = items
    .map((item) => item.path)
    .filter((path) => (path === '/' ? location.pathname === '/' : location.pathname.startsWith(path)))
    .slice(-1)

  const menu = (
    <Menu
      mode="inline"
      selectedKeys={selected}
      style={{ borderInlineEnd: 'none', padding: '8px' }}
      items={items.map((item) => ({
        key: item.path,
        icon: item.icon,
        label:
          item.path === '/chat' && chatUnread > 0 ? (
            <Flex justify="space-between" align="center">
              {item.label}
              <Badge count={chatUnread} overflowCount={99} />
            </Flex>
          ) : (
            item.label
          ),
      }))}
      onClick={({ key }) => {
        navigate(key)
        setDrawerOpen(false)
      }}
    />
  )

  const subtitle =
    profile.user.role === 'TENANT'
      ? profile.residency
        ? `Phòng ${profile.residency.roomCode ?? ''}`
        : 'Đã chuyển đi'
      : ROLE_LABEL[profile.user.role]

  return (
    <Layout style={{ minHeight: '100vh' }}>
      {isDesktop && (
        <Sider
          width={248}
          style={{
            borderInlineEnd: `1px solid ${token.colorBorderSecondary}`,
            position: 'sticky',
            top: 0,
            height: '100vh',
          }}
        >
          <div style={{ height: 64, display: 'flex', alignItems: 'center', padding: '0 20px' }}>
            <Brand />
          </div>
          {menu}
        </Sider>
      )}

      <Layout>
        <Header
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: `1px solid ${token.colorBorderSecondary}`,
            position: 'sticky',
            top: 0,
            zIndex: 10,
          }}
        >
          <Space>
            {!isDesktop && (
              <Badge dot={chatUnread > 0} offset={[-6, 6]}>
                <Button
                  type="text"
                  icon={<MenuOutlined />}
                  aria-label={chatUnread > 0 ? 'Mở menu, có tin nhắn chưa đọc' : 'Mở menu'}
                  onClick={() => setDrawerOpen(true)}
                />
              </Badge>
            )}
            {!isDesktop && <Brand />}
            {profile.user.role === 'MANAGER' && profile.buildings.length > 1 ? (
              <Select
                aria-label="Chọn tòa đang thao tác"
                value={buildingId ?? undefined}
                onChange={setBuildingId}
                options={profile.buildings.map((b) => ({ value: b.id, label: b.name }))}
                style={{ minWidth: isDesktop ? 220 : 130 }}
              />
            ) : (
              isDesktop &&
              profile.user.role !== 'ADMIN' && (
                <Typography.Text type="secondary">{profile.buildings.map((b) => b.name).join(', ')}</Typography.Text>
              )
            )}
          </Space>

          <Space size={4}>
            <NotificationBell />
            <Dropdown
              trigger={['click']}
              menu={{
                items: [
                  { key: 'profile', icon: <IdcardOutlined />, label: 'Hồ sơ của bạn' },
                  { key: 'password', icon: <LockOutlined />, label: 'Đổi mật khẩu' },
                  { key: 'privacy', icon: <SafetyCertificateOutlined />, label: 'Quyền riêng tư' },
                  { type: 'divider' },
                  { key: 'logout', icon: <LogoutOutlined />, label: 'Đăng xuất', danger: true },
                ],
                onClick: async ({ key }) => {
                  if (key === 'profile') navigate('/profile')
                  if (key === 'password') navigate('/change-password')
                  if (key === 'privacy') navigate('/privacy')
                  if (key === 'logout') {
                    await logout()
                    navigate('/login', { replace: true })
                  }
                },
              }}
            >
              <Button type="text" style={{ height: 48, paddingInline: 8 }}>
                <Space>
                  <Avatar
                    style={{ background: token.colorPrimary }}
                    src={profile.user.avatarUrl}
                    icon={<UserOutlined />}
                  />
                  {screens.sm && (
                    <span
                      style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', lineHeight: 1.25 }}
                    >
                      <Typography.Text strong>{profile.user.fullName}</Typography.Text>
                      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                        {subtitle}
                      </Typography.Text>
                    </span>
                  )}
                </Space>
              </Button>
            </Dropdown>
          </Space>
        </Header>

        <Content>
          <Outlet />
        </Content>
        <RealtimeListener />
      </Layout>

      <Drawer
        placement="left"
        width={280}
        open={!isDesktop && drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={<Brand />}
        styles={{ body: { padding: 0 } }}
      >
        {menu}
      </Drawer>
    </Layout>
  )
}
