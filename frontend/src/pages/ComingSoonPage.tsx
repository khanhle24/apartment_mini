import { Result, Typography } from 'antd'
import type { NavItem } from '../navigation'

/** Trang tạm cho các chức năng chưa làm — thay dần bằng trang thật theo lộ trình. */
export default function ComingSoonPage({ item }: { item: NavItem }) {
  return (
    <div className="page">
      <Typography.Title level={3} style={{ marginTop: 0 }}>
        {item.label}
      </Typography.Title>
      <Result
        icon={
          <span className="stat-icon" style={{ width: 72, height: 72, fontSize: 32, margin: '0 auto' }}>
            {item.icon}
          </span>
        }
        title="Chức năng đang được xây dựng"
        subTitle={item.description}
      />
    </div>
  )
}
