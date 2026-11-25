import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { App, Button, Card, Form, Input, List, Space, Typography } from 'antd'
import { PlusOutlined } from '@ant-design/icons'
import { api, errorMessage } from '../../api/client'
import { type Vehicle } from '../../types'
import { formatPlate } from '../../utils/format'
import { ResponsiveModal, StatusBadge } from '../../components/ui'

interface Values {
  plate: string
  description?: string
}

/** Người thuê: khai biển số xe (chờ quản lý duyệt) và hủy đăng ký xe của mình. */
export default function MyVehiclesCard() {
  const { message, modal } = App.useApp()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [form] = Form.useForm<Values>()

  const { data, isLoading } = useQuery({
    queryKey: ['my-vehicles'],
    queryFn: async () => (await api.get<Vehicle[]>('/me/vehicles')).data,
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['my-vehicles'] })

  const register = useMutation({
    mutationFn: (v: Values) =>
      api.post('/me/vehicles', { plate: v.plate, description: v.description?.trim() || undefined }),
    onSuccess: () => {
      message.success('Đã gửi đăng ký xe, chờ quản lý duyệt')
      setOpen(false)
      refresh()
    },
    onError: (err) => message.error(errorMessage(err)),
  })

  const cancel = useMutation({
    mutationFn: (v: Vehicle) => api.delete(`/me/vehicles/${v.id}`),
    onSuccess: () => {
      message.success('Đã hủy đăng ký xe')
      refresh()
    },
    onError: (err) => message.error(errorMessage(err)),
  })

  return (
    <Card
      title="Xe của tôi"
      extra={
        <Button
          icon={<PlusOutlined />}
          onClick={() => {
            form.resetFields()
            setOpen(true)
          }}
        >
          Khai xe
        </Button>
      }
    >
      <List
        loading={isLoading}
        dataSource={data}
        locale={{ emptyText: 'Bạn chưa đăng ký xe nào' }}
        renderItem={(v) => (
          <List.Item
            style={{ paddingInline: 0 }}
            actions={
              v.status !== 'PENDING' && v.status !== 'APPROVED'
                ? []
                : [
                    <Button
                      key="cancel"
                      type="link"
                      danger
                      onClick={() =>
                        modal.confirm({
                          title: `Hủy đăng ký xe ${formatPlate(v.plate)}?`,
                          content: 'Xe sẽ không còn trong danh sách gửi xe của tòa.',
                          okText: 'Hủy đăng ký',
                          okButtonProps: { danger: true },
                          cancelText: 'Đóng',
                          onOk: () => cancel.mutateAsync(v).catch(() => undefined),
                        })
                      }
                    >
                      Hủy
                    </Button>,
                  ]
            }
          >
            <Space direction="vertical" size={2}>
              <Space wrap>
                <Typography.Text strong style={{ fontFamily: 'monospace', fontSize: 16 }}>
                  {formatPlate(v.plate)}
                </Typography.Text>
                <StatusBadge kind="vehicle" status={v.status} />
              </Space>
              {v.description && <Typography.Text type="secondary">{v.description}</Typography.Text>}
            </Space>
          </List.Item>
        )}
      />
      <ResponsiveModal
        open={open}
        title="Khai xe gửi trong tòa"
        okText="Gửi đăng ký"
        cancelText="Hủy"
        onOk={() => form.submit()}
        onCancel={() => setOpen(false)}
        confirmLoading={register.isPending}
        forceRender
      >
        <Form<Values> form={form} layout="vertical" requiredMark="optional" onFinish={(v) => register.mutate(v)}>
          <Form.Item
            label="Biển số"
            name="plate"
            extra="Ví dụ: 29B1-123.45. Quản lý sẽ duyệt trước khi bạn đăng ký giờ lấy xe."
            rules={[{ required: true, min: 5, message: 'Nhập biển số' }]}
          >
            <Input maxLength={20} style={{ textTransform: 'uppercase' }} autoComplete="off" />
          </Form.Item>
          <Form.Item label="Mô tả xe" name="description">
            <Input maxLength={100} placeholder="Ví dụ: Wave màu đỏ" />
          </Form.Item>
        </Form>
      </ResponsiveModal>
    </Card>
  )
}
