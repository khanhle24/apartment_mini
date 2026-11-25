import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Alert, App, Button, Card, Form, Input, Result, Typography } from 'antd'
import { api, errorMessage } from '../api/client'

interface Values {
  newPassword: string
  confirm: string
}

/** Đặt mật khẩu mới từ link trong email (…/reset-password?token=…). */
export default function ResetPasswordPage() {
  const { message } = App.useApp()
  const navigate = useNavigate()
  // Đọc token một lần rồi xóa khỏi thanh địa chỉ, tránh lộ qua lịch sử trình duyệt / chia sẻ màn hình
  const [token] = useState(() => new URLSearchParams(window.location.search).get('token'))
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (token) window.history.replaceState(null, '', '/reset-password')
  }, [token])

  async function onFinish(values: Values) {
    setError(null)
    setSubmitting(true)
    try {
      await api.post('/auth/reset-password', { token, newPassword: values.newPassword })
      message.success('Đã đặt mật khẩu mới. Hãy đăng nhập lại.')
      navigate('/login', { replace: true })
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
          {!token ? (
            <Result
              status="warning"
              title="Link không hợp lệ"
              subTitle="Hãy mở đúng link trong email, hoặc yêu cầu link mới."
              extra={<Link to="/forgot-password">Yêu cầu link mới</Link>}
            />
          ) : (
            <>
              <Typography.Title level={1} style={{ marginTop: 0, fontSize: 20, lineHeight: '28px' }}>
                Đặt mật khẩu mới
              </Typography.Title>
              {error && (
                <Alert
                  type="error"
                  showIcon
                  role="alert"
                  style={{ marginBottom: 16 }}
                  message={error}
                  action={<Link to="/forgot-password">Link mới</Link>}
                />
              )}
              <Form<Values> layout="vertical" requiredMark={false} onFinish={onFinish}>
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
              </Form>
            </>
          )}
        </Card>
      </div>
    </div>
  )
}
