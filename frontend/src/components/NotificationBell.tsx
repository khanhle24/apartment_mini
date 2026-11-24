import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Badge, Button } from 'antd'
import { BellOutlined } from '@ant-design/icons'
import { api } from '../api/client'

/** Chuông ở thanh trên: số thông báo chưa đọc. Realtime cập nhật ngay; thăm dò 60 giây/lần để dự phòng. */
export default function NotificationBell() {
  const navigate = useNavigate()
  const { data } = useQuery({
    queryKey: ['unread-count'],
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    queryFn: async () => (await api.get<{ count: number }>('/notifications/unread-count')).data.count,
  })
  const count = data ?? 0
  return (
    <Badge count={count} size="small" overflowCount={99} offset={[-4, 6]}>
      <Button
        type="text"
        shape="circle"
        size="large"
        icon={<BellOutlined />}
        aria-label={count ? `Thông báo, ${count} chưa đọc` : 'Thông báo'}
        onClick={() => navigate('/notifications')}
      />
    </Badge>
  )
}
