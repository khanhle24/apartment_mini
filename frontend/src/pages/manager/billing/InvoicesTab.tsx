import { useDeferredValue, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Badge, Button, Col, Flex, Input, Row, Select, Space, Typography } from 'antd'
import { ClockCircleOutlined, SearchOutlined } from '@ant-design/icons'
import { api } from '../../../api/client'
import { useCurrentBuilding } from '../../../building/CurrentBuilding'
import { ResponsiveTable, StatCard, StatusBadge, ToneBadge } from '../../../components/ui'
import { INVOICE_STATUS, type InvoiceList, type InvoiceRow, type InvoiceStatus } from '../../../types'
import { formatDate, formatMoney } from '../../../utils/format'

const PAGE_SIZE = 20

/** Danh sách hóa đơn của tòa trong kỳ đã chọn. */
export default function InvoicesTab({ period }: { period: string }) {
  const navigate = useNavigate()
  const { buildingId } = useCurrentBuilding()
  const [status, setStatus] = useState<InvoiceStatus | undefined>()
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const q = useDeferredValue(search.trim())

  const { data, isLoading } = useQuery({
    queryKey: ['invoices', buildingId, period, status, q, page],
    enabled: Boolean(buildingId),
    placeholderData: keepPreviousData,
    queryFn: async () =>
      (
        await api.get<InvoiceList>('/invoices', {
          params: { buildingId, period, status, q: q || undefined, page, pageSize: PAGE_SIZE },
        })
      ).data,
  })

  const issuedTotal = data?.summary.issuedTotal ?? 0
  const collected = data?.summary.collected ?? 0
  const statusTag = (i: InvoiceRow) => <StatusBadge kind="invoice" status={i.status} />
  const open = (i: InvoiceRow) => navigate(`/invoices/${i.id}`)

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Row gutter={[12, 12]}>
        {(
          [
            ['Đã phát hành', issuedTotal],
            ['Đã thu', collected],
            ['Còn thiếu', issuedTotal - collected],
          ] as const
        ).map(([label, value]) => (
          <Col key={label} xs={24} sm={8}>
            <StatCard
              label={label}
              value={isLoading ? '…' : formatMoney(value)}
              tone={label === 'Đã thu' ? 'success' : label === 'Còn thiếu' && value > 0 ? 'danger' : undefined}
            />
          </Col>
        ))}
      </Row>

      <Flex gap={12} wrap>
        <Select<InvoiceStatus>
          allowClear
          placeholder="Mọi trạng thái"
          aria-label="Lọc theo trạng thái"
          value={status}
          onChange={(value) => {
            setStatus(value)
            setPage(1)
          }}
          style={{ width: 200 }}
          options={(Object.keys(INVOICE_STATUS) as InvoiceStatus[]).map((s) => ({
            value: s,
            label: INVOICE_STATUS[s].label,
          }))}
        />
        <Input
          allowClear
          prefix={<SearchOutlined aria-hidden />}
          placeholder="Tìm mã hóa đơn hoặc phòng"
          aria-label="Tìm hóa đơn"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value)
            setPage(1)
          }}
          style={{ flex: '1 1 220px', maxWidth: 340 }}
        />
      </Flex>

      <ResponsiveTable<InvoiceRow>
        rowKey="id"
        data={data?.items}
        loading={isLoading}
        emptyText="Chưa có hóa đơn nào trong kỳ này"
        pagination={
          data && data.total > PAGE_SIZE
            ? { current: page, pageSize: PAGE_SIZE, total: data.total, onChange: setPage, showSizeChanger: false }
            : false
        }
        columns={[
          { title: 'Mã', render: (_, i) => <Typography.Text strong>{i.code}</Typography.Text> },
          { title: 'Phòng', render: (_, i) => i.room.code },
          { title: 'Người nhận', render: (_, i) => i.recipient.fullName },
          { title: 'Tổng', align: 'right', render: (_, i) => formatMoney(i.total) },
          { title: 'Đã thu', align: 'right', render: (_, i) => formatMoney(i.paidAmount) },
          { title: 'Hạn', render: (_, i) => formatDate(i.dueDate) },
          {
            title: 'Trạng thái',
            render: (_, i) => (
              <Space size={6}>
                {statusTag(i)}
                {i.pendingPayments > 0 && <Badge count={i.pendingPayments} title="Khoản chờ xác nhận" />}
              </Space>
            ),
          },
          { title: '', align: 'right', render: (_, i) => <Button onClick={() => open(i)}>Chi tiết</Button> },
        ]}
        renderCard={(i) => (
          <Space direction="vertical" size={6} style={{ width: '100%' }}>
            <Flex justify="space-between" align="center">
              <Typography.Text strong style={{ fontSize: 16 }}>
                Phòng {i.room.code}
              </Typography.Text>
              {statusTag(i)}
            </Flex>
            <Typography.Text type="secondary">
              {i.code} · {i.recipient.fullName}
            </Typography.Text>
            <Flex justify="space-between">
              <Typography.Text strong>{formatMoney(i.total)}</Typography.Text>
              <Typography.Text type="secondary">Đã thu {formatMoney(i.paidAmount)}</Typography.Text>
            </Flex>
            {i.pendingPayments > 0 && (
              <ToneBadge tone="warning" icon={<ClockCircleOutlined />}>
                {i.pendingPayments} khoản chờ xác nhận
              </ToneBadge>
            )}
            <Button block onClick={() => open(i)}>
              Xem chi tiết
            </Button>
          </Space>
        )}
      />
    </Space>
  )
}
