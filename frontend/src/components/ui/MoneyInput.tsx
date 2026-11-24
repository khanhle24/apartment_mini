import { InputNumber, type InputNumberProps } from 'antd'

/** "3.500.000" ⇄ 3500000. Dán "3.500.000đ" vẫn hiểu đúng. */
const formatter = (v?: string | number) => `${v ?? ''}`.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
const parser = (v?: string) => Number((v ?? '').replace(/\D/g, '')) as unknown as number
/** Như parser nhưng giữ dấu âm (khoản điều chỉnh giảm) */
const signedParser = (v?: string) => {
  const raw = (v ?? '').trim()
  const n = Number(raw.replace(/\D/g, ''))
  return (/^[-−]/.test(raw) ? -n : n) as unknown as number
}

/**
 * Ô nhập tiền VND: dấu chấm ngăn nghìn, hậu tố "đ", căn phải, bàn phím số trên điện thoại.
 * Dùng thay cho InputNumber + moneyInputProps, cách đọc số giữ y như cũ. Giá trị là số nguyên (đồng).
 */
export default function MoneyInput({
  allowNegative,
  style,
  ...props
}: Omit<InputNumberProps<number>, 'formatter' | 'parser'> & { allowNegative?: boolean }) {
  return (
    <InputNumber<number>
      inputMode={allowNegative ? 'text' : 'numeric'}
      suffix="đ"
      formatter={formatter}
      parser={allowNegative ? signedParser : parser}
      {...props}
      style={{ width: '100%', textAlign: 'right', fontVariantNumeric: 'tabular-nums', ...style }}
    />
  )
}
