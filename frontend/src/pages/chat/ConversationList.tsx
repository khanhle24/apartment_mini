import { Badge, Button, Flex, List, Skeleton, Typography, theme } from 'antd'
import { EditOutlined, MessageOutlined, TeamOutlined, UserOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import type { ChatConversation } from '../../types'
import { EmptyState } from '../../components/ui'

interface Props {
  items: ChatConversation[] | undefined
  loading: boolean
  selectedId: number | null
  onSelect: (id: number) => void
  onNew: () => void
}

/** Hôm nay → giờ; ngày khác → DD/MM */
const shortTime = (iso: string) => {
  const d = dayjs(iso)
  return d.isSame(dayjs(), 'day') ? d.format('HH:mm') : d.format('DD/MM')
}

export default function ConversationList({ items, loading, selectedId, onSelect, onNew }: Props) {
  const { token } = theme.useToken()
  return (
    <Flex vertical style={{ height: '100%', background: token.colorBgContainer }}>
      <Flex
        align="center"
        justify="space-between"
        style={{ padding: '12px 16px', borderBottom: `1px solid ${token.colorBorderSecondary}` }}
      >
        <Typography.Title level={4} style={{ margin: 0 }}>
          Tin nhắn
        </Typography.Title>
        <Button type="primary" icon={<EditOutlined />} onClick={onNew}>
          Nhắn riêng
        </Button>
      </Flex>
      <div style={{ flex: 1, overflowY: 'auto' }}>
        {loading && !items ? (
          <Skeleton active style={{ padding: 16 }} />
        ) : (
          <List
            dataSource={items}
            locale={{
              emptyText: (
                <EmptyState
                  compact
                  title="Chưa có cuộc trò chuyện"
                  description="Nhắn riêng cho hàng xóm hoặc quản lý bằng nút Nhắn riêng."
                />
              ),
            }}
            renderItem={(c) => {
              const active = c.id === selectedId
              return (
                <List.Item
                  role="button"
                  tabIndex={0}
                  aria-current={active}
                  onClick={() => onSelect(c.id)}
                  onKeyDown={(e) => e.key === 'Enter' && onSelect(c.id)}
                  style={{
                    cursor: 'pointer',
                    padding: '12px 16px',
                    background: active ? token.colorPrimaryBg : undefined,
                    borderBlockEnd: `1px solid ${token.colorBorderSecondary}`,
                  }}
                >
                  <Flex gap={12} align="center" style={{ width: '100%', minWidth: 0 }}>
                    <span className="stat-icon" style={{ width: 40, height: 40, fontSize: 18 }}>
                      {c.type === 'BUILDING' ? <TeamOutlined /> : <UserOutlined />}
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <Flex justify="space-between" gap={8}>
                        <Typography.Text strong ellipsis style={{ flex: 1 }}>
                          {c.title}
                        </Typography.Text>
                        {c.last && (
                          <Typography.Text type="secondary" style={{ fontSize: 12, flex: 'none' }}>
                            {shortTime(c.last.createdAt)}
                          </Typography.Text>
                        )}
                      </Flex>
                      <Flex justify="space-between" gap={8} align="center">
                        <Typography.Text type="secondary" ellipsis style={{ flex: 1, fontSize: 13 }}>
                          {c.last
                            ? (c.last.body ?? 'Tin nhắn không còn hiển thị')
                            : (c.subtitle ?? (c.type === 'BUILDING' ? 'Mọi người trong tòa' : 'Chưa có tin nhắn'))}
                        </Typography.Text>
                        {c.unread > 0 && <Badge count={c.unread} overflowCount={99} />}
                      </Flex>
                      {c.subtitle && c.last && (
                        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                          {c.subtitle}
                        </Typography.Text>
                      )}
                    </div>
                  </Flex>
                </List.Item>
              )
            }}
          />
        )}
      </div>
      <Flex
        align="center"
        gap={6}
        style={{ padding: '8px 16px', borderTop: `1px solid ${token.colorBorderSecondary}` }}
      >
        <MessageOutlined style={{ color: token.colorTextSecondary }} />
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          Tin nhắn không thay thế thông báo chính thức của quản lý.
        </Typography.Text>
      </Flex>
    </Flex>
  )
}
