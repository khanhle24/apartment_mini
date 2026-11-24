import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Badge, Drawer, Menu } from 'antd'
import { AppstoreFilled, AppstoreOutlined } from '@ant-design/icons'
import type { ItemType } from 'antd/es/menu/interface'
import { activePath, type BottomNavItem } from '../navigation'

/** Bàn phím ảo đang mở (chiều cao vùng nhìn thấy giảm mạnh) thì ẩn thanh dưới để không che ô nhập */
function useKeyboardOpen() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const onResize = () => setOpen(vv.height < window.innerHeight * 0.75)
    vv.addEventListener('resize', onResize)
    return () => vv.removeEventListener('resize', onResize)
  }, [])
  return open
}

/**
 * Thanh điều hướng dưới cho người thuê trên điện thoại (ui-spec 1.2): 4 mục chính + "Thêm".
 * "Thêm" mở bottom sheet chứa các mục còn lại và tài khoản.
 */
export default function BottomNav({
  items,
  moreItems,
  onMoreClick,
  chatUnread,
}: {
  items: BottomNavItem[]
  /** Mục trong sheet "Thêm" (menu Ant Design) */
  moreItems: ItemType[]
  onMoreClick: (key: string) => void
  chatUnread: number
}) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [moreOpen, setMoreOpen] = useState(false)
  const keyboardOpen = useKeyboardOpen()
  const current = activePath(
    items.map((i) => i.path),
    pathname,
  )
  // Trang không thuộc 4 mục chính → coi như đang ở "Thêm"
  const inMore = !current

  // Đổi trang thì đóng sheet
  useEffect(() => setMoreOpen(false), [pathname])

  if (keyboardOpen) return null

  return (
    <>
      <nav className="bottom-nav no-print" aria-label="Điều hướng chính">
        {items.map((item) => {
          const active = item.path === current
          const icon = active ? item.activeIcon : item.icon
          return (
            <button
              key={item.path}
              type="button"
              className="bottom-nav__item"
              aria-current={active ? 'page' : undefined}
              onClick={() => navigate(item.path)}
            >
              <span className="bottom-nav__icon" aria-hidden="true">
                {item.path === '/chat' && chatUnread > 0 ? (
                  <Badge count={chatUnread} overflowCount={99} size="small" offset={[6, -2]}>
                    {icon}
                  </Badge>
                ) : (
                  icon
                )}
              </span>
              <span className="bottom-nav__label">{item.label}</span>
              {item.path === '/chat' && chatUnread > 0 && (
                <span className="sr-only">, {chatUnread} tin nhắn chưa đọc</span>
              )}
            </button>
          )
        })}
        <button
          type="button"
          className="bottom-nav__item"
          aria-current={inMore ? 'page' : undefined}
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen(true)}
        >
          <span className="bottom-nav__icon" aria-hidden="true">
            {inMore ? <AppstoreFilled /> : <AppstoreOutlined />}
          </span>
          <span className="bottom-nav__label">Thêm</span>
        </button>
      </nav>

      <Drawer
        open={moreOpen}
        placement="bottom"
        height="auto"
        title="Thêm"
        onClose={() => setMoreOpen(false)}
        rootClassName="ui-sheet"
        styles={{ body: { padding: '0 8px' } }}
      >
        <Menu
          mode="inline"
          selectable={false}
          style={{ borderInlineEnd: 'none' }}
          items={moreItems}
          onClick={({ key }) => {
            setMoreOpen(false)
            onMoreClick(key)
          }}
        />
      </Drawer>
    </>
  )
}
