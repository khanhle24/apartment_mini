import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { App } from 'antd'
import { io, type Socket } from 'socket.io-client'
import { getAccessToken, refreshAccessToken } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { addMessageToCache, scheduleChatListRefresh } from '../pages/chat/chatCache'
import type { AppNotification, ChatMessage } from '../types'

/** Sau khi nhận thông báo mới, làm mới các dữ liệu có thể đã đổi (hóa đơn, thanh toán, bảng thông báo...). */
const REFRESH_KEYS = [
  ['notifications'],
  ['unread-count'],
  ['invoices'],
  ['my-invoices'],
  ['invoice'],
  ['payments-pending-count'],
  ['payments'],
  ['announcements'],
  ['tickets'],
  ['ticket'],
  ['pickups'],
  ['market-listings'],
  ['market-listing'],
  ['market-my'],
  ['market-reports'],
]

/**
 * Giữ kênh realtime với server khi đã đăng nhập: có thông báo mới thì cập nhật chuông và hiện một khung nhỏ.
 * Không hiện gì trên giao diện. Token hết hạn thì server ngắt, ta làm mới token rồi nối lại.
 */
export default function RealtimeListener() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { notification } = App.useApp()
  const { reloadProfile } = useAuth()

  useEffect(() => {
    let closed = false
    let retry: ReturnType<typeof setTimeout> | undefined
    const socket: Socket = io({
      autoConnect: false,
      reconnection: false, // tự nối lại bên dưới để luôn dùng token mới
      transports: ['websocket', 'polling'],
      auth: (cb) => cb({ token: getAccessToken() ?? '' }),
    })

    const reconnect = (delay: number) => {
      if (closed) return
      clearTimeout(retry)
      retry = setTimeout(async () => {
        if (closed) return
        await refreshAccessToken() // token mới trước khi nối lại
        if (!closed) socket.connect()
      }, delay)
    }

    socket.on('notification', (item: AppNotification) => {
      // Xe được duyệt / hủy đổi việc người thuê có thấy mục Lịch lấy xe hay không
      if (item.type.startsWith('VEHICLE_')) reloadProfile().catch(() => undefined)
      for (const queryKey of REFRESH_KEYS) queryClient.invalidateQueries({ queryKey })
      notification.info({
        message: item.title,
        placement: 'topRight',
        duration: 6,
        style: { cursor: item.link ? 'pointer' : 'default' },
        onClick: () => item.link && navigate(item.link),
      })
    })
    // Tin nhắn mới: đưa thẳng vào hội thoại đang mở (không gọi lại máy chủ), danh sách và số chưa đọc làm mới gộp
    socket.on('chat:message', (e: { message: ChatMessage }) => {
      addMessageToCache(queryClient, e.message)
      scheduleChatListRefresh(queryClient)
    })
    // Tin bị ẩn / hiện lại: hiếm, tải lại hội thoại đó
    socket.on('chat:hidden', (e: { conversationId: number }) => {
      queryClient.invalidateQueries({ queryKey: ['chat-messages', e.conversationId] })
      scheduleChatListRefresh(queryClient)
    })
    socket.on('connect', () => {
      // Có thể đã lỡ thông báo / tin nhắn lúc mất kết nối
      queryClient.invalidateQueries({ queryKey: ['unread-count'] })
      queryClient.invalidateQueries({ queryKey: ['chat-unread'] })
      queryClient.invalidateQueries({ queryKey: ['chat-messages'] })
      queryClient.invalidateQueries({ queryKey: ['chat-conversations'] })
    })
    socket.on('disconnect', () => reconnect(1000))
    socket.on('connect_error', () => reconnect(15_000))
    socket.connect()

    return () => {
      closed = true
      clearTimeout(retry)
      socket.removeAllListeners()
      socket.disconnect()
    }
  }, [navigate, notification, queryClient, reloadProfile])

  return null
}
