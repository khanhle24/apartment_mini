import { useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Avatar, Button, Drawer, Dropdown, Grid, Layout, Menu, Space, Typography } from 'antd'
import {
  HomeFilled,
  LockOutlined,
  LogoutOutlined,
  MenuOutlined,
  SafetyCertificateOutlined,
  UserOutlined,
} from '@ant-design/icons'
import { useAuth } from '../auth/AuthContext'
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
  const { profile, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const screens = Grid.useBreakpoint()
  const isDesktop = Boolean(screens.lg)
  const [drawerOpen, setDrawerOpen] = useState(false)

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
      items={items.map((item) => ({ key: item.path, icon: item.icon, label: item.label }))}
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
          style={{ borderInlineEnd: '1px solid #e2e8f0', position: 'sticky', top: 0, height: '100vh' }}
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
            borderBottom: '1px solid #e2e8f0',
            position: 'sticky',
            top: 0,
            zIndex: 10,
          }}
        >
          <Space>
            {!isDesktop && (
              <Button type="text" icon={<MenuOutlined />} aria-label="Mở menu" onClick={() => setDrawerOpen(true)} />
            )}
            {!isDesktop && <Brand />}
            {isDesktop && (
              <Typography.Text type="secondary">{profile.buildings.map((b) => b.name).join(', ')}</Typography.Text>
            )}
          </Space>

          <Dropdown
            trigger={['click']}
            menu={{
              items: [
                { key: 'password', icon: <LockOutlined />, label: 'Đổi mật khẩu' },
                { key: 'privacy', icon: <SafetyCertificateOutlined />, label: 'Quyền riêng tư' },
                { type: 'divider' },
                { key: 'logout', icon: <LogoutOutlined />, label: 'Đăng xuất', danger: true },
              ],
              onClick: async ({ key }) => {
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
                <Avatar style={{ background: '#0ea5e9' }} src={profile.user.avatarUrl} icon={<UserOutlined />} />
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
        </Header>

        <Content>
          <Outlet />
        </Content>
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
