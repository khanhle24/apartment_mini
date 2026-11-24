import type { InfiniteData, QueryClient } from '@tanstack/react-query'
import type { ChatMessage } from '../../types'

interface Page {
  items: ChatMessage[]
  hasMore: boolean
}

/**
 * Thêm một tin vừa nhận (qua realtime hoặc vừa gửi) vào bộ nhớ đệm của hội thoại đang tải, không gọi lại máy chủ.
 * Trùng id thì bỏ qua. Hội thoại chưa mở thì không có gì để cập nhật (lần mở sau sẽ tải mới).
 */
export function addMessageToCache(queryClient: QueryClient, message: ChatMessage) {
  queryClient.setQueryData<InfiniteData<Page, number | undefined>>(['chat-messages', message.conversationId], (old) => {
    if (!old || old.pages.length === 0) return old
    if (old.pages.some((page) => page.items.some((m) => m.id === message.id))) return old
    const [first, ...rest] = old.pages
    const items = [message, ...first.items].sort((a, b) => b.id - a.id)
    return { ...old, pages: [{ ...first, items }, ...rest] }
  })
}

let refreshTimer: ReturnType<typeof setTimeout> | undefined

/**
 * Làm mới danh sách hội thoại và số tin chưa đọc, gộp nhiều tin đến liền nhau thành MỘT lần tải
 * (nếu không, nhóm chat sôi nổi sẽ làm mỗi máy gửi hàng trăm yêu cầu mỗi phút).
 */
export function scheduleChatListRefresh(queryClient: QueryClient) {
  clearTimeout(refreshTimer)
  refreshTimer = setTimeout(() => {
    queryClient.invalidateQueries({ queryKey: ['chat-conversations'] })
    queryClient.invalidateQueries({ queryKey: ['chat-unread'] })
  }, 1500)
}
