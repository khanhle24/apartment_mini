import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Alert, Card, Empty, Flex, List, Space, Tag, Typography } from 'antd'
import { RightOutlined } from '@ant-design/icons'
import { api } from '../../api/client'
import { useAuth } from '../../auth/AuthContext'
import PageHeader from '../../components/PageHeader'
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
  const row = (i: InvoiceRow) => (
    <List.Item style={{ padding: 0, border: 'none', marginBottom: 12 }}>
      <Card
        hoverable
        style={{ width: '100%' }}
        styles={{ body: { padding: 16 } }}
        onClick={() => navigate(`/invoices/${i.id}`)}
      >
        <Flex justify="space-between" align="center" gap={12}>
          <Space direction="vertical" size={2} style={{ minWidth: 0 }}>
            <Typography.Text strong style={{ fontSize: 16 }}>
              Tháng {formatPeriod(i.period)} · Phòng {i.room.code}
            </Typography.Text>
            <Typography.Text type="secondary">Hạn {formatDate(i.dueDate)}</Typography.Text>
            <Space size={6}>
              <Tag color={INVOICE_STATUS[i.status].color}>{INVOICE_STATUS[i.status].label}</Tag>
              {i.pendingPayments > 0 && <Tag color="orange">Đang chờ xác nhận</Tag>}
            </Space>
          </Space>
          <Space size={10}>
            <Typography.Text strong style={{ fontSize: 17 }}>
              {formatMoney(i.total)}
            </Typography.Text>
            <RightOutlined aria-hidden style={{ color: '#94a3b8' }} />
          </Space>
        </Flex>
      </Card>
    </List.Item>
  )

  return (
    <div className="page" style={{ maxWidth: 720 }}>
      <PageHeader
        title="Hóa đơn"
        description="Hóa đơn hằng tháng của phòng bạn. Bấm vào một hóa đơn để xem chi tiết và thanh toán."
      />
      {owed > 0 && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          message={`Bạn còn phải thanh toán ${formatMoney(owed)}`}
          description="Bấm vào hóa đơn chưa thanh toán để xem mã QR chuyển khoản."
        />
      )}
      <List
        loading={isLoading}
        dataSource={data?.items}
        locale={{
          emptyText: (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="Chưa có hóa đơn nào. Hóa đơn sẽ hiện ở đây sau khi quản lý phát hành."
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
