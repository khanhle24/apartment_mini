import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Badge, Card, Flex, List, Segmented, Typography, theme } from 'antd'
import { PictureOutlined } from '@ant-design/icons'
import { api } from '../../api/client'
import { type ListingRow, type MyReservationRow, type Paged } from '../../types'
import { formatDate, formatDateTime, priceLabel } from '../../utils/format'
import { EmptyState, StatusBadge } from '../../components/ui'

const PAGE_SIZE = 10

function Thumb({ url }: { url?: string }) {
  const { token } = theme.useToken()
  return url ? (
    <img src={url} alt="" style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 8 }} />
  ) : (
    <Flex
      align="center"
      justify="center"
      style={{ width: 56, height: 56, borderRadius: 8, background: token.colorPrimaryBg }}
    >
      <PictureOutlined />
    </Flex>
  )
}

/** Tab "Của tôi": bài mình đăng (kèm số đặt giữ đang chờ) và các món mình đã đặt giữ. */
export default function MyMarketTab() {
  const navigate = useNavigate()
  const [view, setView] = useState<'listings' | 'reservations'>('listings')
  const [page, setPage] = useState(1)

  const listings = useQuery({
    queryKey: ['market-my', 'listings', page],
    enabled: view === 'listings',
    placeholderData: keepPreviousData,
    queryFn: async () =>
      (await api.get<Paged<ListingRow>>('/market/my/listings', { params: { page, pageSize: PAGE_SIZE } })).data,
  })
  const reservations = useQuery({
    queryKey: ['market-my', 'reservations', page],
    enabled: view === 'reservations',
    placeholderData: keepPreviousData,
    queryFn: async () =>
      (await api.get<Paged<MyReservationRow>>('/market/my/reservations', { params: { page, pageSize: PAGE_SIZE } }))
        .data,
  })

  return (
    <Card styles={{ body: { padding: 16 } }}>
      <Segmented
        value={view}
        onChange={(v) => {
          setView(v as typeof view)
          setPage(1)
        }}
        options={[
          { value: 'listings', label: 'Bài tôi đăng' },
          { value: 'reservations', label: 'Tôi đặt giữ' },
        ]}
        style={{ marginBottom: 12 }}
      />
      {view === 'listings' ? (
        <List
          loading={listings.isLoading}
          dataSource={listings.data?.items}
          locale={{ emptyText: <EmptyState compact title="Bạn chưa đăng bài nào" /> }}
          pagination={
            listings.data && listings.data.total > PAGE_SIZE
              ? {
                  current: page,
                  pageSize: PAGE_SIZE,
                  total: listings.data.total,
                  onChange: setPage,
                  showSizeChanger: false,
                }
              : false
          }
          renderItem={(l) => (
            <List.Item style={{ cursor: 'pointer' }} onClick={() => navigate(`/market/${l.id}`)}>
              <Flex gap={12} align="center" style={{ width: '100%', minWidth: 0 }}>
                <Thumb url={l.cover?.url} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <Typography.Text strong ellipsis style={{ display: 'block' }}>
                    {l.title}
                  </Typography.Text>
                  <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                    {priceLabel(l.price)} · còn {l.quantity} · đến {formatDate(l.expiresAt)}
                  </Typography.Text>
                </div>
                <Flex vertical align="flex-end" gap={4}>
                  <StatusBadge kind="listing" status={l.status} />
                  {!!l.pendingCount && (
                    <Badge count={l.pendingCount} title="Đặt giữ chờ xác nhận" color="var(--color-warning)" />
                  )}
                </Flex>
              </Flex>
            </List.Item>
          )}
        />
      ) : (
        <List
          loading={reservations.isLoading}
          dataSource={reservations.data?.items}
          locale={{ emptyText: <EmptyState compact title="Bạn chưa đặt giữ món nào" /> }}
          pagination={
            reservations.data && reservations.data.total > PAGE_SIZE
              ? {
                  current: page,
                  pageSize: PAGE_SIZE,
                  total: reservations.data.total,
                  onChange: setPage,
                  showSizeChanger: false,
                }
              : false
          }
          renderItem={(r) => (
            <List.Item style={{ cursor: 'pointer' }} onClick={() => navigate(`/market/${r.listing.id}`)}>
              <Flex gap={12} align="center" style={{ width: '100%', minWidth: 0 }}>
                <Thumb url={r.listing.cover?.url} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <Typography.Text strong ellipsis style={{ display: 'block' }}>
                    {r.listing.title}
                  </Typography.Text>
                  <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                    Số lượng {r.quantity} · {r.listing.seller.fullName} · {formatDateTime(r.createdAt)}
                  </Typography.Text>
                </div>
                <StatusBadge kind="reservation" status={r.status} />
              </Flex>
            </List.Item>
          )}
        />
      )}
    </Card>
  )
}
