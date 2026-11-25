import { Link } from 'react-router-dom'
import { Alert, Col, Row } from 'antd'
import { RightOutlined } from '@ant-design/icons'
import { useAuth } from '../auth/AuthContext'
import DashboardPanel from '../components/DashboardPanel'
import { PageHeader } from '../components/ui'
import { menuFor } from '../navigation'
import { ROLE_LABEL } from '../types'
import TenantHome from './tenant/TenantHome'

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
  const { user, readOnly, buildings } = profile

  // Người thuê đang ở: bảng tóm tắt (hóa đơn, lịch xe, việc đang chờ, thông báo)
  if (user.role === 'TENANT' && !readOnly) return <TenantHome />

  // Quản lý (và admin nếu có tòa): bảng điều khiển như trước
  const showDashboard = user.role !== 'TENANT' && buildings.length > 0
  // Admin và người đã chuyển đi: lối tắt tới các mục được dùng
  const shortcuts = showDashboard ? [] : menuFor(profile).filter((item) => item.path !== '/')

  return (
    <div className="page">
      <PageHeader
        title={`${greeting()}, ${user.fullName.trim().split(/\s+/).pop()}`}
        description={[ROLE_LABEL[user.role], ...buildings.map((b) => b.name)].join(' · ')}
      />

      {readOnly && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 24 }}
          message="Bạn đã chuyển đi"
          description="Tài khoản chỉ còn xem lại hóa đơn cũ và kết quả hoàn cọc."
        />
      )}

      {showDashboard && <DashboardPanel />}

      {shortcuts.length > 0 && (
        <Row gutter={[16, 16]}>
          {shortcuts.map((item) => (
            <Col key={item.path} xs={24} sm={12} lg={8}>
              <Link to={item.path} className="ui-row-card ui-link-row" style={{ alignItems: 'flex-start' }}>
                <span className="stat-icon" aria-hidden="true">
                  {item.icon}
                </span>
                <span className="ui-link-row__text">
                  <strong>{item.label}</strong>
                  <span className="ui-link-row__meta">{item.description}</span>
                </span>
                <RightOutlined aria-hidden className="ui-link-row__chev" style={{ alignSelf: 'center' }} />
              </Link>
            </Col>
          ))}
        </Row>
      )}
    </div>
  )
}
