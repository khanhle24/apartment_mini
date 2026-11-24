import { Link } from 'react-router-dom'
import { Alert, Card, Col, Row, Space, Tag, Typography } from 'antd'
import { useAuth } from '../auth/AuthContext'
import DashboardPanel from '../components/DashboardPanel'
import { menuFor } from '../navigation'
import { RESIDENCY_LABEL, ROLE_LABEL } from '../types'

function greeting() {
  const hour = new Date().getHours()
  if (hour < 11) return 'Chào buổi sáng'
  if (hour < 14) return 'Chào buổi trưa'
  if (hour < 18) return 'Chào buổi chiều'
  return 'Chào buổi tối'
}

export default function HomePage() {
  const { profile } = useAuth()
  if (!profile) return null
  const { user, residency, readOnly, buildings } = profile
  const shortcuts = menuFor(profile).filter((item) => item.path !== '/')

  return (
    <div className="page">
      <Typography.Title level={3} style={{ marginTop: 0, marginBottom: 4 }}>
        {greeting()}, {user.fullName}
      </Typography.Title>
      <Space wrap style={{ marginBottom: 20 }}>
        <Tag color="blue">{ROLE_LABEL[user.role]}</Tag>
        {buildings.map((b) => (
          <Tag key={b.id}>{b.name}</Tag>
        ))}
        {residency && <Tag>Phòng {residency.roomCode}</Tag>}
        {residency && (
          <Tag color={residency.status === 'LEAVING' ? 'orange' : 'green'}>{RESIDENCY_LABEL[residency.status]}</Tag>
        )}
        {residency?.isRepresentative && <Tag color="cyan">Người đại diện phòng</Tag>}
      </Space>

      {readOnly && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 20 }}
          message="Bạn đã chuyển đi"
          description="Tài khoản chỉ còn xem lại hóa đơn cũ và kết quả hoàn cọc."
        />
      )}

      {user.role !== 'TENANT' && buildings.length > 0 && <DashboardPanel />}

      <Row gutter={[16, 16]}>
        {shortcuts.map((item) => (
          <Col key={item.path} xs={24} sm={12} lg={8}>
            <Link to={item.path}>
              <Card hoverable style={{ height: '100%' }}>
                <Space align="start" size={14}>
                  <span className="stat-icon">{item.icon}</span>
                  <div>
                    <Typography.Text strong style={{ fontSize: 16 }}>
                      {item.label}
                    </Typography.Text>
                    <Typography.Paragraph type="secondary" style={{ margin: '4px 0 0' }}>
                      {item.description}
                    </Typography.Paragraph>
                  </div>
                </Space>
              </Card>
            </Link>
          </Col>
        ))}
      </Row>
    </div>
  )
}
