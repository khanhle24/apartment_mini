import type { NavItem } from '../navigation'
import { EmptyState, PageHeader } from '../components/ui'

/** Trang tạm cho các chức năng chưa làm — thay dần bằng trang thật theo lộ trình. */
export default function ComingSoonPage({ item }: { item: NavItem }) {
  return (
    <div className="page">
      <PageHeader title={item.label} />
      <EmptyState icon={item.icon} title="Chức năng đang được xây dựng" description={item.description} />
    </div>
  )
}
