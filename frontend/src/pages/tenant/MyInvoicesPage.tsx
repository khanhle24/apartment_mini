import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Flex, List, Typography } from 'antd'
import { CheckCircleOutlined, FileTextOutlined, RightOutlined } from '@ant-design/icons'
import { api } from '../../api/client'
import { useAuth } from '../../auth/AuthContext'
import { EmptyState, PageHeader, StatusBadge } from '../../components/ui'
import { INVOICE_STATUS, type InvoiceList, type InvoiceRow } from '../../types'
import { formatDate, formatMoney, formatPeriod } from '../../utils/format'

const PAGE_SIZE = 12

/** Người thuê: hóa đơn của phòng mình (kể cả sau khi đã chuyển đi: chỉ các kỳ mình có mặt). */
export default function MyInvoicesPage() {
  const { profile } = useAuth()
  const navigate = useNavigate()
  const [page, setPage] = useState(1)
  const isTenant = profile?.user.role === 'TENANT'

  const { data, isLoading } = useQuery({
    queryKey: ['my-invoices', page],
    enabled: isTenant,
    placeholderData: keepPreviousData,
    queryFn: async () => (await api.get<InvoiceList>('/me/invoices', { params: { page, pageSize: PAGE_SIZE } })).data,
  })

  // Quản lý dùng trang Chốt số & hóa đơn
  if (!isTenant) return <Navigate to="/billing?tab=invoices" replace />

  const owed = data?.summary.owed ?? 0
  const row = (i: InvoiceRow) => {
    const remaining = Math.max(0, i.total - i.paidAmount)
    const open = i.status === 'UNPAID' || i.status === 'PARTIAL' || i.status === 'OVERDUE'
    return (
      <List.Item style={{ padding: 0, border: 'none', marginBottom: 12 }}>
        <button
          type="button"
          className="ui-row-card"
          onClick={() => navigate(`/invoices/${i.id}`)}
          aria-label={`Hóa đơn tháng ${formatPeriod(i.period)}, ${INVOICE_STATUS[i.status].label}`}
        >
          <Flex justify="space-between" align="center" gap={8} wrap>
            <Typography.Text strong style={{ fontSize: 16 }}>
              Tháng {formatPeriod(i.period)}
            </Typography.Text>
            <Flex gap={6} wrap>
              {i.pendingPayments > 0 && <StatusBadge kind="payment" status="PENDING" />}
              <StatusBadge kind="invoice" status={i.status} />
            </Flex>
          </Flex>
          <Flex justify="space-between" align="baseline" gap={8} style={{ marginTop: 6 }}>
            <Typography.Text type="secondary" style={{ fontSize: 13 }}>
              Phòng {i.room.code} · Hạn {formatDate(i.dueDate)}
            </Typography.Text>
            <Flex align="center" gap={8}>
              <span className="ui-num" style={{ fontSize: 17, fontWeight: 600 }}>
                {formatMoney(open ? remaining : i.total)}
              </span>
              <RightOutlined aria-hidden className="ui-link-row__chev" />
            </Flex>
          </Flex>
          {open && i.paidAmount > 0 && (
            <Typography.Text type="secondary" style={{ display: 'block', fontSize: 13, textAlign: 'right' }}>
              Còn lại · tổng {formatMoney(i.total)}, đã trả {formatMoney(i.paidAmount)}
            </Typography.Text>
          )}
        </button>
      </List.Item>
    )
  }

  return (
    <div className="page page--narrow">
      <PageHeader
        title="Hóa đơn"
        description="Hóa đơn hằng tháng của phòng bạn. Bấm vào một hóa đơn để xem chi tiết và thanh toán."
      />
      {data && (owed > 0 || data.items.length > 0) && (
        <div className="ui-row-card" style={{ marginBottom: 16 }}>
          {owed > 0 ? (
            <Flex justify="space-between" align="center" wrap gap={8}>
              <Typography.Text type="secondary">Bạn còn phải trả</Typography.Text>
              <span className="ui-num" style={{ fontSize: 20, fontWeight: 700 }}>
                {formatMoney(owed)}
              </span>
            </Flex>
          ) : (
            data.items.length > 0 && (
              <Typography.Text style={{ color: 'var(--color-success)' }}>
                <CheckCircleOutlined aria-hidden /> Bạn đã thanh toán hết các hóa đơn
              </Typography.Text>
            )
          )}
        </div>
      )}
      <List
        loading={isLoading && !data}
        dataSource={data?.items}
        locale={{
          emptyText: (
            <EmptyState
              icon={<FileTextOutlined />}
              title="Chưa có hóa đơn nào"
              description="Hóa đơn tháng sẽ hiện ở đây sau khi quản lý chốt số và phát hành."
            />
          ),
        }}
        pagination={
          data && data.total > PAGE_SIZE
            ? { current: page, pageSize: PAGE_SIZE, total: data.total, onChange: setPage, showSizeChanger: false }
            : false
        }
        renderItem={row}
      />
    </div>
  )
}
