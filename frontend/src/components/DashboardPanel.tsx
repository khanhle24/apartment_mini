import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  Alert,
  Badge,
  Card,
  Col,
  Empty,
  Flex,
  List,
  Progress,
  Row,
  Skeleton,
  Statistic,
  Tag,
  Typography,
  theme,
} from 'antd'
import { api } from '../api/client'
import { useCurrentBuilding } from '../building/CurrentBuilding'
import type { DashboardData } from '../types'
import { formatMoney } from '../utils/format'

/** Số tiền trong thẻ thống kê: không xuống dòng, chữ nhỏ lại một chút để vừa màn hình điện thoại. */
function MoneyStat({ title, value, color }: { title: string; value: number; color?: string }) {
  return (
    <Statistic
      title={title}
      value={value}
      formatter={() => formatMoney(value)}
      valueStyle={{ color, fontSize: 'clamp(18px, 5vw, 24px)', whiteSpace: 'nowrap' }}
    />
  )
}

const monthLabel = (period: string) => `T${Number(period.slice(5, 7))}/${period.slice(2, 4)}`

/** Cột đã thu / phát hành của từng tháng, vẽ bằng CSS (không cần thư viện biểu đồ). */
function TrendChart({ trend }: { trend: DashboardData['trend'] }) {
  const { token } = theme.useToken()
  const max = Math.max(1, ...trend.map((t) => t.invoiced))
  return (
    <div role="img" aria-label="Biểu đồ doanh thu 6 tháng gần nhất">
      <Flex gap={8} align="flex-end" style={{ height: 140 }}>
        {trend.map((t) => {
          const total = (t.invoiced / max) * 100
          const paid = t.invoiced ? (t.collected / t.invoiced) * 100 : 0
          return (
            <Flex
              key={t.period}
              vertical
              justify="flex-end"
              align="center"
              style={{ flex: 1, height: '100%', minWidth: 0 }}
            >
              <div
                title={`${monthLabel(t.period)}: đã thu ${formatMoney(t.collected)} / phát hành ${formatMoney(t.invoiced)}`}
                style={{
                  width: '100%',
                  maxWidth: 44,
                  height: `${total}%`,
                  minHeight: t.invoiced ? 4 : 2,
                  background: t.invoiced ? token.colorPrimaryBorder : token.colorBorderSecondary,
                  borderRadius: 4,
                  overflow: 'hidden',
                  display: 'flex',
                  alignItems: 'flex-end',
                }}
              >
                <div style={{ width: '100%', height: `${paid}%`, background: token.colorPrimary }} />
              </div>
            </Flex>
          )
        })}
      </Flex>
      <Flex gap={8} style={{ marginTop: 6 }}>
        {trend.map((t) => (
          <Typography.Text key={t.period} type="secondary" style={{ flex: 1, textAlign: 'center', fontSize: 12 }}>
            {monthLabel(t.period)}
          </Typography.Text>
        ))}
      </Flex>
      <Flex gap={16} style={{ marginTop: 8 }}>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          <span style={{ color: token.colorPrimary }}>■</span> Đã thu
        </Typography.Text>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          <span style={{ color: token.colorPrimaryBorder }}>■</span> Phát hành
        </Typography.Text>
      </Flex>
    </div>
  )
}

/** Bảng điều khiển cho quản lý / admin: doanh thu, công nợ, phòng và việc cần xử lý của tòa đang chọn. */
export default function DashboardPanel() {
  const navigate = useNavigate()
  const { token } = theme.useToken()
  const { buildingId } = useCurrentBuilding()
  const { data, isLoading, isError } = useQuery({
    queryKey: ['dashboard', buildingId],
    enabled: Boolean(buildingId),
    refetchInterval: 120_000,
    queryFn: async () => (await api.get<DashboardData>('/dashboard', { params: { buildingId } })).data,
  })

  if (isLoading) return <Skeleton active paragraph={{ rows: 6 }} />
  if (isError || !data) return <Alert type="error" showIcon message="Không tải được số liệu tổng quan" />

  const { month, rooms, overdue, todo, trend } = data
  const rate = month.invoiced ? Math.round((month.collected / month.invoiced) * 100) : 0
  const todoItems = [
    { key: 'pay', count: todo.pendingPayments, label: 'khoản thanh toán chờ xác nhận', to: '/billing?tab=payments' },
    { key: 'bank', count: todo.unmatchedBank, label: 'giao dịch ngân hàng chưa khớp', to: '/billing?tab=bank' },
    { key: 'veh', count: todo.pendingVehicles, label: 'xe chờ duyệt', to: '/vehicles' },
    { key: 'tic', count: todo.openTickets, label: 'phiếu hỗ trợ đang mở', to: '/tickets' },
    { key: 'leave', count: todo.leavingResidents, label: 'người sắp chuyển đi', to: '/tenants' },
  ].filter((i) => i.count > 0)

  return (
    <Flex vertical gap={16} style={{ marginBottom: 24 }}>
      <Row gutter={[16, 16]}>
        <Col xs={12} lg={6}>
          <Card>
            <MoneyStat title={`Phát hành tháng ${monthLabel(data.period)}`} value={month.invoiced} />
          </Card>
        </Col>
        <Col xs={12} lg={6}>
          <Card>
            <MoneyStat title="Đã thu" value={month.collected} color={token.colorSuccess} />
          </Card>
        </Col>
        <Col xs={12} lg={6}>
          <Card>
            <MoneyStat title="Còn phải thu" value={month.outstanding} />
          </Card>
        </Col>
        <Col xs={12} lg={6}>
          <Card>
            <MoneyStat
              title="Nợ quá hạn (mọi tháng)"
              value={overdue.amount}
              color={overdue.amount ? token.colorError : undefined}
            />
            <Typography.Text type="secondary">{overdue.count} hóa đơn</Typography.Text>
          </Card>
        </Col>
      </Row>

      {month.draftCount > 0 && (
        <Alert
          type="info"
          showIcon
          message={`Còn ${month.draftCount} hóa đơn nháp của tháng này chưa phát hành`}
          action={<a onClick={() => navigate('/billing?tab=invoices')}>Xem</a>}
        />
      )}

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={14}>
          <Card title="Doanh thu 6 tháng gần nhất">
            <TrendChart trend={trend} />
          </Card>
        </Col>
        <Col xs={24} lg={10}>
          <Card title="Việc cần xử lý">
            {todoItems.length ? (
              <List
                size="small"
                dataSource={todoItems}
                renderItem={(i) => (
                  <List.Item style={{ cursor: 'pointer' }} onClick={() => navigate(i.to)}>
                    <Flex gap={12} align="center">
                      <Badge count={i.count} overflowCount={99} />
                      <span>{i.label}</span>
                    </Flex>
                  </List.Item>
                )}
              />
            ) : (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có việc tồn đọng" />
            )}
          </Card>
        </Col>
      </Row>

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={10}>
          <Card title={`Hóa đơn tháng ${monthLabel(data.period)}`}>
            <Progress percent={rate} status={rate === 100 ? 'success' : 'active'} format={(p) => `${p}% đã thu`} />
            <Flex gap={8} wrap style={{ marginTop: 12 }}>
              <Tag color="green">Đã trả đủ {month.paidCount}</Tag>
              <Tag color="blue">Trả một phần {month.partialCount}</Tag>
              <Tag>Chưa trả {month.unpaidCount}</Tag>
              <Tag color="red">Quá hạn {month.overdueCount}</Tag>
            </Flex>
            <Typography.Paragraph type="secondary" style={{ margin: '16px 0 0' }}>
              Phòng: {rooms.occupied}/{rooms.total} đang thuê · {rooms.vacant} trống
              {rooms.maintenance ? ` · ${rooms.maintenance} đang sửa` : ''}
            </Typography.Paragraph>
          </Card>
        </Col>
        <Col xs={24} lg={14}>
          <Card title="Phòng nợ nhiều nhất">
            {overdue.top.length ? (
              <List
                size="small"
                dataSource={overdue.top}
                renderItem={(d) => (
                  <List.Item style={{ cursor: 'pointer' }} onClick={() => navigate(`/invoices/${d.invoiceId}`)}>
                    <Flex justify="space-between" align="center" gap={8} style={{ width: '100%' }}>
                      <div style={{ minWidth: 0 }}>
                        <Typography.Text strong>Phòng {d.roomCode}</Typography.Text>{' '}
                        <Typography.Text type="secondary">
                          · {d.recipientName} · tháng {monthLabel(d.period)} · trễ {d.daysOverdue} ngày
                        </Typography.Text>
                      </div>
                      <Typography.Text strong style={{ color: token.colorError, whiteSpace: 'nowrap' }}>
                        {formatMoney(d.remaining)}
                      </Typography.Text>
                    </Flex>
                  </List.Item>
                )}
              />
            ) : (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có hóa đơn quá hạn" />
            )}
          </Card>
        </Col>
      </Row>
    </Flex>
  )
}
