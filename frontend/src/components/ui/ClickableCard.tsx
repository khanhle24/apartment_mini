import type { KeyboardEvent, ReactNode } from 'react'

/**
 * Thẻ bấm được cả vùng (dẫn sang trang chi tiết).
 * Dùng div role="link" thay cho <button> vì thẻ chứa nội dung dạng khối (đoạn văn, hàng flex),
 * và để trình đọc màn hình đọc đủ nội dung thẻ thay vì một nhãn rút gọn.
 * Bàn phím: Tab để tới, Enter để mở.
 */
export default function ClickableCard({
  onOpen,
  className,
  children,
}: {
  onOpen: () => void
  className?: string
  children: ReactNode
}) {
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      onOpen()
    }
  }
  return (
    <div
      role="link"
      tabIndex={0}
      className={['ui-row-card', 'ui-row-card--clickable', className].filter(Boolean).join(' ')}
      onClick={onOpen}
      onKeyDown={onKeyDown}
    >
      {children}
    </div>
  )
}
