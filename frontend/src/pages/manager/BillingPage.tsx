import { useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Badge, DatePicker, Flex, Tabs, Typography } from 'antd'
import dayjs, { type Dayjs } from 'dayjs'
import { api } from '../../api/client'
import { useCurrentBuilding } from '../../building/CurrentBuilding'
import PageHeader from '../../components/PageHeader'
import type { Paged, PendingPayment } from '../../types'
import BoardTab from './billing/BoardTab'
import InvoicesTab from './billing/InvoicesTab'
import PaymentsTab from './billing/PaymentsTab'
import BankTab from './billing/BankTab'

const TABS = ['board', 'invoices', 'payments', 'bank'] as const

/** Đầu tháng (≤ ngày 10) thường là chốt số tháng trước; từ giữa tháng là tháng này. */
const defaultPeriod = () => (dayjs().date() <= 10 ? dayjs().subtract(1, 'month') : dayjs())

/** Quản lý: chốt số điện nước, tạo / phát hành hóa đơn, xác nhận thanh toán theo tháng. */
export default function BillingPage() {
  const { buildingId } = useCurrentBuilding()
  const [params, setParams] = useSearchParams()
  const tab = TABS.find((t) => t === params.get('tab')) ?? 'board'
  const fromUrl = params.get('period')
  const period: Dayjs =
    fromUrl && /^\d{4}-\d{2}$/.test(fromUrl) && dayjs(`${fromUrl}-01`).isValid()
      ? dayjs(`${fromUrl}-01`)
      : defaultPeriod()
  const periodText = period.format('YYYY-MM')

  const update = (next: { tab?: string; period?: string }) => {
    const copy = new URLSearchParams(params)
    for (const [key, value] of Object.entries(next)) copy.set(key, value)
    setParams(copy, { replace: true })
  }

  const pending = useQuery({
    queryKey: ['payments-pending-count', buildingId],
    enabled: Boolean(buildingId),
    refetchInterval: 60_000,
    queryFn: async () =>
      (await api.get<Paged<PendingPayment>>('/payments', { params: { buildingId, status: 'PENDING', pageSize: 1 } }))
        .data.total,
  })

  const bankUnmatched = useQuery({
    queryKey: ['bank-unmatched-count', buildingId],
    enabled: Boolean(buildingId),
    refetchInterval: 60_000,
    queryFn: async () =>
      (
        await api.get<Paged<unknown>>('/bank/transactions', {
          params: { buildingId, status: 'UNMATCHED', pageSize: 1 },
        })
      ).data.total,
  })

  return (
    <div className="page">
      <PageHeader
        title="Chốt số & hóa đơn"
        description="Mỗi tháng: nhập chỉ số điện nước → tạo hóa đơn nháp → xem lại → phát hành."
        extra={
          <Flex align="center" gap={8}>
            <Typography.Text type="secondary">Kỳ</Typography.Text>
            <DatePicker
              picker="month"
              format="MM/YYYY"
              value={period}
              allowClear={false}
              inputReadOnly
              aria-label="Chọn kỳ hóa đơn"
              disabledDate={(d) => d.isAfter(dayjs(), 'month')}
              onChange={(value) => value && update({ period: value.format('YYYY-MM') })}
            />
          </Flex>
        }
      />
      <Tabs
        activeKey={tab}
        onChange={(key) => update({ tab: key })}
        items={[
          { key: 'board', label: 'Chốt số', children: <BoardTab period={periodText} /> },
          { key: 'invoices', label: 'Hóa đơn', children: <InvoicesTab period={periodText} /> },
          {
            key: 'payments',
            label: (
              <Badge count={pending.data ?? 0} size="small" offset={[10, -2]}>
                Chờ xác nhận
              </Badge>
            ),
            children: <PaymentsTab />,
          },
          {
            key: 'bank',
            label: (
              <Badge count={bankUnmatched.data ?? 0} size="small" offset={[10, -2]}>
                Ngân hàng
              </Badge>
            ),
            children: <BankTab />,
          },
        ]}
      />
    </div>
  )
}
