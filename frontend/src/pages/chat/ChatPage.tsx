import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Alert, Grid, Skeleton, theme } from 'antd'
import { MessageOutlined } from '@ant-design/icons'
import { api } from '../../api/client'
import { useAuth } from '../../auth/AuthContext'
import { useCurrentBuilding } from '../../building/CurrentBuilding'
import type { ChatConversation } from '../../types'
import ChatThread from './ChatThread'
import ConversationList from './ConversationList'
import NewChatModal from './NewChatModal'
import { EmptyState } from '../../components/ui'

/**
 * Tin nhắn: nhóm chung của tòa và chat 1-1.
 * Máy tính: danh sách bên trái, hội thoại bên phải. Điện thoại: hiện một trong hai theo đường dẫn /chat hoặc /chat/:id.
 */
export default function ChatPage() {
  const params = useParams()
  const navigate = useNavigate()
  const { profile } = useAuth()
  const { buildingId } = useCurrentBuilding()
  const { token } = theme.useToken()
  const screens = Grid.useBreakpoint()
  const isDesktop = Boolean(screens.lg)
  const isStaff = profile?.user.role === 'MANAGER'
  const [newOpen, setNewOpen] = useState(false)
  const selectedId = params.id ? Number(params.id) : null
  const scopeId = isStaff ? (buildingId ?? undefined) : undefined

  // Quản lý đổi tòa khi đang mở một hội thoại: hội thoại đó thuộc tòa cũ, quay về danh sách
  const previousScope = useRef(scopeId)
  useEffect(() => {
    if (previousScope.current !== scopeId) {
      previousScope.current = scopeId
      if (selectedId) navigate('/chat', { replace: true })
    }
  }, [scopeId, selectedId, navigate])

  const { data, isLoading, isError } = useQuery({
    queryKey: ['chat-conversations', scopeId ?? 'mine'],
    enabled: !isStaff || Boolean(buildingId),
    refetchInterval: 60_000,
    queryFn: async () =>
      (await api.get<{ items: ChatConversation[] }>('/chat/conversations', { params: { buildingId: scopeId } })).data
        .items,
  })

  const selected = data?.find((c) => c.id === selectedId) ?? null
  const open = (id: number) => navigate(`/chat/${id}`)
  const back = () => navigate('/chat')

  if (isError) {
    return (
      <div className="page">
        <Alert type="error" showIcon message="Không tải được tin nhắn. Vui lòng thử lại sau." />
      </div>
    )
  }

  // Trên máy tính mặc định mở nhóm chung của tòa
  const current = selected ?? (isDesktop && !selectedId ? (data?.[0] ?? null) : null)

  const list = (
    <ConversationList
      items={data}
      loading={isLoading}
      selectedId={current?.id ?? null}
      onSelect={open}
      onNew={() => setNewOpen(true)}
    />
  )
  const thread = current ? (
    <ChatThread key={current.id} conversation={current} showBack={!isDesktop} onBack={back} />
  ) : isLoading ? (
    <Skeleton active style={{ padding: 16 }} />
  ) : (
    <div style={{ margin: 'auto' }}>
      <EmptyState
        compact
        icon={<MessageOutlined />}
        title={selectedId && data ? 'Không tìm thấy cuộc trò chuyện này' : 'Chọn một cuộc trò chuyện'}
      />
    </div>
  )

  return (
    <>
      <div
        style={{
          // Trừ chiều cao thanh trên; dvh để thanh địa chỉ điện thoại không che ô nhập
          height: `calc(100dvh - ${isDesktop ? 64 : 56}px)`,
          display: 'flex',
          maxWidth: 1120,
          margin: 0,
          borderInline: isDesktop ? `1px solid ${token.colorBorderSecondary}` : undefined,
        }}
      >
        {isDesktop ? (
          <>
            <div style={{ width: 340, flex: 'none', borderInlineEnd: `1px solid ${token.colorBorderSecondary}` }}>
              {list}
            </div>
            <div style={{ flex: 1, minWidth: 0, display: 'flex' }}>
              <div style={{ flex: 1, minWidth: 0 }}>{thread}</div>
            </div>
          </>
        ) : (
          <div style={{ flex: 1, minWidth: 0, display: 'flex' }}>
            <div style={{ flex: 1, minWidth: 0 }}>{selectedId ? thread : list}</div>
          </div>
        )}
      </div>
      <NewChatModal open={newOpen} buildingId={scopeId} onClose={() => setNewOpen(false)} onOpenConversation={open} />
    </>
  )
}
