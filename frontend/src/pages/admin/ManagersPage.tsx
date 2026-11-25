import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { App, Button, Dropdown, Flex, Form, Input, Select, Space, Typography, theme } from 'antd'
import {
  CheckCircleOutlined,
  EditOutlined,
  KeyOutlined,
  LockOutlined,
  MoreOutlined,
  PlusOutlined,
  UnlockOutlined,
} from '@ant-design/icons'
import { api, errorMessage } from '../../api/client'
import { PageHeader, ResponsiveModal, ToneBadge } from '../../components/ui'
import { ResponsiveTable } from '../../components/ui'
import TempPasswordModal, { type Credential } from '../../components/TempPasswordModal'
import type { Building, Manager, Paged } from '../../types'
import { formatDateTime, formatPhone } from '../../utils/format'

interface ManagerForm {
  fullName: string
  phone: string
  email?: string
  buildingIds: number[]
}

/** Admin: tạo, sửa, khóa tài khoản quản lý; gán tòa phụ trách; đặt lại mật khẩu. */
export default function ManagersPage() {
  const { token } = theme.useToken()
  const { message, modal } = App.useApp()
  const queryClient = useQueryClient()
  const [form] = Form.useForm<ManagerForm>()
  const [editing, setEditing] = useState<Manager | 'new' | null>(null)
  const [temp, setTemp] = useState<Credential[] | null>(null)

  const managers = useQuery({
    queryKey: ['managers'],
    queryFn: async () => (await api.get<Paged<Manager>>('/managers', { params: { pageSize: 100 } })).data,
  })
  const buildings = useQuery({
    queryKey: ['buildings'],
    queryFn: async () => (await api.get<Building[]>('/buildings')).data,
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['managers'] })

  const save = useMutation({
    mutationFn: async (values: ManagerForm) => {
      const body = { ...values, email: values.email?.trim() ?? '' }
      if (editing === 'new') return (await api.post('/managers', body)).data
      return (await api.patch(`/managers/${(editing as Manager).id}`, body)).data
    },
    onSuccess: (result) => {
      if (editing === 'new') setTemp([{ ...result.manager, tempPassword: result.tempPassword }])
      else message.success('Đã lưu thay đổi')
      setEditing(null)
      refresh()
    },
    onError: (err) => message.error(errorMessage(err)),
  })

  const toggleActive = useMutation({
    mutationFn: (m: Manager) => api.patch(`/managers/${m.id}`, { isActive: !m.isActive }),
    onSuccess: (_, m) => {
      message.success(m.isActive ? 'Đã khóa tài khoản' : 'Đã mở khóa tài khoản')
      refresh()
    },
    onError: (err) => message.error(errorMessage(err)),
  })

  const resetPassword = useMutation({
    mutationFn: async (m: Manager) => (await api.post(`/users/${m.id}/reset-password`)).data,
    onSuccess: (data, m) => setTemp([{ fullName: m.fullName, phone: m.phone, tempPassword: data.tempPassword }]),
    onError: (err) => message.error(errorMessage(err)),
  })

  function open(target: Manager | 'new') {
    form.resetFields()
    form.setFieldsValue(
      target === 'new'
        ? { fullName: '', phone: '', email: '', buildingIds: [] }
        : {
            fullName: target.fullName,
            phone: target.phone,
            email: target.email ?? '',
            buildingIds: target.buildings.map((b) => b.id),
          },
    )
    setEditing(target)
  }

  function confirmToggle(m: Manager) {
    modal.confirm({
      title: m.isActive ? `Khóa tài khoản ${m.fullName}?` : `Mở khóa tài khoản ${m.fullName}?`,
      content: m.isActive
        ? 'Người này sẽ bị đăng xuất khỏi mọi thiết bị và không đăng nhập được nữa.'
        : 'Người này sẽ đăng nhập lại được bằng mật khẩu hiện tại.',
      okText: m.isActive ? 'Khóa' : 'Mở khóa',
      okButtonProps: { danger: m.isActive },
      cancelText: 'Hủy',
      onOk: () => toggleActive.mutateAsync(m).catch(() => undefined),
    })
  }

  function confirmReset(m: Manager) {
    modal.confirm({
      title: `Đặt lại mật khẩu cho ${m.fullName}?`,
      content: 'Mật khẩu cũ không dùng được nữa và người này bị đăng xuất khỏi mọi thiết bị.',
      okText: 'Đặt lại',
      cancelText: 'Hủy',
      onOk: () => resetPassword.mutateAsync(m).catch(() => undefined),
    })
  }

  const actions = (m: Manager) => ({
    items: [
      { key: 'edit', icon: <EditOutlined />, label: 'Sửa thông tin' },
      { key: 'reset', icon: <KeyOutlined />, label: 'Đặt lại mật khẩu' },
      { type: 'divider' as const },
      m.isActive
        ? { key: 'toggle', icon: <LockOutlined />, label: 'Khóa tài khoản', danger: true }
        : { key: 'toggle', icon: <UnlockOutlined />, label: 'Mở khóa tài khoản' },
    ],
    onClick: ({ key }: { key: string }) => {
      if (key === 'edit') open(m)
      if (key === 'reset') confirmReset(m)
      if (key === 'toggle') confirmToggle(m)
    },
  })

  const status = (m: Manager) =>
    m.isActive ? (
      <ToneBadge tone="success" icon={<CheckCircleOutlined />}>
        Đang hoạt động
      </ToneBadge>
    ) : (
      <ToneBadge tone="neutral" variant="outline" icon={<LockOutlined />}>
        Đã khóa
      </ToneBadge>
    )
  const buildingTags = (m: Manager) => (
    <Space size={[4, 4]} wrap>
      {m.buildings.map((b) => (
        <ToneBadge key={b.id} tone="primary">
          {b.name}
        </ToneBadge>
      ))}
    </Space>
  )

  return (
    <div className="page">
      <PageHeader
        title="Tài khoản quản lý"
        description="Mỗi quản lý chỉ thấy và thao tác dữ liệu của các tòa được gán."
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={() => open('new')}>
            Thêm quản lý
          </Button>
        }
      />

      <ResponsiveTable<Manager>
        rowKey="id"
        data={managers.data?.items}
        loading={managers.isLoading}
        emptyText="Chưa có quản lý nào"
        columns={[
          {
            title: 'Quản lý',
            render: (_, m) => (
              <div>
                <Typography.Text strong>{m.fullName}</Typography.Text>
                <div style={{ color: token.colorTextSecondary }}>{formatPhone(m.phone)}</div>
              </div>
            ),
          },
          { title: 'Tòa phụ trách', render: (_, m) => buildingTags(m) },
          { title: 'Trạng thái', render: (_, m) => status(m) },
          { title: 'Đăng nhập gần nhất', render: (_, m) => formatDateTime(m.lastLoginAt) },
          {
            title: '',
            align: 'right',
            render: (_, m) => (
              <Dropdown menu={actions(m)} trigger={['click']}>
                <Button icon={<MoreOutlined />} aria-label={`Thao tác với ${m.fullName}`} />
              </Dropdown>
            ),
          },
        ]}
        renderCard={(m) => (
          <Space direction="vertical" size={8} style={{ width: '100%' }}>
            <Flex justify="space-between" align="start" gap={8}>
              <div>
                <Typography.Text strong style={{ fontSize: 16 }}>
                  {m.fullName}
                </Typography.Text>
                <div style={{ color: token.colorTextSecondary }}>{formatPhone(m.phone)}</div>
              </div>
              {status(m)}
            </Flex>
            {buildingTags(m)}
            <Dropdown menu={actions(m)} trigger={['click']}>
              <Button block icon={<MoreOutlined />}>
                Thao tác
              </Button>
            </Dropdown>
          </Space>
        )}
      />

      <ResponsiveModal
        open={editing !== null}
        title={editing === 'new' ? 'Thêm quản lý' : 'Sửa thông tin quản lý'}
        okText={editing === 'new' ? 'Tạo tài khoản' : 'Lưu'}
        cancelText="Hủy"
        onOk={() => form.submit()}
        onCancel={() => setEditing(null)}
        confirmLoading={save.isPending}
        forceRender
      >
        <Form<ManagerForm> form={form} layout="vertical" requiredMark="optional" onFinish={(v) => save.mutate(v)}>
          <Form.Item label="Họ tên" name="fullName" rules={[{ required: true, min: 2, message: 'Nhập họ tên' }]}>
            <Input maxLength={100} autoComplete="off" />
          </Form.Item>
          <Form.Item
            label="Số điện thoại"
            name="phone"
            extra="Dùng để đăng nhập"
            rules={[
              { required: true, message: 'Nhập số điện thoại' },
              { pattern: /^(\+?84|0)[\d\s.]{9,13}$/, message: 'Số điện thoại không hợp lệ' },
            ]}
          >
            <Input inputMode="tel" autoComplete="off" />
          </Form.Item>
          <Form.Item label="Email" name="email" rules={[{ type: 'email', message: 'Email không hợp lệ' }]}>
            <Input inputMode="email" autoComplete="off" />
          </Form.Item>
          <Form.Item
            label="Tòa phụ trách"
            name="buildingIds"
            rules={[{ required: true, type: 'array', min: 1, message: 'Chọn ít nhất một tòa' }]}
          >
            <Select
              mode="multiple"
              placeholder="Chọn tòa"
              loading={buildings.isLoading}
              options={buildings.data?.map((b) => ({ value: b.id, label: b.name }))}
            />
          </Form.Item>
        </Form>
      </ResponsiveModal>

      <TempPasswordModal items={temp} onClose={() => setTemp(null)} />
    </div>
  )
}
