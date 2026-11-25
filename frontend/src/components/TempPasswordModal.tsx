import { Alert, Divider, Space, Typography } from 'antd'
import { ResponsiveModal } from './ui'
import { formatPhone } from '../utils/format'

export interface Credential {
  fullName: string
  phone: string
  tempPassword: string
}

/**
 * Hiện mật khẩu tạm DUY NHẤT một lần sau khi tạo tài khoản / đặt lại mật khẩu.
 * Đóng hộp thoại là không xem lại được (server không lưu mật khẩu gốc).
 */
export default function TempPasswordModal({ items, onClose }: { items: Credential[] | null; onClose: () => void }) {
  return (
    <ResponsiveModal
      open={Boolean(items?.length)}
      title={items && items.length > 1 ? `Mật khẩu tạm của ${items.length} tài khoản mới` : 'Mật khẩu tạm'}
      onOk={onClose}
      onCancel={onClose}
      okText="Tôi đã ghi lại"
      cancelHidden
      maskClosable={false}
      destroyOnHidden
    >
      {items && (
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          <Alert
            type="warning"
            showIcon
            message="Mật khẩu chỉ hiện một lần"
            description="Hãy đưa trực tiếp cho từng người. Họ sẽ phải đổi mật khẩu ở lần đăng nhập đầu tiên."
          />
          {items.map((item, index) => (
            <div key={item.phone}>
              {index > 0 && <Divider style={{ margin: '4px 0 12px' }} />}
              <Typography.Text type="secondary">
                {item.fullName} · {formatPhone(item.phone)}
              </Typography.Text>
              <Typography.Paragraph
                copyable={{ text: item.tempPassword, tooltips: ['Sao chép', 'Đã sao chép'] }}
                style={{ fontSize: 24, fontWeight: 700, letterSpacing: 2, margin: 0, fontFamily: 'monospace' }}
              >
                {item.tempPassword}
              </Typography.Paragraph>
            </div>
          ))}
        </Space>
      )}
    </ResponsiveModal>
  )
}
