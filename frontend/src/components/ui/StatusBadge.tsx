import type { ReactNode } from 'react'
import { statusStyles, type StatusStyle, type Tone, type BadgeVariant } from '../../theme'
import {
  BANK_TXN_STATUS,
  DEPOSIT_STATUS,
  INVOICE_STATUS,
  LISTING_STATUS,
  PAYMENT_STATUS,
  RESERVATION_STATUS,
  RESIDENCY_LABEL,
  ROOM_STATUS,
  TICKET_STATUS,
  VEHICLE_STATUS,
} from '../../types'

/** Nhãn chữ của từng loại trạng thái (một nguồn: types.ts) */
const LABELS = {
  invoice: INVOICE_STATUS,
  payment: PAYMENT_STATUS,
  room: ROOM_STATUS,
  deposit: DEPOSIT_STATUS,
  vehicle: VEHICLE_STATUS,
  ticket: TICKET_STATUS,
  listing: LISTING_STATUS,
  reservation: RESERVATION_STATUS,
  bankTxn: BANK_TXN_STATUS,
  residency: Object.fromEntries(Object.entries(RESIDENCY_LABEL).map(([k, label]) => [k, { label }])),
} as const

export type StatusKind = keyof typeof LABELS

type StatusOf<K extends StatusKind> = keyof (typeof statusStyles)[K] & string

/** Badge tự do (tông + kiểu + icon). Dùng StatusBadge cho trạng thái có sẵn. */
export function ToneBadge({
  tone,
  variant = 'soft',
  icon,
  size = 'sm',
  strike,
  children,
  title,
}: {
  tone: Tone
  variant?: BadgeVariant
  icon?: ReactNode
  size?: 'sm' | 'md'
  strike?: boolean
  children: ReactNode
  title?: string
}) {
  const className = ['ui-badge', size === 'md' && 'ui-badge--md', strike && 'ui-badge--strike']
    .filter(Boolean)
    .join(' ')
  return (
    <span className={className} data-tone={tone} data-variant={variant} title={title}>
      {icon && <span aria-hidden="true">{icon}</span>}
      <span className="ui-badge__text">{children}</span>
    </span>
  )
}

function badgeFromStyle(style: StatusStyle, label: string, size: 'sm' | 'md', strike?: boolean) {
  const Icon = style.icon
  return (
    <ToneBadge tone={style.tone} variant={style.variant} icon={<Icon />} size={size} strike={strike}>
      {label}
    </ToneBadge>
  )
}

/**
 * Badge trạng thái: màu + kiểu nền + icon + chữ (phân biệt được cả với người mù màu).
 * Ví dụ: <StatusBadge kind="invoice" status={invoice.status} />
 */
export default function StatusBadge<K extends StatusKind>({
  kind,
  status,
  size = 'sm',
}: {
  kind: K
  status: StatusOf<K>
  size?: 'sm' | 'md'
}) {
  const style = (statusStyles[kind] as Record<string, StatusStyle>)[status]
  const label = (LABELS[kind] as Record<string, { label: string }>)[status]?.label ?? status
  if (!style) return <ToneBadge tone="neutral">{label}</ToneBadge>
  // Hóa đơn đã hủy: gạch ngang chữ (design-system 1.5)
  return badgeFromStyle(style, label, size, kind === 'invoice' && status === 'CANCELLED')
}

/** Nhãn "Gấp" của phiếu hỗ trợ */
export function UrgentBadge({ size = 'sm' }: { size?: 'sm' | 'md' }) {
  return badgeFromStyle(statusStyles.urgent, 'Gấp', size)
}

/** Nhãn "Pass đồ": bài của người sắp chuyển đi */
export function LeavingBadge({ size = 'sm' }: { size?: 'sm' | 'md' }) {
  return badgeFromStyle(statusStyles.leavingListing, 'Pass đồ', size)
}
