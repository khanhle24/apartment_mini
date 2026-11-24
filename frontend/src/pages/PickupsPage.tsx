import { useAuth } from '../auth/AuthContext'
import ManagerPickupsPage from './manager/PickupsPage'
import MyPickupsPage from './tenant/MyPickupsPage'

/** /pickups: người thuê đăng ký giờ, quản lý xem danh sách theo ngày. */
export default function PickupsPage() {
  const { profile } = useAuth()
  return profile?.user.role === 'TENANT' ? <MyPickupsPage /> : <ManagerPickupsPage />
}
