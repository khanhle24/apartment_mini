import { useAuth } from '../auth/AuthContext'

/** Dải mảnh trên cùng của bản demo công khai: nhắc người xem đây là dữ liệu giả, tự làm mới mỗi đêm. */
export default function DemoBar() {
  const { profile } = useAuth()
  if (!profile?.demo) return null
  return (
    <div className="ui-demo-bar no-print" role="note">
      <strong>Bản demo</strong> · Dữ liệu giả, tự làm mới lúc 3:00 mỗi đêm. Đổi mật khẩu và tải ảnh đã tắt.
    </div>
  )
}
