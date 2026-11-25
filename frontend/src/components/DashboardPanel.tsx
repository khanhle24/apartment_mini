import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Alert, Badge, Button, Card, Col, Flex, List, Progress, Row, Skeleton, Typography, theme } from 'antd'
import { BarChartOutlined, CheckCircleOutlined, RightOutlined } from '@ant-design/icons'
import { api } from '../api/client'
import { useCurrentBuilding } from '../building/CurrentBuilding'
import type { DashboardData } from '../types'
import { formatMoney } from '../utils/format'
import { EmptyState, LoadError, StatCard, ToneBadge } from './ui'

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
      <Flex gap={8} style={{ marginTop: 8 }}>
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
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['dashboard', buildingId],
    enabled: Boolean(buildingId),
    refetchInterval: 120_000,
    queryFn: async () => (await api.get<DashboardData>('/dashboard', { params: { buildingId } })).data,
  })

  if (isLoading)
    return (
      <Row gutter={[12, 12]} style={{ marginBottom: 24 }}>
        {[0, 1, 2, 3].map((i) => (
          <Col key={i} xs={12} lg={6}>
            <Card>
              <Skeleton active title={false} paragraph={{ rows: 2 }} />
            </Card>
          </Col>
        ))}
      </Row>
    )
  if (isError)
    return <LoadError compact title="Không tải được số liệu tổng quan" error={error} onRetry={() => refetch()} />
  // Chưa chọn được tòa (query đang tắt): chưa có gì để hiện
  if (!data) return null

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
      <Row gutter={[12, 12]}>
        <Col xs={12} lg={6}>
          <StatCard label={`Phát hành tháng ${monthLabel(data.period)}`} value={formatMoney(month.invoiced)} />
        </Col>
        <Col xs={12} lg={6}>
          <StatCard label="Đã thu" value={formatMoney(month.collected)} tone="success" />
        </Col>
        <Col xs={12} lg={6}>
          <StatCard label="Còn phải thu" value={formatMoney(month.outstanding)} />
        </Col>
        <Col xs={12} lg={6}>
          <StatCard
            label="Nợ quá hạn"
            tooltip="Tổng nợ quá hạn của mọi tháng"
            value={formatMoney(overdue.amount)}
            tone={overdue.amount ? 'danger' : undefined}
            hint={`${overdue.count} hóa đơn`}
          />
        </Col>
      </Row>

      {month.draftCount > 0 && (
        <Alert
          type="info"
          showIcon
          message={`Còn ${month.draftCount} hóa đơn nháp của tháng này chưa phát hành`}
          action={
            <Button size="small" type="link" onClick={() => navigate('/billing?tab=invoices')}>
              Xem
            </Button>
          }
        />
      )}

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={14}>
          <Card title="Doanh thu 6 tháng gần nhất">
            {trend.some((t) => t.invoiced > 0) ? (
              <TrendChart trend={trend} />
            ) : (
              <EmptyState
                compact
                icon={<BarChartOutlined />}
                title="Chưa có doanh thu"
                description="Số liệu xuất hiện sau khi phát hành hóa đơn đầu tiên."
              />
            )}
          </Card>
        </Col>
        <Col xs={24} lg={10}>
          <Card title="Việc cần xử lý" styles={{ body: todoItems.length ? { padding: '4px 8px' } : undefined }}>
            {todoItems.length ? (
              <List
                split={false}
                dataSource={todoItems}
                renderItem={(i) => (
                  <List.Item style={{ padding: 0 }}>
                    <button type="button" className="ui-link-row ui-link-row--button" onClick={() => navigate(i.to)}>
                      <Badge count={i.count} overflowCount={99} />
                      <span className="ui-link-row__text">{i.label}</span>
                      <RightOutlined aria-hidden className="ui-link-row__chev" />
                    </button>
                  </List.Item>
                )}
              />
            ) : (
              <EmptyState compact icon={<CheckCircleOutlined />} title="Không có việc tồn đọng" />
            )}
          </Card>
        </Col>
      </Row>

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={10}>
          <Card title={`Hóa đơn tháng ${monthLabel(data.period)}`}>
            <Progress percent={rate} status={rate === 100 ? 'success' : 'active'} format={(p) => `${p}% đã thu`} />
            <Flex gap={8} wrap style={{ marginTop: 12 }}>
              <ToneBadge tone="success">Đã trả đủ {month.paidCount}</ToneBadge>
              <ToneBadge tone="warning">Thanh toán một phần {month.partialCount}</ToneBadge>
              <ToneBadge tone="primary">Chưa trả {month.unpaidCount}</ToneBadge>
              <ToneBadge tone="danger" variant="solid">
                Quá hạn {month.overdueCount}
              </ToneBadge>
            </Flex>
            <Typography.Paragraph type="secondary" style={{ margin: '16px 0 0' }}>
              Phòng: {rooms.occupied}/{rooms.total} đang thuê · {rooms.vacant} trống
              {rooms.maintenance ? ` · ${rooms.maintenance} đang sửa` : ''}
            </Typography.Paragraph>
          </Card>
        </Col>
        <Col xs={24} lg={14}>
          <Card title="Phòng nợ nhiều nhất" styles={{ body: overdue.top.length ? { padding: '4px 8px' } : undefined }}>
            {overdue.top.length ? (
              <List
                split={false}
                dataSource={overdue.top}
                renderItem={(d) => (
                  <List.Item style={{ padding: 0 }}>
                    <button
                      type="button"
                      className="ui-link-row ui-link-row--button"
                      onClick={() => navigate(`/invoices/${d.invoiceId}`)}
                    >
                      <span className="ui-link-row__text">
                        <Typography.Text strong>Phòng {d.roomCode}</Typography.Text>
                        <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                          {d.recipientName} · tháng {monthLabel(d.period)} · trễ {d.daysOverdue} ngày
                        </Typography.Text>
                      </span>
                      <Typography.Text
                        strong
                        className="ui-num"
                        style={{ color: token.colorError, whiteSpace: 'nowrap' }}
                      >
                        {formatMoney(d.remaining)}
                      </Typography.Text>
                    </button>
                  </List.Item>
                )}
              />
            ) : (
              <EmptyState compact icon={<CheckCircleOutlined />} title="Không có hóa đơn quá hạn" />
            )}
          </Card>
        </Col>
      </Row>
    </Flex>
  )
}
