import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { App, Button, Card, Empty, Flex, Input, List, Modal, Popconfirm, Segmented, Tag, Typography } from 'antd'
import { api, errorMessage } from '../../api/client'
import { LISTING_STATUS, type ListingReportRow, type Paged } from '../../types'
import { formatDateTime } from '../../utils/format'

const PAGE_SIZE = 10
const STATE = {
  OPEN: { label: 'Chờ xử lý', color: 'orange' },
  RESOLVED: { label: 'Đã gỡ bài', color: 'red' },
  DISMISSED: { label: 'Đã bỏ qua', color: 'default' },
} as const

/** Hàng chờ báo cáo bài đăng của tòa: bỏ qua hoặc gỡ bài (bắt buộc ghi lý do). */
export default function ReportsTab({ buildingId }: { buildingId?: number }) {
  const { message } = App.useApp()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [status, setStatus] = useState<ListingReportRow['status']>('OPEN')
  const [page, setPage] = useState(1)
  const [removing, setRemoving] = useState<ListingReportRow | null>(null)
  const [reason, setReason] = useState('')

  const { data, isLoading } = useQuery({
    queryKey: ['market-reports', buildingId, status, page],
    enabled: Boolean(buildingId),
    placeholderData: keepPreviousData,
    queryFn: async () =>
      (
        await api.get<Paged<ListingReportRow>>('/market/reports', {
          params: { buildingId, status, page, pageSize: PAGE_SIZE },
        })
      ).data,
  })

  const resolve = useMutation({
    mutationFn: async (v: { id: number; action: 'remove' | 'dismiss'; reason?: string }) =>
      (await api.post(`/market/reports/${v.id}/resolve`, { action: v.action, reason: v.reason })).data,
    onSuccess: (_d, v) => {
      message.success(v.action === 'remove' ? 'Đã gỡ bài' : 'Đã bỏ qua báo cáo')
      setRemoving(null)
      setReason('')
      queryClient.invalidateQueries({ queryKey: ['market-reports'] })
      queryClient.invalidateQueries({ queryKey: ['market-listings'] })
      queryClient.invalidateQueries({ queryKey: ['market-listing'] })
    },
    onError: (err) => message.error(errorMessage(err)),
  })

  return (
    <Card styles={{ body: { padding: 16 } }}>
      <Segmented
        value={status}
        onChange={(v) => {
          setStatus(v as typeof status)
          setPage(1)
        }}
        options={(Object.keys(STATE) as (keyof typeof STATE)[]).map((s) => ({ value: s, label: STATE[s].label }))}
        style={{ marginBottom: 12 }}
      />
      <List
        loading={isLoading}
        dataSource={data?.items}
        locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có báo cáo nào" /> }}
        pagination={
          data && data.total > PAGE_SIZE
            ? { current: page, pageSize: PAGE_SIZE, total: data.total, onChange: setPage, showSizeChanger: false }
            : false
        }
        renderItem={(r) => (
          <List.Item
            actions={
              r.status === 'OPEN'
                ? [
                    <Popconfirm
                      key="dismiss"
                      title="Bỏ qua báo cáo này?"
                      okText="Bỏ qua"
                      cancelText="Không"
                      onConfirm={() => resolve.mutate({ id: r.id, action: 'dismiss' })}
                    >
                      <Button size="small">Bỏ qua</Button>
                    </Popconfirm>,
                    <Button key="remove" size="small" danger onClick={() => setRemoving(r)}>
                      Gỡ bài
                    </Button>,
                  ]
                : []
            }
          >
            <List.Item.Meta
              title={
                <Flex gap={8} wrap align="center">
                  <Typography.Link onClick={() => navigate(`/market/${r.listing.id}`)}>
                    {r.listing.title}
                  </Typography.Link>
                  <Tag color={LISTING_STATUS[r.listing.status].color}>{LISTING_STATUS[r.listing.status].label}</Tag>
                </Flex>
              }
              description={
                <>
                  <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{r.reason}</div>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {r.reporter.fullName} báo cáo bài của {r.listing.seller.fullName} · {formatDateTime(r.createdAt)}
                  </Typography.Text>
                </>
              }
            />
          </List.Item>
        )}
      />

      <Modal
        open={Boolean(removing)}
        title="Gỡ bài vi phạm"
        okText="Gỡ bài"
        okButtonProps={{ danger: true, disabled: reason.trim().length < 3 }}
        cancelText="Hủy"
        confirmLoading={resolve.isPending}
        onCancel={() => setRemoving(null)}
        onOk={() => removing && resolve.mutate({ id: removing.id, action: 'remove', reason: reason.trim() })}
      >
        <Typography.Paragraph type="secondary">
          Bài &quot;{removing?.listing.title}&quot; sẽ bị gỡ và người bán nhận được lý do này.
        </Typography.Paragraph>
        <Input.TextArea
          rows={3}
          maxLength={300}
          showCount
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Lý do gỡ bài"
        />
      </Modal>
    </Card>
  )
}
