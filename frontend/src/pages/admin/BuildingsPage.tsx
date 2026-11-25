import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { App, Button, Flex, Form, Space, Typography, theme } from 'antd'
import { EditOutlined, PlusOutlined } from '@ant-design/icons'
import { api, errorMessage } from '../../api/client'
import BuildingForm from '../../components/BuildingForm'
import { toFormValues, toPayload, type BuildingFormValues } from '../../components/buildingFormValues'
import { PageHeader, ResponsiveModal, ToneBadge } from '../../components/ui'
import { ResponsiveTable } from '../../components/ui'
import type { Building } from '../../types'

/** Admin: danh sách tòa, thêm và sửa tòa. */
export default function BuildingsPage() {
  const { token } = theme.useToken()
  const { message } = App.useApp()
  const queryClient = useQueryClient()
  const [form] = Form.useForm<BuildingFormValues>()
  const [editing, setEditing] = useState<Building | 'new' | null>(null)

  const { data, isLoading } = useQuery({
    queryKey: ['buildings'],
    queryFn: async () => (await api.get<Building[]>('/buildings')).data,
  })

  const save = useMutation({
    mutationFn: async (values: BuildingFormValues) => {
      const body = toPayload(values)
      return editing === 'new'
        ? api.post('/buildings', body)
        : api.patch(`/buildings/${(editing as Building).id}`, body)
    },
    onSuccess: () => {
      message.success(editing === 'new' ? 'Đã thêm tòa nhà' : 'Đã lưu thay đổi')
      queryClient.invalidateQueries({ queryKey: ['buildings'] })
      setEditing(null)
    },
    onError: (err) => message.error(errorMessage(err)),
  })

  function open(target: Building | 'new') {
    form.resetFields()
    form.setFieldsValue(toFormValues(target === 'new' ? undefined : target))
    setEditing(target)
  }

  const bankText = (b: Building) => (b.bankAccountNo ? `${b.bankAccountNo} · ${b.bankAccountName ?? ''}` : 'Chưa có')

  return (
    <div className="page">
      <PageHeader
        title="Tòa nhà"
        description="Các tòa trong hệ thống. Quản lý của từng tòa được gán ở mục Tài khoản quản lý."
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={() => open('new')}>
            Thêm tòa
          </Button>
        }
      />

      <ResponsiveTable<Building>
        rowKey="id"
        data={data}
        loading={isLoading}
        emptyText="Chưa có tòa nào"
        columns={[
          {
            title: 'Tòa',
            render: (_, b) => (
              <div>
                <Typography.Text strong>{b.name}</Typography.Text>
                <div style={{ color: token.colorTextSecondary }}>{b.address || 'Chưa có địa chỉ'}</div>
              </div>
            ),
          },
          { title: 'Số phòng', align: 'right', render: (_, b) => b._count?.rooms ?? 0 },
          { title: 'Hạn thanh toán', render: (_, b) => `Ngày ${b.invoiceDueDay}` },
          { title: 'Tài khoản nhận tiền', render: (_, b) => bankText(b) },
          {
            title: '',
            align: 'right',
            render: (_, b) => (
              <Button icon={<EditOutlined />} onClick={() => open(b)}>
                Sửa
              </Button>
            ),
          },
        ]}
        renderCard={(b) => (
          <Space direction="vertical" size={6} style={{ width: '100%' }}>
            <Flex justify="space-between" align="start" gap={8}>
              <Typography.Text strong style={{ fontSize: 16 }}>
                {b.name}
              </Typography.Text>
              <ToneBadge tone="neutral" variant="outline">
                {b._count?.rooms ?? 0} phòng
              </ToneBadge>
            </Flex>
            <Typography.Text type="secondary">{b.address || 'Chưa có địa chỉ'}</Typography.Text>
            <Typography.Text>Hạn thanh toán: ngày {b.invoiceDueDay}</Typography.Text>
            <Typography.Text>Tài khoản: {bankText(b)}</Typography.Text>
            <Button block icon={<EditOutlined />} onClick={() => open(b)}>
              Sửa
            </Button>
          </Space>
        )}
      />

      <ResponsiveModal
        open={editing !== null}
        title={editing === 'new' ? 'Thêm tòa nhà' : 'Sửa tòa nhà'}
        okText={editing === 'new' ? 'Thêm tòa' : 'Lưu'}
        cancelText="Hủy"
        onOk={() => form.submit()}
        onCancel={() => setEditing(null)}
        confirmLoading={save.isPending}
        width={720}
        forceRender
      >
        <BuildingForm form={form} onFinish={(values) => save.mutate(values)} />
      </ResponsiveModal>
    </div>
  )
}
