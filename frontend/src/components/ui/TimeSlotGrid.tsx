import { useRef, type KeyboardEvent } from 'react'

/**
 * Lưới nút giờ (thay Select bị cắt chữ trên điện thoại). Mỗi nút cao ≥ 44px.
 * Bàn phím: mũi tên trái/phải/lên/xuống để di chuyển, Enter/Space để chọn (role="radiogroup").
 */
export default function TimeSlotGrid({
  slots,
  value,
  onChange,
  disabled,
  pendingValue,
  label,
}: {
  slots: string[]
  value?: string | null
  onChange: (slot: string) => void
  disabled?: boolean
  /** Giờ đang được lưu (hiện trạng thái chờ trên nút đó) */
  pendingValue?: string | null
  /** Nhãn cho trình đọc màn hình, vd "Giờ lấy xe 29B1-123.45" */
  label: string
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const cols = () => (window.matchMedia('(min-width: 576px)').matches ? 6 : 4)
  const activeIndex = Math.max(0, value ? slots.indexOf(value) : 0)

  const onKeyDown = (e: KeyboardEvent, i: number) => {
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols(), ArrowUp: -cols() }[e.key]
    if (step === undefined) return
    e.preventDefault()
    const next = Math.min(slots.length - 1, Math.max(0, i + step))
    refs.current[next]?.focus()
  }

  return (
    <div className="ui-slots" role="radiogroup" aria-label={label} aria-disabled={disabled || undefined}>
      {slots.map((slot, i) => {
        const checked = slot === value
        const pending = slot === pendingValue
        return (
          <button
            key={slot}
            ref={(el) => {
              refs.current[i] = el
            }}
            type="button"
            role="radio"
            className="ui-slot"
            aria-checked={checked}
            aria-busy={pending || undefined}
            tabIndex={i === activeIndex ? 0 : -1}
            disabled={disabled}
            onClick={() => !checked && onChange(slot)}
            onKeyDown={(e) => onKeyDown(e, i)}
          >
            {pending ? '…' : slot}
          </button>
        )
      })}
    </div>
  )
}
