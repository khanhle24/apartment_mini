import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Alert, App, Button, Card, Form, Input, InputNumber, Radio, Select, Typography } from 'antd'
import { ArrowLeftOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import { api, errorMessage } from '../../api/client'
import { useAuth } from '../../auth/AuthContext'
import MediaUploader from '../../components/MediaUploader'
import PageHeader from '../../components/PageHeader'
import { LISTING_CATEGORY, type ListingCategory, type ListingDetail } from '../../types'
import { moneyInputProps } from '../../utils/format'

interface Values {
  title: string
  category: ListingCategory
  condition: 'NEW' | 'USED'
  price: number
  quantity: number
  description: string
  days: number
}

/** Người đang ở chọn 3/7/14/30 ngày; người sắp chuyển đi chọn 7/14 ngày và hạn không quá ngày chuyển đi (SPEC 5.2). */
export default function ListingCreatePage() {
  const { message } = App.useApp()
  const { profile } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [form] = Form.useForm<Values>()
  const [mediaIds, setMediaIds] = useState<number[]>([])
  const [uploading, setUploading] = useState(false)

  const create = useMutation({
    mutationFn: async (v: Values) => (await api.post<ListingDetail>('/market/listings', { ...v, mediaIds })).data,
    onSuccess: (listing) => {
      message.success('Đã đăng bán')
      queryClient.invalidateQueries({ queryKey: ['market-listings'] })
      queryClient.invalidateQueries({ queryKey: ['market-my'] })
      navigate(`/market/${listing.id}`, { replace: true })
    },
    onError: (err) => message.error(errorMessage(err)),
  })

  if (profile?.user.role !== 'TENANT' || !profile.residency) return <Navigate to="/market" replace />
  const moving = profile.residency.status === 'LEAVING'
  const leaveOn = profile.residency.plannedLeaveOn
  const dayOptions = moving ? [7, 14] : [3, 7, 14, 30]

  return (
    <div className="page" style={{ maxWidth: 640 }}>
      <Button
        type="link"
        icon={<ArrowLeftOutlined />}
        style={{ paddingInline: 0, display: 'flex' }}
        onClick={() => navigate('/market')}
      >
        Quay lại chợ
      </Button>
      <PageHeader
        title="Đăng bán"
        description="Bài của bạn chỉ hiện với người trong tòa. Giao nhận và trả tiền trực tiếp."
      />
      {moving && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message="Bài Pass đồ"
          description={`Bạn đã báo chuyển đi${leaveOn ? ` ngày ${dayjs(leaveOn).format('DD/MM/YYYY')}` : ''}. Bài đăng hiện ở tab Pass đồ và hết hạn muộn nhất vào cuối ngày chuyển đi.`}
        />
      )}
      <Card>
        <Form<Values>
          form={form}
          layout="vertical"
          requiredMark={false}
          initialValues={{ category: 'HOUSEHOLD', condition: 'USED', price: 0, quantity: 1, days: 7 }}
          onFinish={(v) => create.mutate({ ...v, description: v.description ?? '' })}
        >
          <Form.Item
            label="Tiêu đề"
            name="title"
            rules={[
              { required: true, message: 'Nhập tiêu đề' },
              { min: 3, message: 'Tiêu đề quá ngắn' },
            ]}
          >
            <Input maxLength={120} showCount placeholder="Ví dụ: Quạt đứng Senko còn mới 90%" />
          </Form.Item>
          <Form.Item label="Ảnh (tối đa 6)" extra="Ảnh JPEG, PNG hoặc WebP, tối đa 10MB mỗi ảnh.">
            <MediaUploader max={6} imagesOnly onChange={setMediaIds} onBusyChange={setUploading} />
          </Form.Item>
          <Form.Item label="Danh mục" name="category">
            <Select
              options={(Object.keys(LISTING_CATEGORY) as ListingCategory[]).map((c) => ({
                value: c,
                label: LISTING_CATEGORY[c],
              }))}
            />
          </Form.Item>
          <Form.Item label="Tình trạng" name="condition">
            <Radio.Group optionType="button" buttonStyle="solid">
              <Radio.Button value="USED">Đã dùng</Radio.Button>
              <Radio.Button value="NEW">Mới</Radio.Button>
            </Radio.Group>
          </Form.Item>
          <Form.Item
            label="Giá (đồng)"
            name="price"
            extra="Nhập 0 nếu cho tặng: bài hiển thị là Miễn phí."
            rules={[{ required: true, message: 'Nhập giá' }]}
          >
            <InputNumber
              min={0}
              max={100_000_000}
              style={{ width: '100%' }}
              addonAfter="đ"
              inputMode="numeric"
              {...moneyInputProps}
            />
          </Form.Item>
          <Form.Item label="Số lượng" name="quantity" rules={[{ required: true, message: 'Nhập số lượng' }]}>
            <InputNumber min={1} max={999} precision={0} style={{ width: 140 }} inputMode="numeric" />
          </Form.Item>
          <Form.Item label="Mô tả" name="description">
            <Input.TextArea
              rows={4}
              maxLength={2000}
              showCount
              placeholder="Tình trạng, kích thước, lý do bán, cách nhận hàng..."
            />
          </Form.Item>
          <Form.Item label="Bán trong" name="days">
            <Radio.Group optionType="button" buttonStyle="solid">
              {dayOptions.map((d) => (
                <Radio.Button key={d} value={d}>
                  {d} ngày
                </Radio.Button>
              ))}
            </Radio.Group>
          </Form.Item>
          <Button
            type="primary"
            htmlType="submit"
            size="large"
            block
            loading={create.isPending || uploading}
            disabled={uploading}
          >
            {uploading ? 'Đang tải ảnh lên...' : 'Đăng bán'}
          </Button>
          <Typography.Paragraph type="secondary" style={{ margin: '12px 0 0', fontSize: 13 }}>
            Hệ thống không giữ tiền: hai bên tự giao nhận và thanh toán trực tiếp.
          </Typography.Paragraph>
        </Form>
      </Card>
    </div>
  )
}
