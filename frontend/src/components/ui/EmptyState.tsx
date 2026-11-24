import type { ReactNode } from 'react'
import { InboxOutlined } from '@ant-design/icons'

/**
 * Màn trống: icon + tiêu đề nêu nội dung sẽ có + 1 câu giải thích + nút (nếu người dùng làm được gì đó).
 * Lời mời, không phải lời xin lỗi (design-system mục 6).
 */
export default function EmptyState({
  icon = <InboxOutlined />,
  title,
  description,
  action,
  compact,
}: {
  icon?: ReactNode
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  compact?: boolean
}) {
  return (
    <div className={compact ? 'ui-empty ui-empty--compact' : 'ui-empty'}>
      <div className="ui-empty__icon" aria-hidden="true">
        {icon}
      </div>
      <p className="ui-empty__title">{title}</p>
      {description && <p className="ui-empty__desc">{description}</p>}
      {action && <div className="ui-empty__action">{action}</div>}
    </div>
  )
}
