import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { App, Input, List, Space, Typography } from 'antd'
import { UserOutlined } from '@ant-design/icons'
import { api, errorMessage } from '../../api/client'
import type { ChatPerson } from '../../types'
import { EmptyState, ResponsiveModal, ToneBadge } from '../../components/ui'

interface Props {
  open: boolean
  /** Quản lý phụ trách nhiều tòa phải chỉ rõ tòa; người thuê để trống */
  buildingId?: number
  onClose: () => void
  onOpenConversation: (id: number) => void
}

/** Chọn một người cùng tòa để nhắn riêng. Chỉ hiện tên và mã phòng, không hiện số điện thoại. */
export default function NewChatModal({ open, buildingId, onClose, onOpenConversation }: Props) {
  const { message } = App.useApp()
  const queryClient = useQueryClient()
  const [q, setQ] = useState('')

  const { data, isLoading } = useQuery({
    queryKey: ['chat-people', buildingId ?? 'mine', q],
    enabled: open,
    queryFn: async () =>
      (await api.get<{ items: ChatPerson[] }>('/chat/people', { params: { buildingId, q: q.trim() || undefined } }))
        .data.items,
  })

  const start = useMutation({
    mutationFn: async (userId: number) =>
      (await api.post<{ id: number }>('/chat/direct', { userId, buildingId })).data.id,
    onSuccess: async (id) => {
      // Cuộc chat mới phải có trong danh sách trước khi mở, nếu không sẽ báo "không tìm thấy"
      await queryClient.invalidateQueries({ queryKey: ['chat-conversations'] })
      onClose()
      onOpenConversation(id)
    },
    onError: (err) => message.error(errorMessage(err)),
  })

  return (
    <ResponsiveModal open={open} onCancel={onClose} footer={null} title="Nhắn tin riêng" destroyOnHidden>
      <Input.Search
        allowClear
        autoFocus
        placeholder="Tìm theo tên hoặc mã phòng"
        onSearch={setQ}
        style={{ marginBottom: 12 }}
      />
      <List
        loading={isLoading}
        dataSource={data}
        style={{ maxHeight: '50vh', overflowY: 'auto' }}
        locale={{
          emptyText: <EmptyState compact title="Không tìm thấy ai" description="Thử tìm theo tên hoặc mã phòng." />,
        }}
        renderItem={(p) => (
          <List.Item
            role="button"
            tabIndex={0}
            style={{ cursor: 'pointer', paddingInline: 8 }}
            onClick={() => !start.isPending && start.mutate(p.id)}
            onKeyDown={(e) => e.key === 'Enter' && !start.isPending && start.mutate(p.id)}
          >
            <Space>
              <UserOutlined />
              <Typography.Text strong>{p.fullName}</Typography.Text>
              {p.role === 'MANAGER' ? (
                <ToneBadge tone="primary">Quản lý</ToneBadge>
              ) : (
                p.roomCode && <ToneBadge tone="neutral">Phòng {p.roomCode}</ToneBadge>
              )}
            </Space>
          </List.Item>
        )}
      />
    </ResponsiveModal>
  )
}
