import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Badge, Drawer, Menu } from 'antd'
import { AppstoreFilled, AppstoreOutlined } from '@ant-design/icons'
import type { ItemType } from 'antd/es/menu/interface'
import { activePath, type BottomNavItem } from '../navigation'

/** Phần tử đang focus là ô nhập chữ (bàn phím ảo sẽ bật lên) */
function editableFocused() {
  const el = document.activeElement as HTMLElement | null
  if (!el) return false
  if (el.isContentEditable) return true
  if (el.tagName === 'TEXTAREA') return true
  if (el.tagName !== 'INPUT') return false
  const type = (el as HTMLInputElement).type
  return !['button', 'checkbox', 'radio', 'submit', 'reset', 'file', 'range', 'color'].includes(type)
}

/**
 * Bàn phím ảo đang mở thì ẩn thanh dưới để không che ô nhập.
 * Cần CẢ HAI điều kiện: đang gõ vào ô nhập và vùng nhìn thấy thấp hẳn đi.
 * (Chỉ xét chiều cao thì phóng to bằng hai ngón tay cũng làm thanh dưới biến mất.)
 */
function useKeyboardOpen() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const update = () => setOpen(editableFocused() && vv.height < window.innerHeight * 0.75)
    vv.addEventListener('resize', update)
    document.addEventListener('focusin', update)
    document.addEventListener('focusout', update)
    return () => {
      vv.removeEventListener('resize', update)
      document.removeEventListener('focusin', update)
      document.removeEventListener('focusout', update)
    }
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
