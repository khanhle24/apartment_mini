import { useState, type ReactNode } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Alert, Button, Card, Divider, Flex, Form, Input, Typography } from 'antd'
import {
  HomeFilled,
  LockOutlined,
  PhoneOutlined,
  SafetyCertificateOutlined,
  SolutionOutlined,
  UserOutlined,
} from '@ant-design/icons'
import { useAuth } from '../auth/AuthContext'
import { api, errorMessage } from '../api/client'
import { space, typography } from '../theme'
import { ROLE_LABEL, type DemoInfo, type Role } from '../types'

const DEMO_ICON: Record<Role, ReactNode> = {
  MANAGER: <SolutionOutlined />,
  TENANT: <UserOutlined />,
  ADMIN: <SafetyCertificateOutlined />,
}

export default function LoginPage() {
  const { profile, login, demoLogin } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [demoRole, setDemoRole] = useState<Role | null>(null)
  // Bản demo công khai: hiện các nút vào thẳng theo vai trò (máy chủ bật bằng DEMO_MODE)
  const { data: demo } = useQuery({
    queryKey: ['auth', 'demo'],
    queryFn: async () => (await api.get<DemoInfo>('/auth/demo')).data,
    staleTime: Infinity,
    retry: false,
  })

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

  async function tryDemo(role: Role) {
    setError(null)
    setDemoRole(role)
    try {
      await demoLogin(role)
      navigate('/', { replace: true })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setDemoRole(null)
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

        {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} role="alert" />}
        {demo?.enabled && demo.accounts && (
          <>
            <Card title="Dùng thử ngay, không cần tài khoản">
              <Flex vertical gap={space.sm}>
                {demo.accounts.map((account) => (
                  <div key={account.role}>
                    <Button
                      block
                      size="large"
                      icon={DEMO_ICON[account.role]}
                      loading={demoRole === account.role}
                      disabled={demoRole !== null && demoRole !== account.role}
                      onClick={() => tryDemo(account.role)}
                    >
                      Vào vai {ROLE_LABEL[account.role]}
                    </Button>
                    <Typography.Text
                      type="secondary"
                      style={{ display: 'block', fontSize: typography.caption.fontSize, marginTop: space.xxs }}
                    >
                      {account.description}
                    </Typography.Text>
                  </div>
                ))}
              </Flex>
            </Card>
            <Divider plain>hoặc đăng nhập bằng tài khoản</Divider>
          </>
        )}
        <Card>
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
