import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  Dropdown,
  Flex,
  Form,
  Image,
  Input,
  InputNumber,
  List,
  Popconfirm,
  Radio,
  Result,
  Row,
  Select,
  Skeleton,
  Space,
  Typography,
  theme,
} from 'antd'
import { FlagOutlined, LeftOutlined, MessageOutlined, PictureOutlined, ShoppingOutlined } from '@ant-design/icons'
import { api, errorMessage } from '../../api/client'
import { useAuth } from '../../auth/AuthContext'
import { LISTING_CATEGORY, RESERVATION_STATUS, type ListingCategory, type ListingDetail } from '../../types'
import { formatDateTime, priceLabel } from '../../utils/format'
import { EmptyState, LeavingBadge, ResponsiveModal, StatusBadge, ToneBadge } from '../../components/ui'

const RENEW_DAYS = [3, 7, 14, 30]

/** Chi tiết một bài đăng: người mua đặt giữ / nhắn người bán / báo cáo; người bán quản lý đặt giữ; quản lý gỡ bài. */
export default function ListingDetailPage() {
  const { message } = App.useApp()
  const { id } = useParams()
  const listingId = Number(id)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { profile } = useAuth()
  const { token } = theme.useToken()
  const isTenant = profile?.user.role === 'TENANT'
  const isStaff = !isTenant
  const canRenew = isTenant && profile?.residency?.status !== 'LEAVING'
  const queryKey = ['market-listing', listingId]

  const [reserveOpen, setReserveOpen] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const [removeOpen, setRemoveOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [quantity, setQuantity] = useState(1)
  const [reportReason, setReportReason] = useState('')
  const [removeReason, setRemoveReason] = useState('')
  const [editForm] = Form.useForm()

  const { data, isLoading, error } = useQuery({
    queryKey,
    enabled: Number.isInteger(listingId) && listingId > 0,
    queryFn: async () => (await api.get<ListingDetail>(`/market/listings/${listingId}`)).data,
  })

  const refreshLists = () => {
    queryClient.invalidateQueries({ queryKey: ['market-listings'] })
    queryClient.invalidateQueries({ queryKey: ['market-my'] })
    queryClient.invalidateQueries({ queryKey: ['market-reports'] })
  }

  /** Mọi thao tác trả về bài đăng đã cập nhật. */
  const act = useMutation({
    mutationFn: async (v: { method: 'post' | 'patch'; url: string; body?: unknown; ok?: string }) => ({
      listing: (await api.request<ListingDetail>({ method: v.method, url: v.url, data: v.body })).data,
      ok: v.ok,
    }),
    onSuccess: ({ listing, ok }) => {
      queryClient.setQueryData(queryKey, listing)
      refreshLists()
      if (ok) message.success(ok)
    },
    onError: (err) => message.error(errorMessage(err)),
  })
  const run = (url: string, ok?: string, body?: unknown, method: 'post' | 'patch' = 'post') =>
    act
      .mutateAsync({ method, url, body, ok })
      .then(() => true)
      .catch(() => false)

  const report = useMutation({
    mutationFn: async () => (await api.post(`/market/listings/${listingId}/report`, { reason: reportReason })).data,
    onSuccess: () => {
      message.success('Đã gửi báo cáo cho quản lý')
      setReportOpen(false)
      setReportReason('')
    },
    onError: (err) => message.error(errorMessage(err)),
  })

  const startChat = useMutation({
    mutationFn: async () => (await api.post<{ id: number }>('/chat/direct', { userId: data?.seller.id })).data.id,
    onSuccess: (conversationId) => navigate(`/chat/${conversationId}?listing=${listingId}`),
    onError: (err) => message.error(errorMessage(err)),
  })

  if (isLoading) {
    return (
      <div className="page">
        <Skeleton active paragraph={{ rows: 8 }} />
      </div>
    )
  }
  if (error || !data) {
    return (
      <div className="page">
        <Result
          status="404"
          title="Không tìm thấy bài đăng"
          subTitle={error ? errorMessage(error) : undefined}
          extra={<Button onClick={() => navigate('/market')}>Về chợ</Button>}
        />
      </div>
    )
  }

  const forSale = data.status === 'ACTIVE'
  const mine = data.mine
  const live = data.myReservation && ['PENDING', 'CONFIRMED'].includes(data.myReservation.status)

  return (
    <div className="page">
      <Link to="/market" className="ui-page-header__back">
        <LeftOutlined aria-hidden="true" />
        Chợ chung cư
      </Link>

      <Row gutter={[16, 16]}>
        <Col xs={24} md={12}>
          {data.images.length ? (
            <Image.PreviewGroup>
              <Image
                src={data.images[0].url}
                alt={data.title}
                width="100%"
                height={320}
                style={{ objectFit: 'cover', borderRadius: 12 }}
              />
              <Space size={8} wrap style={{ marginTop: 8 }}>
                {data.images.slice(1).map((m) => (
                  <Image
                    key={m.id}
                    src={m.url}
                    alt="Ảnh bài đăng"
                    width={72}
                    height={72}
                    style={{ objectFit: 'cover', borderRadius: 8 }}
                  />
                ))}
              </Space>
            </Image.PreviewGroup>
          ) : (
            <Flex
              align="center"
              justify="center"
              style={{
                height: 240,
                borderRadius: 14,
                background: token.colorFillTertiary,
                color: token.colorTextDescription,
                fontSize: 48,
              }}
            >
              <PictureOutlined />
            </Flex>
          )}
        </Col>

        <Col xs={24} md={12}>
          <Card>
            <Space size={4} wrap style={{ marginBottom: 8 }}>
              <StatusBadge kind="listing" status={data.status} />
              {data.isMoveOutSale && <LeavingBadge />}
              <ToneBadge tone="neutral" variant="outline">
                {data.condition === 'NEW' ? 'Mới' : 'Đã dùng'}
              </ToneBadge>
              <ToneBadge tone="neutral" variant="outline">
                {LISTING_CATEGORY[data.category as ListingCategory]}
              </ToneBadge>
            </Space>
            <Typography.Title level={1} style={{ margin: 0, fontSize: 22, lineHeight: '30px' }}>
              {data.title}
            </Typography.Title>
            <Typography.Title
              level={2}
              style={{ margin: '4px 0 12px', color: data.price === 0 ? token.colorSuccess : token.colorPrimary }}
            >
              {priceLabel(data.price)}
            </Typography.Title>
            <Typography.Paragraph style={{ marginBottom: 8 }}>
              Còn <strong>{data.available}</strong> / {data.quantity}
              {data.available < data.quantity && ' (phần còn lại đang được đặt giữ)'}
            </Typography.Paragraph>
            <Typography.Paragraph type="secondary" style={{ marginBottom: 12 }}>
              Người bán: <strong>{data.seller.fullName}</strong>
              {data.seller.roomCode ? ` · Phòng ${data.seller.roomCode}` : ''}
              <br />
              Bán đến {formatDateTime(data.expiresAt)}
            </Typography.Paragraph>
            {data.description && (
              <Typography.Paragraph style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                {data.description}
              </Typography.Paragraph>
            )}

            {data.status === 'REMOVED' && data.removedReason && (
              <Alert
                type="error"
                showIcon
                style={{ marginBottom: 12 }}
                message={`Quản lý đã gỡ bài: ${data.removedReason}`}
              />
            )}
            {isStaff && !!data.openReports && (
              <Alert
                type="warning"
                showIcon
                style={{ marginBottom: 12 }}
                message={`Có ${data.openReports} báo cáo đang chờ xử lý`}
                action={
                  <Button size="small" onClick={() => navigate('/market?tab=reports')}>
                    Xem báo cáo
                  </Button>
                }
              />
            )}

            {/* Người mua */}
            {isTenant && !mine && forSale && (
              <Space direction="vertical" style={{ width: '100%' }} size={8}>
                {live && data.myReservation && (
                  <Alert
                    type="info"
                    showIcon
                    message={`Bạn đã đặt giữ ${data.myReservation.quantity}: ${RESERVATION_STATUS[data.myReservation.status].label}`}
                    description={
                      data.myReservation.status === 'PENDING'
                        ? `Người bán cần xác nhận trước ${formatDateTime(data.myReservation.expiresAt)}, nếu không lượt này tự hủy.`
                        : 'Hãy nhắn người bán để hẹn giờ nhận. Trả tiền trực tiếp khi nhận hàng.'
                    }
                    action={
                      <Popconfirm
                        title="Hủy lượt đặt giữ này?"
                        okText="Hủy đặt giữ"
                        cancelText="Giữ lại"
                        onConfirm={() => run(`/market/reservations/${data.myReservation?.id}/cancel`, 'Đã hủy đặt giữ')}
                      >
                        <Button size="small" danger>
                          Hủy
                        </Button>
                      </Popconfirm>
                    }
                  />
                )}
                <Flex gap={8} wrap>
                  {!live && (
                    <Button
                      type="primary"
                      size="large"
                      icon={<ShoppingOutlined />}
                      disabled={data.available === 0}
                      onClick={() => {
                        setQuantity(1)
                        setReserveOpen(true)
                      }}
                    >
                      {data.available === 0 ? 'Đã được giữ hết' : 'Đặt giữ'}
                    </Button>
                  )}
                  <Button
                    size="large"
                    icon={<MessageOutlined />}
                    loading={startChat.isPending}
                    onClick={() => startChat.mutate()}
                  >
                    Nhắn người bán
                  </Button>
                  <Button type="text" icon={<FlagOutlined />} onClick={() => setReportOpen(true)}>
                    Báo cáo
                  </Button>
                </Flex>
              </Space>
            )}

            {/* Người bán */}
            {mine && (
              <Flex gap={8} wrap>
                {forSale && (
                  <Button
                    onClick={() => {
                      editForm.setFieldsValue({
                        title: data.title,
                        category: data.category,
                        condition: data.condition,
                        price: data.price,
                        quantity: data.quantity,
                        description: data.description,
                      })
                      setEditOpen(true)
                    }}
                  >
                    Sửa
                  </Button>
                )}
                {canRenew && !data.isMoveOutSale && ['ACTIVE', 'EXPIRED'].includes(data.status) && (
                  <Dropdown
                    menu={{
                      items: RENEW_DAYS.map((d) => ({ key: d, label: `Gia hạn thêm ${d} ngày` })),
                      onClick: ({ key }) =>
                        run(`/market/listings/${data.id}/renew`, 'Đã gia hạn', { days: Number(key) }),
                    }}
                  >
                    <Button>Gia hạn</Button>
                  </Dropdown>
                )}
                {forSale && (
                  <Popconfirm
                    title="Gỡ bài này?"
                    description="Các lượt đặt giữ sẽ bị hủy và người mua được báo."
                    okText="Gỡ bài"
                    cancelText="Không"
                    onConfirm={() => run(`/market/listings/${data.id}/withdraw`, 'Đã gỡ bài')}
                  >
                    <Button danger>Gỡ bài</Button>
                  </Popconfirm>
                )}
              </Flex>
            )}

            {/* Quản lý / admin */}
            {isStaff && data.status !== 'REMOVED' && (
              <Button danger onClick={() => setRemoveOpen(true)}>
                Gỡ bài vi phạm
              </Button>
            )}
          </Card>
        </Col>
      </Row>

      {(mine || isStaff) && (
        <Card title="Lượt đặt giữ" style={{ marginTop: 16 }}>
          <List
            dataSource={data.reservations}
            locale={{ emptyText: <EmptyState compact title="Chưa có ai đặt giữ" /> }}
            renderItem={(r) => (
              <List.Item
                actions={
                  mine
                    ? r.status === 'PENDING'
                      ? [
                          <Button
                            key="ok"
                            type="primary"
                            size="small"
                            onClick={() => run(`/market/reservations/${r.id}/confirm`, 'Đã xác nhận')}
                          >
                            Xác nhận
                          </Button>,
                          <Button
                            key="no"
                            size="small"
                            onClick={() => run(`/market/reservations/${r.id}/reject`, 'Đã từ chối')}
                          >
                            Từ chối
                          </Button>,
                        ]
                      : [
                          <Popconfirm
                            key="done"
                            title="Đã giao hàng cho người này?"
                            description="Số lượng của bài sẽ được trừ."
                            okText="Đã giao"
                            cancelText="Chưa"
                            onConfirm={() => run(`/market/reservations/${r.id}/complete`, 'Đã ghi nhận giao hàng')}
                          >
                            <Button type="primary" size="small">
                              Đã giao
                            </Button>
                          </Popconfirm>,
                          <Popconfirm
                            key="cancel"
                            title="Hủy lượt đặt giữ này?"
                            okText="Hủy lượt"
                            cancelText="Không"
                            onConfirm={() => run(`/market/reservations/${r.id}/cancel`, 'Đã hủy lượt đặt giữ')}
                          >
                            <Button size="small" danger>
                              Hủy
                            </Button>
                          </Popconfirm>,
                        ]
                    : []
                }
              >
                <List.Item.Meta
                  title={
                    <Space wrap>
                      <span>
                        {r.buyer.fullName}
                        {r.buyer.roomCode ? ` · Phòng ${r.buyer.roomCode}` : ''}
                      </span>
                      <StatusBadge kind="reservation" status={r.status} />
                    </Space>
                  }
                  description={`Số lượng ${r.quantity} · đặt lúc ${formatDateTime(r.createdAt)}`}
                />
              </List.Item>
            )}
          />
        </Card>
      )}

      <ResponsiveModal
        open={reserveOpen}
        title="Đặt giữ"
        okText="Đặt giữ"
        cancelText="Hủy"
        confirmLoading={act.isPending}
        onCancel={() => setReserveOpen(false)}
        onOk={async () => {
          if (await run(`/market/listings/${data.id}/reservations`, 'Đã gửi yêu cầu đặt giữ', { quantity })) {
            setReserveOpen(false)
          }
        }}
      >
        <Typography.Paragraph>
          Chọn số lượng. Người bán cần xác nhận trong 48 giờ. Giao nhận và trả tiền trực tiếp giữa hai bên, hệ thống
          không giữ tiền.
        </Typography.Paragraph>
        <InputNumber
          min={1}
          max={data.available}
          precision={0}
          value={quantity}
          onChange={(v) => setQuantity(v ?? 1)}
          addonBefore="Số lượng"
          inputMode="numeric"
          style={{ width: 200 }}
        />
      </ResponsiveModal>

      <ResponsiveModal
        open={reportOpen}
        title="Báo cáo bài đăng"
        okText="Gửi báo cáo"
        cancelText="Hủy"
        okDisabled={reportReason.trim().length < 3}
        confirmLoading={report.isPending}
        onCancel={() => setReportOpen(false)}
        onOk={() => report.mutate()}
      >
        <Typography.Paragraph type="secondary">
          Báo cho quản lý nếu bài vi phạm (hàng cấm, lừa đảo, nội dung không phù hợp...).
        </Typography.Paragraph>
        <Input.TextArea
          rows={3}
          maxLength={300}
          showCount
          value={reportReason}
          onChange={(e) => setReportReason(e.target.value)}
          placeholder="Lý do báo cáo"
        />
      </ResponsiveModal>

      <ResponsiveModal
        open={removeOpen}
        title="Gỡ bài vi phạm"
        okText="Gỡ bài"
        okDanger
        okDisabled={removeReason.trim().length < 3}
        cancelText="Hủy"
        confirmLoading={act.isPending}
        onCancel={() => setRemoveOpen(false)}
        onOk={async () => {
          if (await run(`/market/listings/${data.id}/remove`, 'Đã gỡ bài', { reason: removeReason.trim() })) {
            setRemoveOpen(false)
            setRemoveReason('')
          }
        }}
      >
        <Typography.Paragraph type="secondary">Người bán sẽ nhận được lý do này.</Typography.Paragraph>
        <Input.TextArea
          rows={3}
          maxLength={300}
          showCount
          value={removeReason}
          onChange={(e) => setRemoveReason(e.target.value)}
          placeholder="Lý do gỡ bài"
        />
      </ResponsiveModal>

      <ResponsiveModal
        open={editOpen}
        title="Sửa bài đăng"
        okText="Lưu"
        cancelText="Hủy"
        confirmLoading={act.isPending}
        onCancel={() => setEditOpen(false)}
        onOk={async () => {
          const values = await editForm.validateFields()
          if (await run(`/market/listings/${data.id}`, 'Đã lưu', values, 'patch')) setEditOpen(false)
        }}
      >
        <Form form={editForm} layout="vertical" requiredMark={false}>
          <Form.Item label="Tiêu đề" name="title" rules={[{ required: true, min: 3, message: 'Tiêu đề quá ngắn' }]}>
            <Input maxLength={120} />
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
          <Form.Item label="Giá (đồng)" name="price" rules={[{ required: true, message: 'Nhập giá' }]}>
            <InputNumber min={0} max={100_000_000} precision={0} style={{ width: '100%' }} inputMode="numeric" />
          </Form.Item>
          <Form.Item label="Số lượng" name="quantity" rules={[{ required: true, message: 'Nhập số lượng' }]}>
            <InputNumber min={1} max={999} precision={0} style={{ width: 140 }} inputMode="numeric" />
          </Form.Item>
          <Form.Item label="Mô tả" name="description">
            <Input.TextArea rows={4} maxLength={2000} showCount />
          </Form.Item>
        </Form>
      </ResponsiveModal>
    </div>
  )
}
