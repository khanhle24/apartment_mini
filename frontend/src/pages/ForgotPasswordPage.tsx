import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Alert, Button, Card, Form, Input, Result, Typography } from 'antd'
import { MailOutlined } from '@ant-design/icons'
import { api, errorMessage } from '../api/client'

/** Quên mật khẩu: nhập email đã khai trong hồ sơ để nhận link đặt lại. */
export default function ForgotPasswordPage() {
  const [sent, setSent] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function onFinish({ email }: { email: string }) {
    setError(null)
    setSubmitting(true)
    try {
      const res = await api.post<{ message: string }>('/auth/forgot-password', { email })
      setSent(res.data.message)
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
          {sent ? (
            <Result
              status="success"
              title="Đã gửi yêu cầu"
              subTitle={sent}
              extra={<Link to="/login">Quay lại đăng nhập</Link>}
            />
          ) : (
            <>
              <Typography.Title level={1} style={{ marginTop: 0, fontSize: 20, lineHeight: '28px' }}>
                Quên mật khẩu
              </Typography.Title>
              <Typography.Paragraph type="secondary">
                Nhập email bạn đã lưu trong hồ sơ. Chúng tôi sẽ gửi link để đặt mật khẩu mới.
              </Typography.Paragraph>
              {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} role="alert" />}
              <Form layout="vertical" requiredMark={false} onFinish={onFinish} size="large">
                <Form.Item
                  label="Email"
                  name="email"
                  rules={[
                    { required: true, message: 'Nhập email' },
                    { type: 'email', message: 'Email không hợp lệ' },
                  ]}
                >
                  <Input prefix={<MailOutlined aria-hidden />} inputMode="email" autoComplete="email" />
                </Form.Item>
                <Button type="primary" htmlType="submit" block loading={submitting}>
                  Gửi link đặt lại
                </Button>
              </Form>
              <Typography.Paragraph type="secondary" style={{ marginTop: 16, fontSize: 13 }}>
                Chưa khai email? Nhờ quản lý tòa đặt lại mật khẩu giúp bạn.
              </Typography.Paragraph>
              <Link to="/login">Quay lại đăng nhập</Link>
            </>
          )}
        </Card>
      </div>
    </div>
  )
}
