import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Alert, App, Button, Card, Form, Input, Typography } from 'antd'
import { useAuth } from '../auth/AuthContext'
import { errorMessage } from '../api/client'

interface Values {
  currentPassword: string
  newPassword: string
  confirm: string
}

export default function ChangePasswordPage() {
  const { profile, changePassword, logout } = useAuth()
  const { message } = App.useApp()
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const forced = Boolean(profile?.user.mustChangePassword)

  async function onFinish(values: Values) {
    setError(null)
    setSubmitting(true)
    try {
      await changePassword(values.currentPassword, values.newPassword)
      message.success('Đã đổi mật khẩu')
      navigate('/', { replace: true })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="auth-screen">
      <div className="auth-card">
        <Card>
          <Typography.Title level={1} style={{ marginTop: 0, fontSize: 20, lineHeight: '28px' }}>
            Đổi mật khẩu
          </Typography.Title>
          {forced && (
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 16 }}
              message="Đây là lần đăng nhập đầu tiên. Vui lòng đặt mật khẩu mới của riêng bạn."
            />
          )}
          {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} />}
          <Form<Values> layout="vertical" requiredMark={false} onFinish={onFinish}>
            <Form.Item
              label="Mật khẩu hiện tại"
              name="currentPassword"
              rules={[{ required: true, message: 'Nhập mật khẩu hiện tại' }]}
            >
              <Input.Password autoComplete="current-password" />
            </Form.Item>
            <Form.Item
              label="Mật khẩu mới"
              name="newPassword"
              extra="Ít nhất 8 ký tự, có cả chữ và số"
              rules={[
                { required: true, message: 'Nhập mật khẩu mới' },
                { min: 8, message: 'Tối thiểu 8 ký tự' },
                { pattern: /(?=.*[A-Za-z])(?=.*\d)/, message: 'Cần có cả chữ và số' },
              ]}
            >
              <Input.Password autoComplete="new-password" />
            </Form.Item>
            <Form.Item
              label="Nhập lại mật khẩu mới"
              name="confirm"
              dependencies={['newPassword']}
              rules={[
                { required: true, message: 'Nhập lại mật khẩu mới' },
                ({ getFieldValue }) => ({
                  validator: (_, value) =>
                    !value || value === getFieldValue('newPassword')
                      ? Promise.resolve()
                      : Promise.reject(new Error('Mật khẩu nhập lại không khớp')),
                }),
              ]}
            >
              <Input.Password autoComplete="new-password" />
            </Form.Item>
            <Button type="primary" htmlType="submit" block loading={submitting}>
              Lưu mật khẩu mới
            </Button>
            <Button
              type="link"
              block
              style={{ marginTop: 8 }}
              onClick={async () => {
                if (forced) {
                  await logout()
                  navigate('/login', { replace: true })
                } else navigate('/')
              }}
            >
              {forced ? 'Đăng xuất' : 'Quay lại'}
            </Button>
          </Form>
        </Card>
      </div>
    </div>
  )
}
