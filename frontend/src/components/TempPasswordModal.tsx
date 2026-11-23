import { Alert, Modal, Space, Typography } from 'antd'
import { formatPhone } from '../utils/format'

/**
 * Hiện mật khẩu tạm DUY NHẤT một lần sau khi tạo tài khoản / đặt lại mật khẩu.
 * Đóng hộp thoại là không xem lại được (server không lưu mật khẩu gốc).
 */
export default function TempPasswordModal({
  info,
  onClose,
}: {
  info: { fullName: string; phone: string; tempPassword: string } | null
  onClose: () => void
}) {
  return (
    <Modal
      open={Boolean(info)}
      title="Mật khẩu tạm"
      onOk={onClose}
      onCancel={onClose}
      okText="Tôi đã ghi lại"
      cancelButtonProps={{ style: { display: 'none' } }}
      maskClosable={false}
      destroyOnHidden
    >
      {info && (
        <Space direction="vertical" size={16} style={{ width: '100%' }}>
          <Alert
            type="warning"
            showIcon
            message="Mật khẩu này chỉ hiện một lần"
            description="Hãy đưa trực tiếp cho chủ tài khoản. Họ sẽ phải đổi mật khẩu ở lần đăng nhập đầu tiên."
          />
          <div>
            <Typography.Text type="secondary">Tài khoản</Typography.Text>
            <div style={{ fontSize: 16 }}>
              {info.fullName} · {formatPhone(info.phone)}
            </div>
          </div>
          <div>
            <Typography.Text type="secondary">Mật khẩu tạm</Typography.Text>
            <Typography.Paragraph
              copyable={{ text: info.tempPassword, tooltips: ['Sao chép', 'Đã sao chép'] }}
              style={{ fontSize: 26, fontWeight: 700, letterSpacing: 2, margin: 0, fontFamily: 'monospace' }}
            >
              {info.tempPassword}
            </Typography.Paragraph>
          </div>
        </Space>
      )}
    </Modal>
  )
}
