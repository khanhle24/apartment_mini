import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Alert, App, Button, Dropdown, Flex, Grid, Input, Popconfirm, Skeleton, Tag, Typography, theme } from 'antd'
import { ArrowLeftOutlined, EyeInvisibleOutlined, MoreOutlined, SendOutlined, StopOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import { api, errorMessage } from '../../api/client'
import { useAuth } from '../../auth/AuthContext'
import { useCurrentBuilding } from '../../building/CurrentBuilding'
import type { ChatConversation, ChatMessage } from '../../types'
import { addMessageToCache, scheduleChatListRefresh } from './chatCache'

interface Props {
  conversation: ChatConversation
  onBack: () => void
  showBack: boolean
}

interface Page {
  items: ChatMessage[]
  hasMore: boolean
}

const MAX_LENGTH = 2000

/** Một cuộc trò chuyện: tin cũ tải thêm khi bấm, tin mới đến realtime, gửi bằng Enter (máy tính) hoặc nút Gửi. */
export default function ChatThread({ conversation, onBack, showBack }: Props) {
  const { message, modal } = App.useApp()
  const { profile } = useAuth()
  const { buildingId: currentBuildingId } = useCurrentBuilding()
  const { token } = theme.useToken()
  const screens = Grid.useBreakpoint()
  const queryClient = useQueryClient()
  const id = conversation.id
  const me = profile?.user.id
  const isStaff = profile?.user.role === 'MANAGER'
  const buildingId = isStaff ? (currentBuildingId ?? undefined) : undefined
  const [text, setText] = useState('')

  const listRef = useRef<HTMLDivElement>(null)
  const stickToBottom = useRef(true)
  const heightBeforeOlder = useRef<number | null>(null)
  const lastReadSent = useRef(0)

  const { data, isLoading, hasNextPage, isFetchingNextPage, fetchNextPage } = useInfiniteQuery({
    queryKey: ['chat-messages', id],
    initialPageParam: undefined as number | undefined,
    queryFn: async ({ pageParam }) =>
      (await api.get<Page>(`/chat/conversations/${id}/messages`, { params: { before: pageParam } })).data,
    getNextPageParam: (last) => (last.hasMore ? last.items.at(-1)?.id : undefined),
  })

  // Máy chủ trả mới nhất trước; hiển thị cũ nhất ở trên
  const messages = useMemo(() => (data ? data.pages.flatMap((p) => p.items).reverse() : []), [data])
  const latest = messages.at(-1)

  const send = useMutation({
    mutationFn: async (body: string) =>
      (await api.post<ChatMessage>(`/chat/conversations/${id}/messages`, { body })).data,
    onSuccess: (sent) => {
      setText('')
      stickToBottom.current = true
      addMessageToCache(queryClient, sent) // không gọi lại máy chủ
      scheduleChatListRefresh(queryClient)
    },
    onError: (err) => message.error(errorMessage(err)),
  })

  const setHidden = useMutation({
    mutationFn: async (v: { messageId: number; hidden: boolean }) =>
      (await api.request({ url: `/chat/messages/${v.messageId}/hide`, method: v.hidden ? 'POST' : 'DELETE' })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['chat-messages', id] }),
    onError: (err) => message.error(errorMessage(err)),
  })

  // Chặn / bỏ chặn người đang nhắn riêng (không chặn được quản lý)
  const setBlocked = useMutation({
    mutationFn: async (blocked: boolean) =>
      blocked
        ? (await api.post('/chat/blocks', { userId: conversation.otherUserId, buildingId })).data
        : (await api.delete(`/chat/blocks/${conversation.otherUserId}`)).data,
    onSuccess: (_data, blocked) => {
      message.success(blocked ? 'Đã chặn. Người này không nhắn riêng cho bạn được nữa.' : 'Đã bỏ chặn')
      queryClient.invalidateQueries({ queryKey: ['chat-conversations'] })
    },
    onError: (err) => message.error(errorMessage(err)),
  })
  const confirmBlock = () =>
    modal.confirm({
      title: `Chặn ${conversation.title}?`,
      content: 'Người này sẽ không nhắn riêng cho bạn được nữa. Tin cũ vẫn còn. Bạn có thể bỏ chặn bất cứ lúc nào.',
      okText: 'Chặn',
      okButtonProps: { danger: true },
      cancelText: 'Hủy',
      onOk: () => setBlocked.mutateAsync(true).catch(() => undefined),
    })

  // Đang xem thì tin mới đến là đã đọc. Gộp các tin đến liền nhau thành một yêu cầu.
  useEffect(() => {
    const markRead = () => {
      if (!latest || latest.id <= lastReadSent.current || latest.senderId === me) return
      if (document.visibilityState !== 'visible') return
      lastReadSent.current = latest.id
      api
        .post(`/chat/conversations/${id}/read`)
        .then(() => scheduleChatListRefresh(queryClient))
        .catch(() => {
          lastReadSent.current = 0 // thử lại ở lần sau
        })
    }
    const timer = setTimeout(markRead, 600)
    // Tin đến lúc đang ở tab khác: đánh dấu đã đọc khi người dùng quay lại
    document.addEventListener('visibilitychange', markRead)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', markRead)
    }
  }, [latest, id, me, queryClient])

  // Đọc to tin mới đến cho người dùng trình đọc màn hình (chỉ tin mới, không đọc cả lịch sử)
  const [announcement, setAnnouncement] = useState('')
  const lastSeenId = useRef<number | null>(null)
  useEffect(() => {
    if (!latest) return
    if (lastSeenId.current != null && latest.id > lastSeenId.current && latest.senderId !== me) {
      setAnnouncement(`${latest.senderName}: ${latest.removed || latest.body == null ? 'tin nhắn mới' : latest.body}`)
    }
    lastSeenId.current = latest.id
  }, [latest, me])

  // Cuộn xuống tin mới nhất (nếu đang ở gần cuối). Tải tin cũ (số trang tăng lên) thì giữ nguyên vị trí đang đọc;
  // tin mới đến cùng lúc không làm lệch vì chỉ trang mới tải mới kích hoạt việc bù chiều cao.
  const pageCount = data?.pages.length ?? 0
  const previousPageCount = useRef(0)
  useLayoutEffect(() => {
    const el = listRef.current
    if (!el) return
    const olderLoaded = pageCount > previousPageCount.current && previousPageCount.current > 0
    previousPageCount.current = pageCount
    if (olderLoaded && heightBeforeOlder.current != null) {
      el.scrollTop += el.scrollHeight - heightBeforeOlder.current
      heightBeforeOlder.current = null
    } else if (stickToBottom.current) {
      el.scrollTop = el.scrollHeight
    }
  }, [messages, pageCount])

  const loadOlder = () => {
    heightBeforeOlder.current = listRef.current?.scrollHeight ?? null
    fetchNextPage().then((result) => {
      if (result.isError) heightBeforeOlder.current = null // tải lỗi: đừng để vị trí cũ ảnh hưởng lần sau
    })
  }

  const submit = () => {
    const body = text.trim()
    if (body && !send.isPending) send.mutate(body)
  }

  const isGroup = conversation.type === 'BUILDING'
  let lastDay = ''

  return (
    <Flex vertical style={{ height: '100%', background: token.colorBgLayout }}>
      <Flex
        align="center"
        gap={8}
        style={{
          padding: '10px 16px',
          background: token.colorBgContainer,
          borderBottom: `1px solid ${token.colorBorderSecondary}`,
        }}
      >
        {showBack && (
          <Button type="text" icon={<ArrowLeftOutlined />} aria-label="Quay lại danh sách" onClick={onBack} />
        )}
        <div style={{ minWidth: 0, flex: 1 }}>
          <Typography.Text strong ellipsis style={{ display: 'block', fontSize: 16 }}>
            {conversation.title}
          </Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {isGroup ? 'Người đang ở và quản lý của tòa' : (conversation.subtitle ?? 'Nhắn tin riêng')}
          </Typography.Text>
        </div>
        {!isGroup && conversation.otherRole === 'TENANT' && (
          <Dropdown
            trigger={['click']}
            menu={{
              items: [
                conversation.blockedByMe
                  ? { key: 'unblock', label: 'Bỏ chặn người này', onClick: () => setBlocked.mutate(false) }
                  : {
                      key: 'block',
                      label: 'Chặn người này',
                      icon: <StopOutlined />,
                      danger: true,
                      onClick: confirmBlock,
                    },
              ],
            }}
          >
            <Button type="text" icon={<MoreOutlined />} aria-label="Tùy chọn cuộc trò chuyện" />
          </Dropdown>
        )}
      </Flex>

      {/* Chỉ đọc to tin mới đến, không đọc lại cả lịch sử khi tải */}
      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>

      <div
        ref={listRef}
        role="region"
        aria-label="Tin nhắn"
        onScroll={(e) => {
          const el = e.currentTarget
          stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
        }}
        style={{ flex: 1, overflowY: 'auto', padding: '12px 12px 4px' }}
      >
        {isLoading ? (
          <Skeleton active paragraph={{ rows: 6 }} />
        ) : (
          <>
            {hasNextPage && (
              <Flex justify="center" style={{ marginBottom: 8 }}>
                <Button size="small" loading={isFetchingNextPage} onClick={loadOlder}>
                  Xem tin cũ hơn
                </Button>
              </Flex>
            )}
            {messages.length === 0 && (
              <Typography.Paragraph type="secondary" style={{ textAlign: 'center', marginTop: 32 }}>
                {isGroup ? 'Chưa có tin nhắn nào. Hãy chào mọi người!' : 'Hãy gửi tin nhắn đầu tiên.'}
              </Typography.Paragraph>
            )}
            {messages.map((m) => {
              const day = dayjs(m.createdAt).format('DD/MM/YYYY')
              const showDay = day !== lastDay
              lastDay = day
              const mine = m.senderId === me
              const placeholder = m.removed
                ? 'Tin nhắn đã bị xóa'
                : m.hidden && m.body == null
                  ? 'Tin nhắn đã bị quản lý ẩn'
                  : null
              return (
                <div key={m.id}>
                  {showDay && (
                    <Typography.Paragraph
                      type="secondary"
                      style={{ textAlign: 'center', fontSize: 12, margin: '8px 0' }}
                    >
                      {day === dayjs().format('DD/MM/YYYY') ? 'Hôm nay' : day}
                    </Typography.Paragraph>
                  )}
                  <Flex vertical align={mine ? 'flex-end' : 'flex-start'} style={{ marginBottom: 8 }}>
                    {isGroup && !mine && (
                      <Typography.Text type="secondary" style={{ fontSize: 12, marginInline: 8 }}>
                        {m.senderName}
                        {m.senderRole === 'MANAGER' ? ' · Quản lý' : m.senderRoom ? ` · Phòng ${m.senderRoom}` : ''}
                      </Typography.Text>
                    )}
                    <div
                      style={{
                        maxWidth: 'min(85%, 520px)',
                        padding: '8px 12px',
                        borderRadius: 14,
                        background: placeholder ? 'transparent' : mine ? token.colorPrimary : token.colorBgContainer,
                        color: placeholder
                          ? token.colorTextSecondary
                          : mine
                            ? token.colorTextLightSolid
                            : token.colorText,
                        border: placeholder
                          ? `1px dashed ${token.colorBorder}`
                          : mine
                            ? 'none'
                            : `1px solid ${token.colorBorderSecondary}`,
                        fontStyle: placeholder ? 'italic' : 'normal',
                        // Tin là văn bản thuần: giữ xuống dòng, không bao giờ hiểu là HTML
                        whiteSpace: 'pre-wrap',
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {placeholder ?? m.body}
                    </div>
                    <Flex gap={8} align="center" style={{ marginInline: 8 }}>
                      <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                        {dayjs(m.createdAt).format('HH:mm')}
                      </Typography.Text>
                      {isStaff && m.hidden && <Tag color="orange">Đã ẩn với người thuê</Tag>}
                      {isStaff && isGroup && !mine && !m.removed && (
                        <Popconfirm
                          title={m.hidden ? 'Hiện lại tin nhắn này?' : 'Ẩn tin nhắn này với người thuê?'}
                          okText={m.hidden ? 'Hiện lại' : 'Ẩn tin'}
                          cancelText="Hủy"
                          onConfirm={() => setHidden.mutate({ messageId: m.id, hidden: !m.hidden })}
                        >
                          <Button
                            type="link"
                            size="small"
                            icon={<EyeInvisibleOutlined />}
                            style={{ padding: 0, height: 'auto', fontSize: 12 }}
                          >
                            {m.hidden ? 'Hiện lại' : 'Ẩn'}
                          </Button>
                        </Popconfirm>
                      )}
                    </Flex>
                  </Flex>
                </div>
              )
            })}
          </>
        )}
      </div>

      {conversation.blockedByMe ? (
        <Alert
          type="warning"
          showIcon
          message="Bạn đã chặn người này"
          description="Bỏ chặn để nhắn tin lại."
          action={
            <Button size="small" loading={setBlocked.isPending} onClick={() => setBlocked.mutate(false)}>
              Bỏ chặn
            </Button>
          }
          style={{ margin: 8 }}
        />
      ) : (
        <Flex
          gap={8}
          align="flex-end"
          style={{
            padding: '8px 12px calc(8px + env(safe-area-inset-bottom))',
            background: token.colorBgContainer,
            borderTop: `1px solid ${token.colorBorderSecondary}`,
          }}
        >
          <Input.TextArea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Nhập tin nhắn..."
            aria-label="Nhập tin nhắn"
            autoSize={{ minRows: 1, maxRows: 5 }}
            maxLength={MAX_LENGTH}
            onKeyDown={(e) => {
              // Máy tính: Enter gửi, Shift+Enter xuống dòng. Điện thoại: Enter luôn xuống dòng, gửi bằng nút.
              if (e.key === 'Enter' && !e.shiftKey && screens.md && !e.nativeEvent.isComposing) {
                e.preventDefault()
                submit()
              }
            }}
          />
          <Button
            type="primary"
            icon={<SendOutlined />}
            aria-label="Gửi"
            loading={send.isPending}
            disabled={!text.trim()}
            onClick={submit}
            size="large"
          />
        </Flex>
      )}
    </Flex>
  )
}
