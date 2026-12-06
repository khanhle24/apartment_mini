import { Link, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Button, Card, Col, Flex, List, Row, Skeleton, Typography } from 'antd'
import { CarOutlined, FileTextOutlined, PushpinOutlined, RightOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import { api } from '../../api/client'
import { useAuth } from '../../auth/AuthContext'
import { EmptyState, LoadError, PageHeader, StatusBadge, ToneBadge } from '../../components/ui'
import type { Announcement, InvoiceList, InvoiceRow, MyPickups, MyReservationRow, Paged, TicketList } from '../../types'
import { formatDate, formatMoney, formatPeriod, formatPlate } from '../../utils/format'

function greeting() {
  const hour = new Date().getHours()
  if (hour < 11) return 'Chào buổi sáng'
  if (hour < 14) return 'Chào buổi trưa'
  if (hour < 18) return 'Chào buổi chiều'
  return 'Chào buổi tối'
}

/** Tên gọi = từ cuối của họ tên ("Nguyễn Thu Hà" → "Hà") */
const givenName = (fullName: string) => fullName.trim().split(/\s+/).pop() ?? fullName

const UNPAID = new Set(['UNPAID', 'PARTIAL', 'OVERDUE'])

/** Dòng hạn thanh toán: ≤ 3 ngày màu cảnh báo, quá hạn màu lỗi */
function DueLine({ dueDate }: { dueDate: string }) {
  const days = dayjs(dueDate).startOf('day').diff(dayjs().startOf('day'), 'day')
  if (days < 0)
    return (
      <Typography.Text style={{ color: 'var(--color-danger)' }}>
        Hạn {formatDate(dueDate)} · quá hạn {-days} ngày
      </Typography.Text>
    )
  const tail = days === 0 ? 'hôm nay' : `còn ${days} ngày`
  return (
    <Typography.Text style={{ color: days <= 3 ? 'var(--color-warning)' : 'var(--color-text-secondary)' }}>
      Hạn {formatDate(dueDate)} · {tail}
    </Typography.Text>
  )
}

function InvoiceSummaryCard() {
  const navigate = useNavigate()
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['home', 'invoices'],
    staleTime: 0,
    queryFn: async () => (await api.get<InvoiceList>('/me/invoices', { params: { page: 1, pageSize: 12 } })).data,
  })

  if (isError)
    return (
      <Card>
        <LoadError compact title="Không tải được hóa đơn" onRetry={() => refetch()} />
      </Card>
    )
  if (isLoading || !data)
    return (
      <Card>
        <Skeleton active paragraph={{ rows: 3 }} />
      </Card>
    )

  const unpaid = data.items.filter((i) => UNPAID.has(i.status))
  // Hóa đơn cần trả trước: hạn sớm nhất
  const next: InvoiceRow | undefined = [...unpaid].sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0]
  const latest = data.items[0]
  const owed = data.summary.owed ?? 0

  if (!latest)
    return (
      <Card>
        <EmptyState
          compact
          icon={<FileTextOutlined />}
          title="Chưa có hóa đơn"
          description="Hóa đơn tháng sẽ hiện ở đây sau khi quản lý chốt số và phát hành."
        />
      </Card>
    )

  // Đã trả hết: quyết định theo tổng nợ (mọi hóa đơn), không theo 12 hóa đơn mới nhất
  if (owed <= 0)
    return (
      <Card
        className="ui-card-title-wrap"
        title={`Hóa đơn tháng ${formatPeriod(latest.period)}`}
        extra={<StatusBadge kind="invoice" status={latest.status} />}
      >
        <Typography.Paragraph style={{ marginTop: 0 }}>Bạn đã thanh toán hết các hóa đơn.</Typography.Paragraph>
        <Button block={true} onClick={() => navigate(`/invoices/${latest.id}`)}>
          Xem hóa đơn
        </Button>
      </Card>
    )

  return (
    <Card
      className="ui-card-title-wrap"
      title={next && unpaid.length === 1 ? `Hóa đơn tháng ${formatPeriod(next.period)}` : 'Hóa đơn chưa thanh toán'}
      extra={next && <StatusBadge kind="invoice" status={next.status} />}
    >
      <Typography.Text type="secondary">Còn phải trả</Typography.Text>
      <div className="ui-money-lg" aria-label={`Còn phải trả ${formatMoney(owed)}`}>
        {formatMoney(owed)}
      </div>
      <Flex vertical gap={4} style={{ margin: '4px 0 16px' }}>
        {unpaid.length > 1 && <Typography.Text>{unpaid.length} hóa đơn chưa trả hết</Typography.Text>}
        {next && <DueLine dueDate={next.dueDate} />}
        {next && next.pendingPayments > 0 && (
          <Typography.Text type="secondary">Có khoản chuyển khoản đang chờ quản lý xác nhận</Typography.Text>
        )}
      </Flex>
      {/* Hóa đơn còn nợ nằm ngoài 12 hóa đơn mới nhất: đưa về danh sách thay vì mở một hóa đơn */}
      <Button type="primary" size="large" block onClick={() => navigate(next ? `/invoices/${next.id}` : '/invoices')}>
        {next ? 'Thanh toán' : 'Xem hóa đơn chưa trả'}
      </Button>
    </Card>
  )
}

function PickupCard() {
  const navigate = useNavigate()
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['home', 'pickups'],
    staleTime: 0,
    queryFn: async () => (await api.get<MyPickups>('/me/pickups')).data,
  })

  if (isError)
    return (
      <Card>
        <LoadError compact title="Không tải được lịch lấy xe" onRetry={() => refetch()} />
      </Card>
    )
  if (isLoading || !data)
    return (
      <Card>
        <Skeleton active paragraph={{ rows: 2 }} />
      </Card>
    )

  const allSet = data.vehicles.every((v) => v.time)
  return (
    <Card title={`Lấy xe sáng mai ${formatDate(data.date)}`}>
      <List
        split={false}
        dataSource={data.vehicles}
        renderItem={(v) => (
          <List.Item style={{ padding: '4px 0' }}>
            <Flex align="center" gap={8} style={{ minWidth: 0 }}>
              <CarOutlined aria-hidden style={{ color: 'var(--color-text-secondary)' }} />
              <Typography.Text strong className="ui-num">
                {formatPlate(v.plate)}
              </Typography.Text>
            </Flex>
            {v.time ? (
              <Typography.Text strong className="ui-num" style={{ color: 'var(--color-success)' }}>
                {v.time}
              </Typography.Text>
            ) : (
              <Typography.Text type="secondary">Chưa chọn giờ</Typography.Text>
            )}
          </List.Item>
        )}
      />
      <Typography.Paragraph type="secondary" style={{ margin: '8px 0 12px', fontSize: 13 }}>
        {data.locked
          ? `Đã qua ${data.cutoff}, lịch sáng mai đã chốt.`
          : `Sửa hoặc hủy được đến ${data.cutoff} hôm nay.`}
      </Typography.Paragraph>
      {!data.locked && (
        <Button block type={allSet ? 'default' : 'primary'} onClick={() => navigate('/pickups')}>
          {allSet ? 'Đổi giờ' : 'Chọn giờ lấy xe'}
        </Button>
      )}
    </Card>
  )
}

function PendingCard() {
  const tickets = useQuery({
    queryKey: ['home', 'tickets'],
    staleTime: 0,
    queryFn: async () => (await api.get<TicketList>('/tickets', { params: { page: 1, pageSize: 15 } })).data,
  })
  const reservations = useQuery({
    queryKey: ['home', 'reservations'],
    staleTime: 0,
    queryFn: async () =>
      (await api.get<Paged<MyReservationRow>>('/market/my/reservations', { params: { page: 1, pageSize: 10 } })).data,
  })

  const open = (tickets.data?.items ?? []).filter((t) => t.status === 'NEW' || t.status === 'IN_PROGRESS')
  const holds = (reservations.data?.items ?? []).filter((r) => r.status === 'PENDING' || r.status === 'CONFIRMED')
  if (tickets.isError || reservations.isError)
    return (
      <Card title="Đang chờ">
        <LoadError
          compact
          title="Không tải được việc đang chờ"
          onRetry={() => {
            tickets.refetch()
            reservations.refetch()
          }}
        />
      </Card>
    )
  // Đang tải: giữ chỗ bằng Skeleton để thẻ không bật ra đẩy các thẻ bên dưới khi người dùng đang bấm
  if (tickets.isLoading || reservations.isLoading)
    return (
      <Card title="Đang chờ">
        <Skeleton active title={false} paragraph={{ rows: 2 }} />
      </Card>
    )
  if (open.length + holds.length === 0) return null

  return (
    <Card title="Đang chờ" styles={{ body: { padding: '4px 8px' } }}>
      <List split={false}>
        {open.map((t) => (
          <List.Item key={`t${t.id}`} style={{ padding: 0 }}>
            <Link to={`/tickets/${t.id}`} className="ui-link-row">
              <span className="ui-link-row__text">Yêu cầu “{t.title}”</span>
              <StatusBadge kind="ticket" status={t.status} />
              <RightOutlined aria-hidden className="ui-link-row__chev" />
            </Link>
          </List.Item>
        ))}
        {holds.map((r) => (
          <List.Item key={`r${r.id}`} style={{ padding: 0 }}>
            <Link to={`/market/${r.listing.id}`} className="ui-link-row">
              <span className="ui-link-row__text">Đặt giữ “{r.listing.title}”</span>
              <StatusBadge kind="reservation" status={r.status} />
              <RightOutlined aria-hidden className="ui-link-row__chev" />
            </Link>
          </List.Item>
        ))}
      </List>
    </Card>
  )
}

function AnnouncementsCard() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['home', 'announcements'],
    staleTime: 0,
    queryFn: async () =>
      (await api.get<Paged<Announcement>>('/announcements', { params: { page: 1, pageSize: 3 } })).data,
  })
  if (isError)
    return (
      <Card title="Thông báo tòa">
        <LoadError compact title="Không tải được thông báo" onRetry={() => refetch()} />
      </Card>
    )
  if (isLoading)
    return (
      <Card>
        <Skeleton active paragraph={{ rows: 2 }} />
      </Card>
    )
  const items = data?.items ?? []
  return (
    <Card
      title="Thông báo tòa"
      extra={<Link to="/announcements">Xem tất cả</Link>}
      styles={{ body: { padding: items.length ? '4px 8px' : undefined } }}
    >
      {items.length === 0 ? (
        <Typography.Text type="secondary">Chưa có thông báo nào.</Typography.Text>
      ) : (
        <List split={false}>
          {items.map((a) => (
            <List.Item key={a.id} style={{ padding: 0 }}>
              <Link to="/announcements" className="ui-link-row">
                {a.pinned && <PushpinOutlined aria-label="Đã ghim" style={{ color: 'var(--color-accent)' }} />}
                <span className="ui-link-row__text">
                  {a.title}
                  <span className="ui-link-row__meta">{formatDate(a.createdAt)}</span>
                </span>
                <RightOutlined aria-hidden className="ui-link-row__chev" />
              </Link>
            </List.Item>
          ))}
        </List>
      )}
    </Card>
  )
}

/** Trang chủ người thuê đang ở: hóa đơn cần trả, lịch xe sáng mai, việc đang chờ, thông báo mới (ui-spec 4.1). */
export default function TenantHome() {
  const { profile } = useAuth()
  if (!profile) return null
  const { user, residency } = profile

  const sub = [residency?.roomCode && `Phòng ${residency.roomCode}`, residency?.isRepresentative && 'Người đại diện']
    .filter(Boolean)
    .join(' · ')

  return (
    <div className="page">
      <PageHeader
        title={`${greeting()}, ${givenName(user.fullName)}`}
        description={
          <Flex wrap align="center" gap={8}>
            <span>{sub}</span>
            {residency?.status === 'LEAVING' && <ToneBadge tone="warning">Sắp chuyển đi</ToneBadge>}
          </Flex>
        }
      />
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={14}>
          <Flex vertical gap={16}>
            <InvoiceSummaryCard />
            {profile.hasApprovedVehicle && <PickupCard />}
          </Flex>
        </Col>
        <Col xs={24} lg={10}>
          <Flex vertical gap={16}>
            <PendingCard />
            <AnnouncementsCard />
          </Flex>
        </Col>
      </Row>
    </div>
  )
}
