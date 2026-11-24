import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Button, Card, Flex, Input, List, Segmented, Select, Space, Typography } from 'antd'
import { CommentOutlined, PaperClipOutlined, PlusOutlined, StarFilled, ToolOutlined } from '@ant-design/icons'
import { api } from '../../api/client'
import { useAuth } from '../../auth/AuthContext'
import { useCurrentBuilding } from '../../building/CurrentBuilding'
import { EmptyState, PageHeader, StatusBadge, ToneBadge, UrgentBadge } from '../../components/ui'
import {
  TICKET_CATEGORY,
  TICKET_STATUS,
  type TicketCategory,
  type TicketList,
  type TicketRow,
  type TicketStatus,
} from '../../types'
import { formatDateTime } from '../../utils/format'

const PAGE_SIZE = 15

/** Phiếu hỗ trợ: người thuê xem phiếu của phòng mình và gửi phiếu mới; quản lý xử lý phiếu của tòa. */
export default function TicketsPage() {
  const navigate = useNavigate()
  const { profile } = useAuth()
  const { buildingId } = useCurrentBuilding()
  const isStaff = profile?.user.role !== 'TENANT'
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState<TicketStatus | 'ALL'>('ALL')
  const [category, setCategory] = useState<TicketCategory | undefined>()
  const [q, setQ] = useState('')

  const { data, isLoading } = useQuery({
    queryKey: ['tickets', isStaff ? buildingId : 'mine', status, category, q, page],
    enabled: !isStaff || Boolean(buildingId),
    placeholderData: keepPreviousData,
    queryFn: async () =>
      (
        await api.get<TicketList>('/tickets', {
          params: {
            page,
            pageSize: PAGE_SIZE,
            ...(isStaff && { buildingId }),
            ...(status !== 'ALL' && { status }),
            ...(category && { category }),
            ...(q.trim() && { q: q.trim() }),
          },
        })
      ).data,
  })

  const summary = data?.summary
  const open = (t: TicketRow) => navigate(`/tickets/${t.id}`)

  return (
    <div className="page">
      <PageHeader
        title="Yêu cầu hỗ trợ"
        description={
          isStaff
            ? 'Tiếp nhận và xử lý yêu cầu của người thuê. Phiếu gấp luôn nằm trên cùng.'
            : 'Báo sự cố trong phòng (điện, nước, thiết bị, internet...) và theo dõi tiến độ xử lý.'
        }
        extra={
          !isStaff && (
            <Button type="primary" size="large" icon={<PlusOutlined />} onClick={() => navigate('/tickets/new')}>
              Gửi yêu cầu
            </Button>
          )
        }
      />

      <Space direction="vertical" size={12} style={{ width: '100%', marginBottom: 16 }}>
        <Segmented
          block
          value={status}
          onChange={(v) => {
            setStatus(v as TicketStatus | 'ALL')
            setPage(1)
          }}
          options={[
            { value: 'ALL', label: 'Tất cả' },
            ...(Object.keys(TICKET_STATUS) as TicketStatus[]).map((s) => ({
              value: s,
              label: `${TICKET_STATUS[s].label}${summary ? ` (${summary[s]})` : ''}`,
            })),
          ]}
          style={{ overflowX: 'auto' }}
        />
        {isStaff && (
          <Flex gap={8} wrap>
            <Select
              allowClear
              placeholder="Loại sự cố"
              value={category}
              onChange={(v) => {
                setCategory(v)
                setPage(1)
              }}
              options={(Object.keys(TICKET_CATEGORY) as TicketCategory[]).map((c) => ({
                value: c,
                label: TICKET_CATEGORY[c],
              }))}
              style={{ minWidth: 150 }}
            />
            <Input.Search
              allowClear
              placeholder="Tìm tiêu đề hoặc mã phòng"
              onSearch={(v) => {
                setQ(v)
                setPage(1)
              }}
              style={{ flex: 1, minWidth: 200 }}
            />
          </Flex>
        )}
      </Space>

      <List
        loading={isLoading}
        dataSource={data?.items}
        locale={{
          emptyText: (
            <EmptyState
              icon={<ToolOutlined />}
              title={isStaff ? 'Chưa có yêu cầu nào' : 'Bạn chưa gửi yêu cầu nào'}
              description={
                isStaff
                  ? 'Yêu cầu người thuê gửi sẽ hiện ở đây.'
                  : 'Hỏng điện, nước, thiết bị trong phòng? Gửi yêu cầu kèm ảnh để quản lý xử lý.'
              }
            />
          ),
        }}
        pagination={
          data && data.total > PAGE_SIZE
            ? { current: page, pageSize: PAGE_SIZE, total: data.total, onChange: setPage, showSizeChanger: false }
            : false
        }
        renderItem={(t) => (
          <List.Item style={{ padding: 0, border: 'none', marginBottom: 12 }}>
            <Card hoverable style={{ width: '100%' }} styles={{ body: { padding: 16 } }} onClick={() => open(t)}>
              <Flex justify="space-between" align="flex-start" gap={12}>
                <div style={{ minWidth: 0 }}>
                  <Space size={6} wrap style={{ marginBottom: 4 }}>
                    {t.priority === 'URGENT' && <UrgentBadge />}
                    <StatusBadge kind="ticket" status={t.status} />
                    <ToneBadge tone="neutral" variant="outline">
                      {TICKET_CATEGORY[t.category]}
                    </ToneBadge>
                  </Space>
                  <div>
                    <Typography.Text strong style={{ fontSize: 16 }}>
                      {t.title}
                    </Typography.Text>
                  </div>
                  <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                    {isStaff ? `Phòng ${t.room.code} · ${t.createdBy.fullName} · ` : ''}
                    {formatDateTime(t.createdAt)}
                  </Typography.Text>
                </div>
                <Space size={12} style={{ flex: 'none', color: 'var(--color-text-secondary)' }}>
                  {t.mediaCount > 0 && (
                    <span>
                      <PaperClipOutlined /> {t.mediaCount}
                    </span>
                  )}
                  {t.commentCount > 0 && (
                    <span>
                      <CommentOutlined /> {t.commentCount}
                    </span>
                  )}
                  {t.rating && (
                    <span>
                      <StarFilled style={{ color: 'var(--color-warning)' }} aria-label="Đánh giá" /> {t.rating}
                    </span>
                  )}
                </Space>
              </Flex>
            </Card>
          </List.Item>
        )}
      />
    </div>
  )
}
