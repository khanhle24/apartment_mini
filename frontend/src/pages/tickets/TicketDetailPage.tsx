import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert,
  App,
  Avatar,
  Button,
  Card,
  DatePicker,
  Descriptions,
  Flex,
  Form,
  Input,
  List,
  Rate,
  Result,
  Skeleton,
  Space,
  Typography,
} from 'antd'
import { CalendarOutlined, CheckOutlined, CloseOutlined, PlayCircleOutlined, UserOutlined } from '@ant-design/icons'
import dayjs, { type Dayjs } from 'dayjs'
import { api, errorMessage } from '../../api/client'
import { useAuth } from '../../auth/AuthContext'
import MediaGallery from '../../components/MediaGallery'
import { TICKET_CATEGORY, type TicketDetail } from '../../types'
import { formatDateTime } from '../../utils/format'
import { PageHeader, ResponsiveModal, StatusBadge, ToneBadge, UrgentBadge } from '../../components/ui'

type Action = 'start' | 'done' | 'reject'

/** Chi tiết phiếu hỗ trợ: nội dung, ảnh/video, trao đổi, xử lý (quản lý) và đánh giá (người tạo phiếu). */
export default function TicketDetailPage() {
  const { id } = useParams()
  const ticketId = Number(id)
  const navigate = useNavigate()
  const { message } = App.useApp()
  const { profile } = useAuth()
  const queryClient = useQueryClient()
  const isStaff = profile?.user.role !== 'TENANT'
  const [comment, setComment] = useState('')
  const [rejecting, setRejecting] = useState(false)
  const [rejectForm] = Form.useForm<{ reason: string }>()
  const [rating, setRating] = useState(0)
  const [ratingComment, setRatingComment] = useState('')
  const [appointment, setAppointment] = useState<Dayjs | null>(null)
  const [scheduling, setScheduling] = useState(false)

  const queryKey = ['ticket', ticketId]
  const {
    data: ticket,
    isLoading,
    error,
  } = useQuery({
    queryKey,
    enabled: Number.isInteger(ticketId),
    // Đường dẫn ảnh/video hết hạn sau ~10 phút nên tải lại định kỳ khi đang mở trang
    refetchInterval: 8 * 60_000,
    queryFn: async () => (await api.get<TicketDetail>(`/tickets/${ticketId}`)).data,
  })

  const onDone = (data: TicketDetail) => {
    queryClient.setQueryData(queryKey, data)
    queryClient.invalidateQueries({ queryKey: ['tickets'] })
  }
  const onError = (err: unknown) => message.error(errorMessage(err))

  const send = useMutation({
    mutationFn: async () => (await api.post<TicketDetail>(`/tickets/${ticketId}/comments`, { body: comment })).data,
    onSuccess: (data) => {
      setComment('')
      onDone(data)
    },
    onError,
  })
  const act = useMutation({
    mutationFn: async (v: { action: Action; reason?: string }) =>
      (await api.post<TicketDetail>(`/tickets/${ticketId}/status`, v)).data,
    onSuccess: (data) => {
      setRejecting(false)
      rejectForm.resetFields()
      message.success('Đã cập nhật phiếu')
      onDone(data)
    },
    onError,
  })
  const schedule = useMutation({
    mutationFn: async (value: Dayjs | null) =>
      (
        await api.put<TicketDetail>(`/tickets/${ticketId}/appointment`, {
          appointmentAt: value ? value.toISOString() : null,
        })
      ).data,
    onSuccess: (data) => {
      setScheduling(false)
      message.success(data.appointmentAt ? 'Đã hẹn giờ và báo người thuê' : 'Đã xóa lịch hẹn')
      onDone(data)
    },
    onError,
  })
  const rate = useMutation({
    mutationFn: async () =>
      (
        await api.post<TicketDetail>(`/tickets/${ticketId}/rating`, {
          rating,
          comment: ratingComment.trim() || undefined,
        })
      ).data,
    onSuccess: (data) => {
      message.success('Cảm ơn bạn đã đánh giá')
      onDone(data)
    },
    onError,
  })

  if (isLoading)
    return (
      <div className="page">
        <Skeleton active paragraph={{ rows: 8 }} />
      </div>
    )
  if (error || !ticket) {
    return (
      <div className="page">
        <Result
          status="404"
          title="Không tìm thấy yêu cầu"
          extra={<Button onClick={() => navigate('/tickets')}>Về danh sách</Button>}
        />
      </div>
    )
  }

  const open = ticket.status === 'NEW' || ticket.status === 'IN_PROGRESS'
  const isCreator = ticket.createdBy.id === profile?.user.id

  return (
    <div className="page page--narrow">
      <PageHeader
        back={{ to: '/tickets', label: 'Yêu cầu hỗ trợ' }}
        title={ticket.title}
        description={
          <Flex wrap gap={6} style={{ marginTop: 4 }}>
            {ticket.priority === 'URGENT' && <UrgentBadge size="md" />}
            <StatusBadge kind="ticket" status={ticket.status} size="md" />
            <ToneBadge tone="neutral" variant="outline" size="md">
              {TICKET_CATEGORY[ticket.category]}
            </ToneBadge>
          </Flex>
        }
      />

      {ticket.status === 'REJECTED' && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          message="Yêu cầu bị từ chối"
          description={ticket.rejectReason}
        />
      )}

      <Card style={{ marginBottom: 16 }}>
        <Descriptions column={{ xs: 1, sm: 2 }} size="small" colon={false} layout="vertical">
          <Descriptions.Item label="Phòng">{ticket.room.code}</Descriptions.Item>
          <Descriptions.Item label="Người gửi">{ticket.createdBy.fullName}</Descriptions.Item>
          <Descriptions.Item label="Gửi lúc">{formatDateTime(ticket.createdAt)}</Descriptions.Item>
          <Descriptions.Item label="Người xử lý">{ticket.assignee?.fullName ?? 'Chưa có'}</Descriptions.Item>
          {ticket.appointmentAt && (
            <Descriptions.Item label="Hẹn vào phòng">
              <Typography.Text strong>{formatDateTime(ticket.appointmentAt)}</Typography.Text>
            </Descriptions.Item>
          )}
          {ticket.resolvedAt && (
            <Descriptions.Item label="Hoàn thành lúc">{formatDateTime(ticket.resolvedAt)}</Descriptions.Item>
          )}
        </Descriptions>
        <Typography.Paragraph style={{ margin: '16px 0', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
          {ticket.description}
        </Typography.Paragraph>
        <MediaGallery items={ticket.media} />
      </Card>

      {isStaff && open && (
        <Card title="Xử lý" style={{ marginBottom: 16 }} styles={{ body: { padding: 16 } }}>
          <Flex gap={8} wrap>
            {ticket.status === 'NEW' && (
              <Button
                type="primary"
                icon={<PlayCircleOutlined />}
                loading={act.isPending}
                onClick={() => act.mutate({ action: 'start' })}
              >
                Nhận xử lý
              </Button>
            )}
            <Button icon={<CheckOutlined />} loading={act.isPending} onClick={() => act.mutate({ action: 'done' })}>
              Hoàn thành
            </Button>
            <Button
              icon={<CalendarOutlined />}
              onClick={() => {
                setAppointment(ticket.appointmentAt ? dayjs(ticket.appointmentAt) : null)
                setScheduling(true)
              }}
            >
              Hẹn giờ vào phòng
            </Button>
            <Button danger icon={<CloseOutlined />} onClick={() => setRejecting(true)}>
              Từ chối
            </Button>
          </Flex>
        </Card>
      )}

      {!isStaff && isCreator && ticket.status === 'DONE' && (
        <Card title="Đánh giá" style={{ marginBottom: 16 }}>
          {ticket.rating ? (
            <Space direction="vertical" size={4}>
              <Rate disabled value={ticket.rating} />
              {ticket.ratingComment && <Typography.Text>{ticket.ratingComment}</Typography.Text>}
            </Space>
          ) : (
            <Space direction="vertical" size={12} style={{ width: '100%' }}>
              <Typography.Text>Bạn thấy việc xử lý lần này thế nào?</Typography.Text>
              <Rate value={rating} onChange={setRating} style={{ fontSize: 28 }} />
              <Input.TextArea
                rows={2}
                maxLength={300}
                placeholder="Nhận xét thêm (không bắt buộc)"
                value={ratingComment}
                onChange={(e) => setRatingComment(e.target.value)}
              />
              <Button type="primary" disabled={!rating} loading={rate.isPending} onClick={() => rate.mutate()}>
                Gửi đánh giá
              </Button>
            </Space>
          )}
        </Card>
      )}
      {isStaff && ticket.rating && (
        <Card title="Đánh giá của người thuê" style={{ marginBottom: 16 }}>
          <Rate disabled value={ticket.rating} />
          {ticket.ratingComment && <div style={{ marginTop: 4 }}>{ticket.ratingComment}</div>}
        </Card>
      )}

      <Card title={`Trao đổi (${ticket.comments.length})`}>
        <List
          dataSource={ticket.comments}
          locale={{ emptyText: 'Chưa có trao đổi nào' }}
          renderItem={(c) => (
            <List.Item style={{ paddingInline: 0 }}>
              <List.Item.Meta
                avatar={
                  <Avatar
                    size={32}
                    icon={<UserOutlined />}
                    style={
                      c.author.role === 'TENANT'
                        ? { background: 'var(--color-neutral-soft)', color: 'var(--color-neutral-soft-text)' }
                        : { background: 'var(--color-primary-soft)', color: 'var(--color-primary-soft-text)' }
                    }
                  />
                }
                title={
                  <Space size={6} wrap>
                    <Typography.Text strong>{c.author.fullName}</Typography.Text>
                    {c.author.role !== 'TENANT' && <ToneBadge tone="primary">Quản lý</ToneBadge>}
                    <Typography.Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>
                      {formatDateTime(c.createdAt)}
                    </Typography.Text>
                  </Space>
                }
                description={
                  <Typography.Text style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', color: 'inherit' }}>
                    {c.body}
                  </Typography.Text>
                }
              />
            </List.Item>
          )}
        />
        <Flex gap={8} align="flex-end" style={{ marginTop: 8 }}>
          <Input.TextArea
            autoSize={{ minRows: 1, maxRows: 4 }}
            maxLength={1000}
            placeholder="Viết bình luận..."
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
          <Button type="primary" disabled={!comment.trim()} loading={send.isPending} onClick={() => send.mutate()}>
            Gửi
          </Button>
        </Flex>
      </Card>

      <ResponsiveModal
        title="Từ chối yêu cầu"
        open={rejecting}
        okText="Từ chối"
        okDanger
        cancelText="Hủy"
        confirmLoading={act.isPending}
        onOk={() => rejectForm.submit()}
        onCancel={() => setRejecting(false)}
        destroyOnHidden
      >
        <Form
          form={rejectForm}
          layout="vertical"
          requiredMark={false}
          onFinish={(v) => act.mutate({ action: 'reject', reason: v.reason })}
        >
          <Form.Item
            label="Lý do (người thuê sẽ thấy)"
            name="reason"
            rules={[
              { required: true, message: 'Nhập lý do từ chối' },
              { min: 3, message: 'Lý do quá ngắn' },
            ]}
          >
            <Input.TextArea rows={3} maxLength={300} showCount />
          </Form.Item>
        </Form>
      </ResponsiveModal>

      <ResponsiveModal
        title="Hẹn giờ vào phòng"
        open={scheduling}
        okText="Lưu lịch hẹn"
        cancelText="Hủy"
        confirmLoading={schedule.isPending}
        onOk={() => schedule.mutate(appointment)}
        onCancel={() => setScheduling(false)}
        destroyOnHidden
      >
        <DatePicker
          showTime={{ format: 'HH:mm', minuteStep: 15 }}
          format="DD/MM/YYYY HH:mm"
          value={appointment}
          onChange={setAppointment}
          disabledDate={(d) => d.isBefore(dayjs(), 'day')}
          style={{ width: '100%' }}
          inputReadOnly
          placeholder="Chọn ngày và giờ"
        />
        <Typography.Paragraph type="secondary" style={{ margin: '8px 0 0' }}>
          Người thuê nhận thông báo. Để trống rồi lưu để xóa lịch hẹn.
        </Typography.Paragraph>
      </ResponsiveModal>
    </div>
  )
}
