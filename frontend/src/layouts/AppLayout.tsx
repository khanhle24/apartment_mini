import { Suspense, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Avatar, Badge, Button, Drawer, Dropdown, Flex, Grid, Layout, Menu, Select, Spin } from 'antd'
import type { ItemType } from 'antd/es/menu/interface'
import {
  BgColorsOutlined,
  CheckOutlined,
  HomeFilled,
  IdcardOutlined,
  LockOutlined,
  LogoutOutlined,
  MenuOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons'
import { api } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import NotificationBell from '../components/NotificationBell'
import DemoBar from '../components/DemoBar'
import { OfflineBar } from '../components/ui'
import RealtimeListener from '../realtime/RealtimeListener'
import { useCurrentBuilding } from '../building/CurrentBuilding'
import { activePath, bottomNavFor, menuFor } from '../navigation'
import { ROLE_LABEL } from '../types'
import { useThemeMode, type ThemePreference } from '../themeMode'
import BottomNav from './BottomNav'
import './layout.css'

const { Header, Sider, Content } = Layout

/** Logo + tên app. `iconOnly`: chỉ giữ biểu tượng khi header điện thoại chật (có ô chọn tòa) */
function Brand({ iconOnly }: { iconOnly?: boolean }) {
  return (
    <div className="brand">
      <span className="brand-logo" aria-hidden="true">
        <HomeFilled />
      </span>
      {iconOnly ? <span className="sr-only">Chung Cư Mini</span> : 'Chung Cư Mini'}
    </div>
  )
}

/** Chữ cái đầu của tên gọi (từ cuối cùng của họ tên), vd "Nguyễn Thu Hà" → "H" */
function initialOf(fullName: string) {
  const last = fullName.trim().split(/\s+/).pop() ?? ''
  return last.charAt(0).toUpperCase()
}

const THEME_OPTIONS: { key: ThemePreference; label: string }[] = [
  { key: 'light', label: 'Sáng' },
  { key: 'dark', label: 'Tối' },
  { key: 'system', label: 'Theo máy' },
]

/** Mục tài khoản dùng chung cho menu avatar và sheet "Thêm" (kèm chọn giao diện sáng/tối) */
function accountItemsFor(preference: ThemePreference): ItemType[] {
  const current = THEME_OPTIONS.find((o) => o.key === preference)?.label
  return [
    { key: 'profile', icon: <IdcardOutlined />, label: 'Hồ sơ của bạn' },
    { key: 'password', icon: <LockOutlined />, label: 'Đổi mật khẩu' },
    { key: 'privacy', icon: <SafetyCertificateOutlined />, label: 'Quyền riêng tư' },
    {
      key: 'theme',
      icon: <BgColorsOutlined />,
      label: `Giao diện: ${current}`,
      children: THEME_OPTIONS.map((o) => ({
        key: `theme:${o.key}`,
        label: o.label,
        icon: o.key === preference ? <CheckOutlined /> : <span aria-hidden="true" style={{ width: 14 }} />,
      })),
    },
    { type: 'divider' },
    { key: 'logout', icon: <LogoutOutlined />, label: 'Đăng xuất', danger: true },
  ]
}

export default function AppLayout() {
  const { profile, logout } = useAuth()
  const { preference, setPreference } = useThemeMode()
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
  const selected = activePath(
    items.map((item) => item.path),
    location.pathname,
  )

  const accountItems = accountItemsFor(preference)
  const onAccountClick = async (key: string) => {
    if (key.startsWith('theme:')) setPreference(key.slice(6) as ThemePreference)
    if (key === 'profile') navigate('/profile')
    if (key === 'password') navigate('/change-password')
    if (key === 'privacy') navigate('/privacy')
    if (key === 'logout') {
      await logout()
      navigate('/login', { replace: true })
    }
  }

  // Thanh dưới: chỉ người thuê đang ở, màn nhỏ hơn máy tính; ẩn khi đang mở một cuộc chat (ô soạn tin chiếm đáy)
  const bottomItems = isDesktop ? null : bottomNavFor(profile)
  const inChatThread = /^\/chat\/[^/]+/.test(location.pathname)
  const showBottomNav = Boolean(bottomItems) && !inChatThread
  const useDrawer = !isDesktop && !bottomItems

  const menu = (
    <nav aria-label="Menu chính">
      <Menu
        mode="inline"
        selectedKeys={selected ? [selected] : []}
        style={{ borderInlineEnd: 'none', padding: 8 }}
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
    </nav>
  )

  // Sheet "Thêm": các mục không nằm trên thanh dưới + tài khoản
  const bottomPaths = new Set(bottomItems?.map((i) => i.path) ?? [])
  const moreItems: ItemType[] = [
    ...items
      .filter((item) => !bottomPaths.has(item.path))
      .map((item) => ({ key: `nav:${item.path}`, icon: item.icon, label: item.label })),
    { type: 'divider' },
    ...accountItems,
  ]

  // Quản lý phụ trách nhiều tòa: ô chọn tòa trên header
  const hasBuildingPicker = profile.user.role === 'MANAGER' && profile.buildings.length > 1

  const subtitle =
    profile.user.role === 'TENANT'
      ? profile.residency
        ? `Phòng ${profile.residency.roomCode ?? ''}`
        : 'Đã chuyển đi'
      : ROLE_LABEL[profile.user.role]

  return (
    <Layout style={{ minHeight: '100dvh' }}>
      <a href="#main" className="skip-link">
        Bỏ qua tới nội dung chính
      </a>

      {isDesktop && (
        <Sider width={248} className="app-sider no-print">
          <div className="app-sider__brand">
            <Brand />
          </div>
          {menu}
        </Sider>
      )}

      <Layout>
        <Header className="app-header" style={{ height: isDesktop ? 64 : 56, lineHeight: 'normal' }}>
          <div className="app-header__left">
            {useDrawer && (
              <Badge dot={chatUnread > 0} offset={[-8, 8]}>
                <Button
                  type="text"
                  size="large"
                  icon={<MenuOutlined />}
                  aria-label={chatUnread > 0 ? 'Mở menu, có tin nhắn chưa đọc' : 'Mở menu'}
                  aria-expanded={drawerOpen}
                  onClick={() => setDrawerOpen(true)}
                  style={{ width: 44, height: 44 }}
                />
              </Badge>
            )}
            {!isDesktop && <Brand iconOnly={hasBuildingPicker} />}
            {hasBuildingPicker ? (
              <Select
                aria-label="Chọn tòa đang thao tác"
                value={buildingId ?? undefined}
                onChange={setBuildingId}
                options={profile.buildings.map((b) => ({ value: b.id, label: b.name }))}
                popupMatchSelectWidth={false}
                // Điện thoại: ô chọn co lại theo chỗ trống, tên tòa dài thì cắt "…" thay vì đẩy header tràn ngang
                style={isDesktop ? { minWidth: 220 } : { flex: '1 1 auto', minWidth: 0, maxWidth: 200 }}
              />
            ) : (
              isDesktop &&
              profile.user.role !== 'ADMIN' && (
                <span className="app-header__building">{profile.buildings.map((b) => b.name).join(', ')}</span>
              )
            )}
          </div>

          <div className="app-header__right">
            <NotificationBell />
            <Dropdown trigger={['click']} menu={{ items: accountItems, onClick: ({ key }) => onAccountClick(key) }}>
              <Button
                type="text"
                aria-label={`Tài khoản: ${profile.user.fullName}`}
                style={{ height: 48, paddingInline: 8, display: 'flex', alignItems: 'center', gap: 8 }}
              >
                <Avatar
                  size={36}
                  src={profile.user.avatarUrl}
                  style={{ background: 'var(--color-primary-soft)', color: 'var(--color-primary-soft-text)' }}
                >
                  {initialOf(profile.user.fullName)}
                </Avatar>
                {screens.sm && (
                  <span className="app-account">
                    <span className="app-account__name">{profile.user.fullName}</span>
                    <span className="app-account__sub">{subtitle}</span>
                  </span>
                )}
              </Button>
            </Dropdown>
          </div>
        </Header>
        <DemoBar />
        <OfflineBar />

        <Content
          id="main"
          tabIndex={-1}
          role="main"
          className={showBottomNav ? 'app-main app-main--bottom-nav' : 'app-main'}
        >
          {/* Trang con tải riêng khi mở: giữ khung (menu, thanh trên) trong lúc chờ */}
          <Suspense
            fallback={
              <div className="app-page-loading">
                <Spin />
              </div>
            }
          >
            <Outlet />
          </Suspense>
        </Content>
        <RealtimeListener />
      </Layout>

      {showBottomNav && bottomItems && (
        <BottomNav
          items={bottomItems}
          moreItems={moreItems}
          chatUnread={chatUnread}
          onMoreClick={(key) => (key.startsWith('nav:') ? navigate(key.slice(4)) : onAccountClick(key))}
        />
      )}

      <Drawer
        placement="left"
        width={280}
        open={useDrawer && drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={<Brand />}
        styles={{ body: { padding: 0 } }}
      >
        {menu}
      </Drawer>
    </Layout>
  )
}
