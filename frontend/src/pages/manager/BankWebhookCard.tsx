import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, App, Button, Card, Flex, Input, Popconfirm, Typography } from 'antd'
import { CopyOutlined } from '@ant-design/icons'
import { api, errorMessage } from '../../api/client'
import type { BankWebhookInfo } from '../../types'
import { formatDateTime } from '../../utils/format'
import { ToneBadge } from '../../components/ui'

/**
 * Kết nối ngân hàng (SePay): tạo khóa để SePay báo tiền vào và hệ thống tự ghi nhận thanh toán.
 * Khóa chỉ hiện một lần lúc tạo; hệ thống chỉ lưu bản băm nên không xem lại được, mất thì tạo khóa mới.
 */
export default function BankWebhookCard({ buildingId, hasAccount }: { buildingId: number; hasAccount: boolean }) {
  const { message } = App.useApp()
  const queryClient = useQueryClient()
  const [newKey, setNewKey] = useState<string | null>(null)
  const url = `${window.location.origin}/api/webhooks/sepay/${buildingId}`

  const { data } = useQuery({
    queryKey: ['bank-webhook', buildingId],
    queryFn: async () => (await api.get<BankWebhookInfo>('/bank/webhook', { params: { buildingId } })).data,
  })

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['bank-webhook', buildingId] })

  const rotate = useMutation({
    mutationFn: async () => (await api.post<{ key: string }>('/bank/webhook/rotate', { buildingId })).data,
    onSuccess: ({ key }) => {
      setNewKey(key)
      refresh()
    },
    onError: (err) => message.error(errorMessage(err)),
  })

  const disable = useMutation({
    mutationFn: () => api.delete('/bank/webhook', { params: { buildingId } }),
    onSuccess: () => {
      setNewKey(null)
      message.success('Đã tắt kết nối ngân hàng')
      refresh()
    },
    onError: (err) => message.error(errorMessage(err)),
  })

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      message.success('Đã sao chép')
    } catch {
      message.error('Không sao chép được, hãy chọn và sao chép thủ công')
    }
  }

  return (
    <Card title="Tự động xác nhận chuyển khoản (SePay)" style={{ marginTop: 16 }}>
      <Typography.Paragraph type="secondary">
        Khi ngân hàng báo có tiền vào, hệ thống tự đối chiếu mã hóa đơn trong nội dung chuyển khoản và ghi nhận thanh
        toán. Cần có tài khoản SePay liên kết với tài khoản của tòa; chỉ thực hiện sau khi hệ thống chạy trên địa chỉ
        công khai (SePay không gọi được vào máy cá nhân).
      </Typography.Paragraph>
      {!hasAccount && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 12 }}
          message="Hãy điền và lưu số tài khoản nhận tiền ở trên trước. Giao dịch chỉ được tự khớp khi đúng số tài khoản này."
        />
      )}
      <Flex gap={8} align="center" wrap style={{ marginBottom: 12 }}>
        <ToneBadge tone={data?.configured ? 'success' : 'neutral'} variant={data?.configured ? 'soft' : 'outline'}>
          {data?.configured ? 'Đang bật' : 'Chưa bật'}
        </ToneBadge>
        {data?.configured && (
          <Typography.Text type="secondary">
            Nhận lần cuối: {data.lastUsedAt ? formatDateTime(data.lastUsedAt) : 'chưa có'}
          </Typography.Text>
        )}
      </Flex>

      {newKey && (
        <Alert
          type="success"
          showIcon
          style={{ marginBottom: 12 }}
          message="Khóa mới — chỉ hiện một lần, hãy dán vào SePay ngay"
          description={
            <Flex vertical gap={8}>
              <Input.Search
                readOnly
                value={newKey}
                enterButton={<CopyOutlined />}
                onSearch={() => copy(newKey)}
                aria-label="Khóa webhook"
              />
            </Flex>
          }
        />
      )}

      <Typography.Text strong>Cấu hình webhook trong SePay</Typography.Text>
      <ul style={{ margin: '8px 0 16px', paddingLeft: 24 }}>
        <li>
          Địa chỉ gọi (URL):{' '}
          <Typography.Text code copyable={{ text: url }} style={{ overflowWrap: 'anywhere' }}>
            {url}
          </Typography.Text>
        </li>
        <li>Kiểu chứng thực: API Key, dán khóa ở trên vào ô khóa.</li>
        <li>Sự kiện: chỉ giao dịch tiền vào; Content-Type: application/json.</li>
      </ul>

      <Flex gap={8} wrap>
        {data?.configured ? (
          <Popconfirm
            title="Tạo khóa mới?"
            description="Khóa cũ ngừng hoạt động ngay; bạn phải dán khóa mới vào SePay."
            okText="Tạo khóa mới"
            cancelText="Hủy"
            onConfirm={() => rotate.mutate()}
          >
            <Button loading={rotate.isPending}>Tạo khóa mới</Button>
          </Popconfirm>
        ) : (
          <Button type="primary" loading={rotate.isPending} onClick={() => rotate.mutate()}>
            Bật và tạo khóa
          </Button>
        )}
        {data?.configured && (
          <Popconfirm
            title="Tắt kết nối ngân hàng?"
            description="Khóa hiện tại bị xóa; các khoản chuyển khoản sẽ phải xác nhận thủ công."
            okText="Tắt"
            okButtonProps={{ danger: true }}
            cancelText="Hủy"
            onConfirm={() => disable.mutate()}
          >
            <Button danger loading={disable.isPending}>
              Tắt
            </Button>
          </Popconfirm>
        )}
      </Flex>
    </Card>
  )
}
