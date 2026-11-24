import { useNavigate } from 'react-router-dom'
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Button, Card, Flex, List, Typography, theme } from 'antd'
import { BellOutlined, CheckOutlined } from '@ant-design/icons'
import { api } from '../api/client'
import { EmptyState, PageHeader } from '../components/ui'
import PushCard from '../components/PushCard'
import type { AppNotification, Paged } from '../types'
import { formatDateTime } from '../utils/format'

const PAGE_SIZE = 20

/** Thông báo của tôi: mới nhất trước, chưa đọc có chấm xanh. Bấm vào để đánh dấu đã đọc và mở nội dung liên quan. */
export default function NotificationsPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { token } = theme.useToken()

  const { data, isLoading, hasNextPage, fetchNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ['notifications'],
    initialPageParam: 1,
    queryFn: async ({ pageParam }) =>
      (await api.get<Paged<AppNotification>>('/notifications', { params: { page: pageParam, pageSize: PAGE_SIZE } }))
        .data,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
  })

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['notifications'] })
    queryClient.invalidateQueries({ queryKey: ['unread-count'] })
  }
  const markRead = useMutation({
    mutationFn: (id: number) => api.post(`/notifications/${id}/read`),
    onSuccess: refresh,
  })
  const markAll = useMutation({ mutationFn: () => api.post('/notifications/read-all'), onSuccess: refresh })

  const items = data?.pages.flatMap((p) => p.items) ?? []
  const unread = items.some((n) => !n.readAt)

  const open = (n: AppNotification) => {
    if (!n.readAt) markRead.mutate(n.id)
    if (n.link) navigate(n.link)
  }

  return (
    <div className="page page--narrow">
      <PageHeader
        title="Thông báo"
        description="Hóa đơn, thanh toán và thông báo chung của tòa."
        extra={
          unread && (
            <Button icon={<CheckOutlined />} loading={markAll.isPending} onClick={() => markAll.mutate()}>
              Đánh dấu đã đọc hết
            </Button>
          )
        }
      />
      <PushCard />
      <Card styles={{ body: { padding: 0 } }}>
        <List
          loading={isLoading}
          dataSource={items}
          locale={{
            emptyText: (
              <EmptyState
                icon={<BellOutlined />}
                title="Chưa có thông báo nào"
                description="Hóa đơn, thanh toán và thông báo chung của tòa sẽ hiện ở đây."
              />
            ),
          }}
          loadMore={
            hasNextPage && (
              <Flex justify="center" style={{ padding: 12 }}>
                <Button loading={isFetchingNextPage} onClick={() => fetchNextPage()}>
                  Xem thêm
                </Button>
              </Flex>
            )
          }
          renderItem={(n) => (
            <List.Item
              style={{ paddingInline: 16, cursor: n.link || !n.readAt ? 'pointer' : 'default' }}
              onClick={() => open(n)}
            >
              <Flex gap={12} align="flex-start" style={{ width: '100%' }}>
                <span
                  aria-label={n.readAt ? undefined : 'Chưa đọc'}
                  style={{
                    flex: 'none',
                    width: 8,
                    height: 8,
                    marginTop: 8,
                    borderRadius: '50%',
                    background: n.readAt ? 'transparent' : token.colorPrimary,
                  }}
                />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <Typography.Text strong={!n.readAt}>{n.title}</Typography.Text>
                  {n.body && (
                    <div>
                      <Typography.Text type="secondary">{n.body}</Typography.Text>
                    </div>
                  )}
                  <div>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      {formatDateTime(n.createdAt)}
                    </Typography.Text>
                  </div>
                </div>
              </Flex>
            </List.Item>
          )}
        />
      </Card>
    </div>
  )
}
