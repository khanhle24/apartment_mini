import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Alert, Button, Card, Form, Input, Typography } from 'antd'
import { HomeFilled, LockOutlined, PhoneOutlined } from '@ant-design/icons'
import { useAuth } from '../auth/AuthContext'
import { errorMessage } from '../api/client'

export default function LoginPage() {
  const { profile, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (profile) return <Navigate to="/" replace />

  async function onFinish(values: { phone: string; password: string }) {
    setError(null)
    setSubmitting(true)
    try {
      await login(values.phone, values.password)
      const from = (location.state as { from?: string } | null)?.from
      navigate(from || '/', { replace: true })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="auth-screen">
      <div className="auth-card">
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <span
            className="brand-logo"
            style={{ width: 56, height: 56, fontSize: 28, margin: '0 auto 12px', borderRadius: 16 }}
          >
            <HomeFilled />
          </span>
          <Typography.Title level={1} style={{ margin: 0, fontSize: 24, lineHeight: '32px' }}>
            Chung Cư Mini
          </Typography.Title>
          <Typography.Text type="secondary">Đăng nhập để xem hóa đơn, lịch xe và thông báo</Typography.Text>
        </div>

        <Card>
          {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} />}
          <Form layout="vertical" requiredMark={false} onFinish={onFinish} size="large">
            <Form.Item label="Số điện thoại" name="phone" rules={[{ required: true, message: 'Nhập số điện thoại' }]}>
              <Input prefix={<PhoneOutlined />} placeholder="09xx xxx xxx" inputMode="tel" autoComplete="username" />
            </Form.Item>
            <Form.Item label="Mật khẩu" name="password" rules={[{ required: true, message: 'Nhập mật khẩu' }]}>
              <Input.Password prefix={<LockOutlined />} placeholder="Mật khẩu" autoComplete="current-password" />
            </Form.Item>
            <Button type="primary" htmlType="submit" block loading={submitting}>
              Đăng nhập
            </Button>
          </Form>
        </Card>
        <Typography.Paragraph style={{ textAlign: 'center', marginTop: 16 }}>
          <Link to="/forgot-password">Quên mật khẩu?</Link>
        </Typography.Paragraph>
        <Typography.Paragraph type="secondary" style={{ textAlign: 'center', fontSize: 13 }}>
          Chưa có tài khoản? Liên hệ quản lý tòa nhà.
        </Typography.Paragraph>
      </div>
    </div>
  )
}
