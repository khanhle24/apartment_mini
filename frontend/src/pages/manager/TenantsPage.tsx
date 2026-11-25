import { useDeferredValue, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Button, Card, Flex, Input, Segmented, Space, Typography } from 'antd'
import { FileExcelOutlined, PlusOutlined, RightOutlined, SearchOutlined, TeamOutlined } from '@ant-design/icons'
import { api } from '../../api/client'
import { useCurrentBuilding } from '../../building/CurrentBuilding'
import { EmptyState, PageHeader, StatusBadge, ToneBadge } from '../../components/ui'
import { ResponsiveTable } from '../../components/ui'
import { type Contract, type Paged } from '../../types'
import { formatDate, formatMoney } from '../../utils/format'

type Filter = 'ACTIVE' | 'ENDED'

const PAGE_SIZE = 20

/** Quản lý: danh sách hợp đồng (đang hiệu lực / đã kết thúc), tìm theo phòng, tên, SĐT. */
export default function TenantsPage() {
  const navigate = useNavigate()
  const { buildingId } = useCurrentBuilding()
  const [status, setStatus] = useState<Filter>('ACTIVE')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  // Không gọi API theo từng phím gõ
  const search = useDeferredValue(q.trim())

  const { data, isLoading } = useQuery({
    queryKey: ['contracts', buildingId, status, search, page],
    enabled: Boolean(buildingId),
    placeholderData: keepPreviousData,
    queryFn: async () =>
      (
        await api.get<Paged<Contract>>('/contracts', {
          params: { buildingId, status, q: search || undefined, page, pageSize: PAGE_SIZE },
        })
      ).data,
  })

  const people = (c: Contract) => c.members.filter((m) => m.status !== 'LEFT')
  const leaving = (c: Contract) => c.members.filter((m) => m.status === 'LEAVING').length
  const open = (c: Contract) => navigate(`/tenants/${c.id}`)

  return (
    <div className="page">
      <PageHeader
        title="Người thuê"
        description="Mỗi phòng đang thuê có một hợp đồng. Bấm vào hợp đồng để thêm người, báo chuyển đi, bàn giao."
        extra={
          <Space wrap>
            <Button icon={<FileExcelOutlined />} onClick={() => navigate('/tenants/import')}>
              Nhập từ Excel
            </Button>
            <Button type="primary" icon={<PlusOutlined />} onClick={() => navigate('/tenants/new')}>
              Tạo hợp đồng
            </Button>
          </Space>
        }
      />

      <Flex gap={12} wrap style={{ marginBottom: 16 }}>
        <Segmented<Filter>
          value={status}
          onChange={(value) => {
            setStatus(value)
            setPage(1)
          }}
          options={[
            { value: 'ACTIVE', label: 'Đang thuê' },
            { value: 'ENDED', label: 'Đã kết thúc' },
          ]}
        />
        <Input
          allowClear
          prefix={<SearchOutlined aria-hidden />}
          placeholder="Tìm phòng, tên hoặc SĐT"
          aria-label="Tìm hợp đồng"
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            setPage(1)
          }}
          style={{ flex: '1 1 220px', maxWidth: 360 }}
        />
      </Flex>

      {data?.total === 0 && !q ? (
        <Card>
          <EmptyState
            icon={<TeamOutlined />}
            title={status === 'ACTIVE' ? 'Chưa có hợp đồng nào đang hiệu lực' : 'Chưa có hợp đồng nào kết thúc'}
            description={status === 'ACTIVE' ? 'Tạo hợp đồng để thêm người thuê vào phòng.' : undefined}
            action={
              status === 'ACTIVE' && (
                <Button type="primary" icon={<PlusOutlined />} onClick={() => navigate('/tenants/new')}>
                  Tạo hợp đồng
                </Button>
              )
            }
          />
        </Card>
      ) : (
        <ResponsiveTable<Contract>
          rowKey="id"
          data={data?.items}
          loading={isLoading}
          pagination={
            data && data.total > PAGE_SIZE
              ? { current: page, pageSize: PAGE_SIZE, total: data.total, onChange: setPage, showSizeChanger: false }
              : false
          }
          emptyText="Không tìm thấy hợp đồng phù hợp"
          columns={[
            { title: 'Phòng', render: (_, c) => <Typography.Text strong>{c.room.code}</Typography.Text> },
            {
              title: 'Người đại diện',
              render: (_, c) => (
                <Space size={4} wrap>
                  {c.representative.fullName}
                  {leaving(c) > 0 && <ToneBadge tone="warning">{leaving(c)} sắp chuyển đi</ToneBadge>}
                </Space>
              ),
            },
            { title: 'Số người', align: 'right', render: (_, c) => people(c).length },
            { title: 'Giá phòng', align: 'right', render: (_, c) => formatMoney(c.rent) },
            { title: 'Bắt đầu', render: (_, c) => formatDate(c.startDate) },
            {
              title: 'Tiền cọc',
              render: (_, c) =>
                c.deposit ? (
                  <Space size={6} wrap>
                    <span className="ui-num">{formatMoney(c.deposit.amount)}</span>
                    <StatusBadge kind="deposit" status={c.deposit.status} />
                  </Space>
                ) : (
                  '—'
                ),
            },
            {
              title: '',
              align: 'right',
              render: (_, c) => (
                <Button
                  icon={<RightOutlined />}
                  onClick={() => open(c)}
                  aria-label={`Mở hợp đồng phòng ${c.room.code}`}
                >
                  Chi tiết
                </Button>
              ),
            },
          ]}
          renderCard={(c) => (
            <Space direction="vertical" size={6} style={{ width: '100%' }}>
              <Flex justify="space-between" align="center">
                <Typography.Text strong style={{ fontSize: 17 }}>
                  Phòng {c.room.code}
                </Typography.Text>
                <Typography.Text>{formatMoney(c.rent)}</Typography.Text>
              </Flex>
              <Typography.Text>
                {c.representative.fullName} · {people(c).length} người
              </Typography.Text>
              {leaving(c) > 0 && <ToneBadge tone="warning">{leaving(c)} người sắp chuyển đi</ToneBadge>}
              <Button block onClick={() => open(c)}>
                Xem chi tiết
              </Button>
            </Space>
          )}
        />
      )}
    </div>
  )
}
