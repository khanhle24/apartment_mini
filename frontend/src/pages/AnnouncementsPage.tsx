import { useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { App, Button, Card, Flex, Form, Input, List, Popconfirm, Space, Switch, Typography } from 'antd'
import {
  DeleteOutlined,
  EditOutlined,
  NotificationOutlined,
  PlusOutlined,
  PushpinFilled,
  PushpinOutlined,
} from '@ant-design/icons'
import { api, errorMessage } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { useCurrentBuilding } from '../building/CurrentBuilding'
import MediaGallery from '../components/MediaGallery'
import MediaUploader from '../components/MediaUploader'
import { EmptyState, PageHeader, ResponsiveModal, ToneBadge } from '../components/ui'
import type { Announcement, Paged } from '../types'
import { formatDateTime } from '../utils/format'

const PAGE_SIZE = 10

interface FormValues {
  title: string
  body: string
  pinned: boolean
}

/**
 * Bảng thông báo chung của tòa. Người thuê chỉ đọc; quản lý đăng, ghim, sửa, xóa.
 * Đăng bài mới sẽ báo cho mọi người đang ở trong tòa (chỉ tiêu đề).
 */
export default function AnnouncementsPage() {
  const { message } = App.useApp()
  const { profile } = useAuth()
  const queryClient = useQueryClient()
  const { buildingId } = useCurrentBuilding()
  const isStaff = profile?.user.role !== 'TENANT'
  const [page, setPage] = useState(1)
  const [editing, setEditing] = useState<Announcement | 'new' | null>(null)
  const [form] = Form.useForm<FormValues>()
  // Ảnh: undefined = giữ nguyên, null = bỏ ảnh, số = ảnh vừa tải lên
  const [imageId, setImageId] = useState<number | null | undefined>(undefined)
  const [uploading, setUploading] = useState(false)

  const { data, isLoading } = useQuery({
    queryKey: ['announcements', isStaff ? buildingId : 'mine', page],
    enabled: !isStaff || Boolean(buildingId),
    placeholderData: keepPreviousData,
    queryFn: async () =>
      (
        await api.get<Paged<Announcement>>('/announcements', {
          params: { page, pageSize: PAGE_SIZE, ...(isStaff && { buildingId }) },
        })
      ).data,
  })

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['announcements'] })
  const onError = (err: unknown) => message.error(errorMessage(err))

  const save = useMutation({
    mutationFn: async (values: FormValues) =>
      editing && editing !== 'new'
        ? api.patch(`/announcements/${editing.id}`, { ...values, ...(imageId !== undefined && { imageId }) })
        : api.post('/announcements', { ...values, buildingId, ...(imageId ? { imageId } : {}) }),
    onSuccess: () => {
      message.success(editing === 'new' ? 'Đã đăng thông báo và báo cho cư dân' : 'Đã lưu thông báo')
      setEditing(null)
      refresh()
    },
    onError,
  })
  const pin = useMutation({
    mutationFn: ({ id, pinned }: { id: number; pinned: boolean }) => api.patch(`/announcements/${id}`, { pinned }),
    onSuccess: refresh,
    onError,
  })
  const remove = useMutation({
    mutationFn: (id: number) => api.delete(`/announcements/${id}`),
    onSuccess: () => {
      message.success('Đã xóa thông báo')
      refresh()
    },
    onError,
  })

  const openForm = (target: Announcement | 'new') => {
    form.resetFields()
    setImageId(undefined)
    form.setFieldsValue(
      target === 'new'
        ? { title: '', body: '', pinned: false }
        : { title: target.title, body: target.body, pinned: target.pinned },
    )
    setEditing(target)
  }

  return (
    <div className="page page--narrow">
      <PageHeader
        title="Thông báo tòa"
        description={
          isStaff
            ? 'Đăng thông báo chung cho cả tòa. Bài ghim luôn nằm trên cùng.'
            : 'Thông báo chung từ quản lý tòa nhà.'
        }
        extra={
          isStaff && (
            <Button type="primary" size="large" icon={<PlusOutlined />} onClick={() => openForm('new')}>
              Đăng thông báo
            </Button>
          )
        }
      />
      <List
        loading={isLoading}
        dataSource={data?.items}
        locale={{
          emptyText: (
            <EmptyState
              icon={<NotificationOutlined />}
              title="Chưa có thông báo nào"
              description={
                isStaff
                  ? 'Bấm "Đăng thông báo" để gửi tin cho cả tòa.'
                  : 'Thông báo của quản lý tòa (cắt điện, bảo trì, nhắc phí…) sẽ hiện ở đây.'
              }
            />
          ),
        }}
        pagination={
          data && data.total > PAGE_SIZE
            ? { current: page, pageSize: PAGE_SIZE, total: data.total, onChange: setPage, showSizeChanger: false }
            : false
        }
        renderItem={(a) => (
          <List.Item style={{ padding: 0, border: 'none', marginBottom: 12 }}>
            <Card style={{ width: '100%' }} styles={{ body: { padding: 16 } }}>
              <Flex justify="space-between" align="flex-start" gap={12}>
                <div style={{ minWidth: 0 }}>
                  <Space size={8} wrap>
                    {a.pinned && (
                      <ToneBadge tone="accent" icon={<PushpinFilled />}>
                        Ghim
                      </ToneBadge>
                    )}
                    <Typography.Text strong style={{ fontSize: 16 }}>
                      {a.title}
                    </Typography.Text>
                  </Space>
                  <div>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      {a.author.fullName} · {formatDateTime(a.createdAt)}
                    </Typography.Text>
                  </div>
                </div>
                {isStaff && (
                  <Space size={4} wrap style={{ justifyContent: 'flex-end' }}>
                    <Button
                      type="text"
                      icon={a.pinned ? <PushpinFilled /> : <PushpinOutlined />}
                      aria-label={a.pinned ? 'Bỏ ghim' : 'Ghim'}
                      loading={pin.isPending && pin.variables?.id === a.id}
                      onClick={() => pin.mutate({ id: a.id, pinned: !a.pinned })}
                    />
                    <Button type="text" icon={<EditOutlined />} aria-label="Sửa" onClick={() => openForm(a)} />
                    <Popconfirm
                      title="Xóa thông báo này?"
                      description="Cư dân sẽ không còn thấy thông báo này nữa."
                      okText="Xóa"
                      cancelText="Hủy"
                      okButtonProps={{ danger: true }}
                      onConfirm={() => remove.mutate(a.id)}
                    >
                      <Button type="text" danger icon={<DeleteOutlined />} aria-label="Xóa" />
                    </Popconfirm>
                  </Space>
                )}
              </Flex>
              <Typography.Paragraph style={{ margin: '12px 0 0', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                {a.body}
              </Typography.Paragraph>
              {a.image && <MediaGallery items={[a.image]} />}
            </Card>
          </List.Item>
        )}
      />

      <ResponsiveModal
        open={Boolean(editing)}
        title={editing === 'new' ? 'Đăng thông báo' : 'Sửa thông báo'}
        okText={editing === 'new' ? 'Đăng' : 'Lưu'}
        cancelText="Hủy"
        confirmLoading={save.isPending || uploading}
        onOk={() => form.submit()}
        onCancel={() => setEditing(null)}
        destroyOnHidden
      >
        <Form<FormValues> form={form} layout="vertical" requiredMark={false} onFinish={(v) => save.mutate(v)}>
          <Form.Item
            label="Tiêu đề"
            name="title"
            rules={[
              { required: true, message: 'Nhập tiêu đề' },
              { min: 2, message: 'Tiêu đề quá ngắn' },
              { max: 120, message: 'Tối đa 120 ký tự' },
            ]}
          >
            <Input placeholder="Ví dụ: Cắt điện bảo trì ngày 25/11" maxLength={120} showCount />
          </Form.Item>
          <Form.Item
            label="Nội dung"
            name="body"
            rules={[
              { required: true, message: 'Nhập nội dung' },
              { max: 5000, message: 'Tối đa 5000 ký tự' },
            ]}
          >
            <Input.TextArea rows={6} maxLength={5000} showCount />
          </Form.Item>
          <Form.Item label="Ảnh (không bắt buộc)">
            {editing && editing !== 'new' && editing.image && imageId === undefined && (
              <Space direction="vertical" size={8} style={{ marginBottom: 8 }}>
                <MediaGallery items={[editing.image]} />
                <Button size="small" danger onClick={() => setImageId(null)}>
                  Bỏ ảnh này
                </Button>
              </Space>
            )}
            {(imageId !== undefined || !(editing && editing !== 'new' && editing.image)) && (
              <MediaUploader
                imagesOnly
                max={1}
                buildingId={buildingId ?? undefined}
                onChange={(ids) => setImageId(ids[0] ?? (editing === 'new' ? undefined : null))}
                onBusyChange={setUploading}
              />
            )}
          </Form.Item>
          <Form.Item
            label="Ghim lên đầu"
            name="pinned"
            valuePropName="checked"
            extra={editing === 'new' ? 'Khi đăng, mọi người đang ở trong tòa sẽ nhận thông báo.' : undefined}
          >
            <Switch />
          </Form.Item>
        </Form>
      </ResponsiveModal>
    </div>
  )
}
