import { InputNumber, Typography, type InputNumberProps } from 'antd'

const fmt = (n: number) => new Intl.NumberFormat('vi-VN').format(n)

/**
 * Ô nhập chỉ số điện/nước: hậu tố đơn vị, bàn phím số, dòng dưới hiện "Số cũ · Dùng".
 * Chỉ hiển thị; quy tắc kiểm tra (số mới ≥ số cũ…) vẫn do form gọi nó quyết định.
 */
export default function MeterInput({
  previous,
  unit,
  value,
  style,
  ...props
}: Omit<InputNumberProps<number>, 'suffix'> & { previous?: number | null; unit: string }) {
  const used = typeof value === 'number' && previous != null && value >= previous ? value - previous : null
  return (
    <div>
      <InputNumber<number>
        inputMode="numeric"
        suffix={unit}
        value={value}
        {...props}
        style={{ width: '100%', fontVariantNumeric: 'tabular-nums', ...style }}
      />
      {(previous != null || used != null) && (
        <Typography.Text type="secondary" style={{ display: 'block', marginTop: 4, fontSize: 13 }}>
          {previous != null && `Số cũ: ${fmt(previous)}`}
          {used != null && ` · Dùng: ${fmt(used)} ${unit}`}
        </Typography.Text>
      )}
    </div>
  )
}
