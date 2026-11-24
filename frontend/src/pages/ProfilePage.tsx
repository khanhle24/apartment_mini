import { useMutation } from '@tanstack/react-query'
import { App, Button, Card, Descriptions, Form, Input, Typography } from 'antd'
import { useNavigate } from 'react-router-dom'
import { api, errorMessage } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import PageHeader from '../components/PageHeader'
import { ROLE_LABEL } from '../types'
import { formatPhone } from '../utils/format'

interface Values {
  fullName: string
  email: string
  currentPassword?: string
}

/** Hồ sơ cá nhân: tự sửa họ tên và email. Số điện thoại (dùng đăng nhập) chỉ quản lý đổi được. */
export default function ProfilePage() {
  const { profile, reloadProfile } = useAuth()
  const { message } = App.useApp()
  const navigate = useNavigate()
  const [form] = Form.useForm<Values>()
  const emailInput = Form.useWatch('email', form)

  const save = useMutation({
    mutationFn: (values: Values) =>
      api.patch('/users/me', {
        fullName: values.fullName.trim(),
        email: values.email?.trim() ?? '',
        currentPassword: values.currentPassword || undefined,
      }),
    onSuccess: async () => {
      await reloadProfile()
      form.setFieldValue('currentPassword', undefined)
      message.success('Đã lưu hồ sơ')
    },
    onError: (err) => message.error(errorMessage(err)),
  })

  if (!profile) return null
  const { user } = profile

  return (
    <div className="page" style={{ maxWidth: 640 }}>
      <PageHeader title="Hồ sơ của bạn" />

      <Card style={{ marginBottom: 16 }}>
        <Descriptions column={1} size="small">
          <Descriptions.Item label="Số điện thoại đăng nhập">{formatPhone(user.phone)}</Descriptions.Item>
          <Descriptions.Item label="Vai trò">{ROLE_LABEL[user.role]}</Descriptions.Item>
        </Descriptions>
        <Typography.Paragraph type="secondary" style={{ margin: '8px 0 0' }}>
          Muốn đổi số điện thoại, vui lòng liên hệ quản lý tòa nhà.
        </Typography.Paragraph>
      </Card>

      <Card>
        <Form<Values>
          form={form}
          layout="vertical"
          requiredMark="optional"
          initialValues={{ fullName: user.fullName, email: user.email ?? '' }}
          onFinish={(values) => save.mutate(values)}
        >
          <Form.Item label="Họ tên" name="fullName" rules={[{ required: true, min: 2, message: 'Nhập họ tên' }]}>
            <Input maxLength={100} autoComplete="name" />
          </Form.Item>
          <Form.Item
            label="Email"
            name="email"
            extra="Dùng để tự đặt lại mật khẩu khi quên."
            rules={[{ type: 'email', message: 'Email không hợp lệ' }]}
          >
            <Input inputMode="email" autoComplete="email" />
          </Form.Item>
          {(emailInput ?? '').trim().toLowerCase() !== (user.email ?? '') && (
            <Form.Item
              label="Mật khẩu hiện tại"
              name="currentPassword"
              extra="Cần nhập lại mật khẩu để đổi email, nhằm bảo vệ tài khoản của bạn."
              rules={[{ required: true, message: 'Nhập mật khẩu hiện tại' }]}
            >
              <Input.Password autoComplete="current-password" />
            </Form.Item>
          )}
          <Button type="primary" htmlType="submit" loading={save.isPending}>
            Lưu hồ sơ
          </Button>
          <Button type="link" onClick={() => navigate('/change-password')}>
            Đổi mật khẩu
          </Button>
        </Form>
      </Card>
    </div>
  )
}
