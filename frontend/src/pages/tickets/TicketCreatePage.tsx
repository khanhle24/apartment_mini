import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { App, Button, Card, Form, Input, Radio, Switch, Typography } from 'antd'
import { ArrowLeftOutlined } from '@ant-design/icons'
import { api, errorMessage } from '../../api/client'
import { useAuth } from '../../auth/AuthContext'
import MediaUploader from '../../components/MediaUploader'
import PageHeader from '../../components/PageHeader'
import { TICKET_CATEGORY, type TicketCategory, type TicketDetail } from '../../types'

interface Values {
  title: string
  category: TicketCategory
  description: string
  urgent: boolean
}

/** Người thuê gửi yêu cầu hỗ trợ cho phòng mình, kèm tối đa 5 ảnh / video. */
export default function TicketCreatePage() {
  const { message } = App.useApp()
  const { profile } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [form] = Form.useForm<Values>()
  const [mediaIds, setMediaIds] = useState<number[]>([])
  const [uploading, setUploading] = useState(false)

  const create = useMutation({
    mutationFn: async (v: Values) =>
      (
        await api.post<TicketDetail>('/tickets', {
          title: v.title,
          description: v.description,
          category: v.category,
          priority: v.urgent ? 'URGENT' : 'NORMAL',
          mediaIds,
        })
      ).data,
    onSuccess: (ticket) => {
      message.success('Đã gửi yêu cầu. Quản lý sẽ nhận được thông báo.')
      queryClient.invalidateQueries({ queryKey: ['tickets'] })
      navigate(`/tickets/${ticket.id}`, { replace: true })
    },
    onError: (err) => message.error(errorMessage(err)),
  })

  if (profile?.user.role !== 'TENANT') return <Navigate to="/tickets" replace />

  return (
    <div className="page" style={{ maxWidth: 640 }}>
      <Button
        type="link"
        icon={<ArrowLeftOutlined />}
        style={{ paddingInline: 0, display: 'flex' }}
        onClick={() => navigate('/tickets')}
      >
        Quay lại
      </Button>
      <PageHeader
        title="Gửi yêu cầu hỗ trợ"
        description="Mô tả sự cố để quản lý xử lý nhanh hơn. Ảnh hoặc video giúp quản lý hiểu rõ hơn."
      />
      <Card>
        <Form<Values>
          form={form}
          layout="vertical"
          requiredMark={false}
          initialValues={{ category: 'OTHER', urgent: false }}
          onFinish={(v) => create.mutate(v)}
        >
          <Form.Item
            label="Tiêu đề"
            name="title"
            rules={[
              { required: true, message: 'Nhập tiêu đề' },
              { min: 3, message: 'Tiêu đề quá ngắn' },
            ]}
          >
            <Input placeholder="Ví dụ: Vòi nước bồn rửa bị rỉ" maxLength={120} showCount />
          </Form.Item>
          <Form.Item label="Loại sự cố" name="category">
            <Radio.Group optionType="button" buttonStyle="solid">
              {(Object.keys(TICKET_CATEGORY) as TicketCategory[]).map((c) => (
                <Radio.Button key={c} value={c}>
                  {TICKET_CATEGORY[c]}
                </Radio.Button>
              ))}
            </Radio.Group>
          </Form.Item>
          <Form.Item
            label="Mô tả"
            name="description"
            rules={[
              { required: true, message: 'Hãy mô tả sự cố' },
              { min: 3, message: 'Mô tả quá ngắn' },
            ]}
          >
            <Input.TextArea
              rows={5}
              maxLength={4000}
              showCount
              placeholder="Sự cố xảy ra từ khi nào, ở đâu trong phòng..."
            />
          </Form.Item>
          <Form.Item
            label="Ảnh / video (tối đa 5)"
            extra="Ảnh tối đa 10MB (JPEG, PNG, WebP); video tối đa 50MB (MP4, MOV, WebM)."
          >
            <MediaUploader max={5} onChange={setMediaIds} onBusyChange={setUploading} />
          </Form.Item>
          <Form.Item
            label="Mức độ"
            name="urgent"
            valuePropName="checked"
            extra="Chỉ bật khi cần xử lý ngay (rò điện, ngập nước, mất nước...)."
          >
            <Switch checkedChildren="Gấp" unCheckedChildren="Thường" />
          </Form.Item>
          <Button
            type="primary"
            htmlType="submit"
            size="large"
            block
            loading={create.isPending || uploading}
            disabled={uploading}
          >
            {uploading ? 'Đang tải tệp lên...' : 'Gửi yêu cầu'}
          </Button>
          <Typography.Paragraph type="secondary" style={{ margin: '12px 0 0', fontSize: 13 }}>
            Phiếu gửi cho phòng {profile.residency?.roomCode}: người ở cùng phòng cũng xem và bình luận được.
          </Typography.Paragraph>
        </Form>
      </Card>
    </div>
  )
}
