import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Badge, Button, Checkbox, Col, Flex, Input, Pagination, Row, Select, Skeleton, Tabs } from 'antd'
import { PlusOutlined, ShopOutlined } from '@ant-design/icons'
import { api } from '../../api/client'
import { useAuth } from '../../auth/AuthContext'
import { useCurrentBuilding } from '../../building/CurrentBuilding'
import { EmptyState, PageHeader } from '../../components/ui'
import {
  LISTING_CATEGORY,
  LISTING_STATUS,
  type ListingCategory,
  type ListingReportRow,
  type ListingRow,
  type ListingStatus,
  type Paged,
} from '../../types'
import ListingCard from './ListingCard'
import MyMarketTab from './MyMarketTab'
import ReportsTab from './ReportsTab'

const PAGE_SIZE = 12

/** Chợ chung cư: lưới bài đăng của tòa, tab Pass đồ, "Của tôi" (người thuê), hàng chờ báo cáo (quản lý). */
export default function MarketPage() {
  const navigate = useNavigate()
  const { profile } = useAuth()
  const { buildingId, setBuildingId } = useCurrentBuilding()
  const [params, setParams] = useSearchParams()
  const isTenant = profile?.user.role === 'TENANT'
  const isAdmin = profile?.user.role === 'ADMIN'
  // Tab lấy từ địa chỉ: chỉ nhận các tab của đúng vai trò, còn lại về "Tất cả"
  const allowedTabs = isTenant ? ['all', 'moveout', 'mine'] : ['all', 'moveout', 'reports']
  const requestedTab = params.get('tab') ?? 'all'
  const tab = allowedTabs.includes(requestedTab) ? requestedTab : 'all'
  const [page, setPage] = useState(1)
  const [category, setCategory] = useState<ListingCategory | undefined>()
  const [q, setQ] = useState('')
  const [free, setFree] = useState(false)
  const [status, setStatus] = useState<ListingStatus | undefined>()
  const scopeId = isTenant ? undefined : (buildingId ?? undefined)

  const browsing = tab === 'all' || tab === 'moveout'
  const { data, isLoading } = useQuery({
    queryKey: ['market-listings', scopeId ?? 'mine', tab, category, q, free, status, page],
    enabled: browsing && (isTenant || Boolean(buildingId)),
    placeholderData: keepPreviousData,
    queryFn: async () =>
      (
        await api.get<Paged<ListingRow>>('/market/listings', {
          params: {
            page,
            pageSize: PAGE_SIZE,
            buildingId: scopeId,
            tab,
            category,
            q: q.trim() || undefined,
            free: free ? 1 : 0,
            status,
          },
        })
      ).data,
  })

  const openReports = useQuery({
    queryKey: ['market-reports', scopeId, 'OPEN', 'count'],
    enabled: !isTenant && Boolean(buildingId),
    queryFn: async () =>
      (
        await api.get<Paged<ListingReportRow>>('/market/reports', {
          params: { buildingId: scopeId, status: 'OPEN', pageSize: 1 },
        })
      ).data.total,
  })

  const changeTab = (key: string) => {
    setParams(key === 'all' ? {} : { tab: key }, { replace: true })
    setPage(1)
  }

  const items = [
    { key: 'all', label: 'Tất cả' },
    { key: 'moveout', label: 'Pass đồ' },
    ...(isTenant ? [{ key: 'mine', label: 'Của tôi' }] : []),
    ...(!isTenant
      ? [
          {
            key: 'reports',
            label: (
              <Badge count={openReports.data ?? 0} size="small" offset={[10, -2]}>
                Báo cáo
              </Badge>
            ),
          },
        ]
      : []),
  ]

  return (
    <div className="page">
      <PageHeader
        title="Chợ chung cư"
        description={
          isTenant
            ? 'Mua bán, pass lại đồ dùng với mọi người trong tòa. Giao nhận và trả tiền trực tiếp.'
            : 'Xem bài đăng của tòa, xử lý báo cáo và gỡ bài vi phạm.'
        }
        extra={
          isTenant && (
            <Button type="primary" size="large" icon={<PlusOutlined />} onClick={() => navigate('/market/new')}>
              Đăng bán
            </Button>
          )
        }
      />

      {isAdmin && (profile?.buildings.length ?? 0) > 1 && (
        <Select
          aria-label="Chọn tòa"
          value={buildingId ?? undefined}
          onChange={(v) => {
            setBuildingId(v)
            setPage(1)
          }}
          options={profile?.buildings.map((b) => ({ value: b.id, label: b.name }))}
          style={{ minWidth: 220, marginBottom: 12 }}
        />
      )}

      <Tabs activeKey={tab} onChange={changeTab} items={items} />

      {tab === 'mine' && isTenant && <MyMarketTab />}
      {tab === 'reports' && !isTenant && <ReportsTab buildingId={scopeId} />}

      {browsing && (
        <>
          <Flex gap={8} wrap align="center" style={{ marginBottom: 16 }}>
            <Input.Search
              allowClear
              placeholder="Tìm theo tiêu đề"
              onSearch={(v) => {
                setQ(v)
                setPage(1)
              }}
              style={{ flex: 1, minWidth: 200 }}
            />
            <Select
              allowClear
              placeholder="Danh mục"
              value={category}
              onChange={(v) => {
                setCategory(v)
                setPage(1)
              }}
              options={(Object.keys(LISTING_CATEGORY) as ListingCategory[]).map((c) => ({
                value: c,
                label: LISTING_CATEGORY[c],
              }))}
              style={{ minWidth: 150 }}
            />
            {!isTenant && (
              <Select
                allowClear
                placeholder="Mọi trạng thái bán"
                value={status}
                onChange={(v) => {
                  setStatus(v)
                  setPage(1)
                }}
                options={(Object.keys(LISTING_STATUS) as ListingStatus[]).map((s) => ({
                  value: s,
                  label: LISTING_STATUS[s].label,
                }))}
                style={{ minWidth: 170 }}
              />
            )}
            <Checkbox
              checked={free}
              onChange={(e) => {
                setFree(e.target.checked)
                setPage(1)
              }}
            >
              Miễn phí
            </Checkbox>
          </Flex>

          {isLoading && !data ? (
            <Skeleton active paragraph={{ rows: 6 }} />
          ) : data && data.items.length ? (
            <>
              <Row gutter={[12, 12]}>
                {data.items.map((l) => (
                  <Col key={l.id} xs={12} md={8} lg={6}>
                    <ListingCard listing={l} onOpen={() => navigate(`/market/${l.id}`)} />
                  </Col>
                ))}
              </Row>
              {data.total > PAGE_SIZE && (
                <Flex justify="center" style={{ marginTop: 16 }}>
                  <Pagination
                    current={page}
                    pageSize={PAGE_SIZE}
                    total={data.total}
                    onChange={setPage}
                    showSizeChanger={false}
                  />
                </Flex>
              )}
            </>
          ) : (
            <EmptyState
              icon={<ShopOutlined />}
              title={
                tab === 'moveout'
                  ? 'Chưa có ai pass đồ'
                  : q || category || free
                    ? 'Không có bài nào khớp bộ lọc'
                    : 'Chợ đang trống'
              }
              description={
                tab === 'moveout'
                  ? 'Đồ của người sắp chuyển đi sẽ hiện ở đây.'
                  : q || category || free
                    ? 'Thử bỏ bớt bộ lọc hoặc tìm từ khác.'
                    : 'Đồ không dùng nữa? Đăng bán hoặc pass lại cho hàng xóm.'
              }
              action={
                isTenant &&
                tab !== 'moveout' &&
                !(q || category || free) && (
                  <Button type="primary" onClick={() => navigate('/market/new')}>
                    Đăng bán
                  </Button>
                )
              }
            />
          )}
        </>
      )}
    </div>
  )
}
