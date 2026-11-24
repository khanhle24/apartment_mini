import type { KeyboardEvent, ReactNode } from 'react'
import { Tooltip } from 'antd'

/** Thẻ số liệu: nhãn 1 dòng ở trên, số lớn ở dưới. Các thẻ trong một hàng luôn cao bằng nhau. */
export default function StatCard({
  label,
  value,
  tone,
  hint,
  icon,
  tooltip,
  onClick,
}: {
  label: string
  value: ReactNode
  tone?: 'success' | 'danger' | 'warning' | 'primary'
  hint?: ReactNode
  icon?: ReactNode
  /** Giải thích thêm khi nhãn bị rút gọn */
  tooltip?: string
  onClick?: () => void
}) {
  const clickable = Boolean(onClick)
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onClick?.()
    }
  }
  const labelNode = <div className="ui-stat__label">{label}</div>
  return (
    <div
      className={clickable ? 'ui-stat ui-stat--clickable' : 'ui-stat'}
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      onClick={onClick}
      onKeyDown={clickable ? onKey : undefined}
    >
      {icon && (
        <div className="ui-stat__icon" aria-hidden="true">
          {icon}
        </div>
      )}
      <div style={{ minWidth: 0 }}>
        {tooltip ? <Tooltip title={tooltip}>{labelNode}</Tooltip> : labelNode}
        <div className="ui-stat__value" data-tone={tone}>
          {value}
        </div>
        {hint && <div className="ui-stat__hint">{hint}</div>}
      </div>
    </div>
  )
}
