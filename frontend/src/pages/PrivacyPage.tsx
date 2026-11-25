import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Alert, Button, Card, Checkbox, Space, Typography } from 'antd'
import {
  ClockCircleOutlined,
  EyeOutlined,
  FileProtectOutlined,
  IdcardOutlined,
  SafetyCertificateOutlined,
  UserSwitchOutlined,
} from '@ant-design/icons'
import { useAuth } from '../auth/AuthContext'
import { errorMessage } from '../api/client'

interface Section {
  icon: ReactNode
  title: string
  items: string[]
}

/**
 * Nội dung tóm tắt dễ hiểu. Khi có thay đổi lớn về dữ liệu thu thập phải cập nhật trang này
 * (và cân nhắc bắt mọi người đồng ý lại).
 */
const SECTIONS: Section[] = [
  {
    icon: <IdcardOutlined />,
    title: 'Chúng tôi lưu những gì',
    items: [
      'Họ tên, số điện thoại, email (nếu bạn cung cấp) và phòng bạn đang ở.',
      'Biển số xe đã đăng ký gửi, chỉ số điện nước, hóa đơn và lịch sử thanh toán của phòng.',
      'Nội dung bạn tạo: phiếu hỗ trợ (kèm ảnh/video), tin nhắn, bài đăng chợ, lịch lấy xe.',
      'Không lưu số hay ảnh CCCD/CMND, không lưu số thẻ ngân hàng hay mật khẩu ngân hàng.',
    ],
  },
  {
    icon: <FileProtectOutlined />,
    title: 'Dùng để làm gì',
    items: [
      'Tính và gửi hóa đơn hằng tháng, ghi nhận thanh toán.',
      'Sắp xếp xe buổi sáng, xử lý sự cố trong phòng, gửi thông báo của tòa nhà.',
      'Không dùng cho quảng cáo, không bán hay chia sẻ cho bên thứ ba vì mục đích thương mại.',
    ],
  },
  {
    icon: <EyeOutlined />,
    title: 'Ai được xem',
    items: [
      'Quản lý tòa nhà của bạn: thông tin phòng, hóa đơn, xe, phiếu hỗ trợ.',
      'Người cùng phòng: hóa đơn chung của phòng.',
      'Người trong tòa: chỉ tên hiển thị khi bạn nhắn tin hoặc đăng bài chợ.',
      'Dịch vụ kỹ thuật cần thiết để vận hành (máy chủ, lưu ảnh, gửi email) chỉ xử lý dữ liệu theo yêu cầu của hệ thống.',
    ],
  },
  {
    icon: <ClockCircleOutlined />,
    title: 'Lưu trong bao lâu',
    items: [
      'Trong thời gian bạn thuê phòng.',
      'Sau khi chuyển đi: bạn còn xem được hóa đơn và kết quả hoàn cọc trong 2 tháng, các chức năng khác bị khóa. Sau 2 tháng, họ tên, số điện thoại, email của bạn bị xóa khỏi hệ thống; chỉ giữ số liệu tiền để đối soát.',
    ],
  },
  {
    icon: <SafetyCertificateOutlined />,
    title: 'Bảo vệ dữ liệu',
    items: [
      'Mật khẩu được mã hóa một chiều, kể cả quản lý cũng không xem được.',
      'Kết nối được mã hóa (HTTPS); các thao tác quan trọng đều được ghi nhật ký.',
      'Đăng nhập sai nhiều lần, tài khoản sẽ tạm khóa để chống dò mật khẩu.',
    ],
  },
  {
    icon: <UserSwitchOutlined />,
    title: 'Quyền của bạn',
    items: [
      'Xem lại thông tin của mình bất cứ lúc nào trong ứng dụng.',
      'Yêu cầu sửa thông tin sai hoặc xóa dữ liệu khi không còn cần thiết: liên hệ quản lý tòa nhà.',
      'Rút lại sự đồng ý: liên hệ quản lý tòa nhà (khi đó bạn không dùng được ứng dụng nữa).',
    ],
  },
]

export default function PrivacyPage() {
  const { profile, acceptPrivacy, logout } = useAuth()
  const navigate = useNavigate()
  const [agreed, setAgreed] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const alreadyAccepted = Boolean(profile?.user.privacyAcceptedAt)

  async function onAccept() {
    setError(null)
    setSubmitting(true)
    try {
      await acceptPrivacy()
      navigate('/', { replace: true })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="auth-screen" style={{ alignItems: 'start' }}>
      <div style={{ width: '100%', maxWidth: 680 }}>
        <Card>
          <Typography.Title level={1} style={{ marginTop: 0, fontSize: 22, lineHeight: '30px' }}>
            Thông báo quyền riêng tư
          </Typography.Title>
          <Typography.Paragraph type="secondary" style={{ fontSize: 16 }}>
            Trước khi bắt đầu, vui lòng đọc cách ứng dụng Chung Cư Mini dùng thông tin của bạn. Tóm tắt ngắn gọn bên
            dưới.
          </Typography.Paragraph>

          <Space direction="vertical" size={20} style={{ width: '100%', margin: '8px 0 24px' }}>
            {SECTIONS.map((section) => (
              <section key={section.title} style={{ display: 'flex', gap: 14 }}>
                <span className="stat-icon" aria-hidden="true">
                  {section.icon}
                </span>
                <div style={{ minWidth: 0 }}>
                  <Typography.Title level={2} style={{ margin: '2px 0 6px', fontSize: 16, lineHeight: '24px' }}>
                    {section.title}
                  </Typography.Title>
                  <ul className="privacy-list">
                    {section.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              </section>
            ))}
          </Space>

          {alreadyAccepted ? (
            <Space direction="vertical" style={{ width: '100%' }}>
              <Alert
                type="success"
                showIcon
                message={`Bạn đã đồng ý ngày ${new Date(profile!.user.privacyAcceptedAt!).toLocaleDateString('vi-VN')}.`}
              />
              <Button block onClick={() => navigate('/')}>
                Quay lại
              </Button>
            </Space>
          ) : (
            <Space direction="vertical" size={16} style={{ width: '100%' }}>
              {error && <Alert type="error" showIcon message={error} role="alert" />}
              <Checkbox checked={agreed} onChange={(e) => setAgreed(e.target.checked)} style={{ fontSize: 16 }}>
                Tôi đã đọc và đồng ý để Chung Cư Mini xử lý thông tin của tôi như trên.
              </Checkbox>
              <Button type="primary" size="large" block disabled={!agreed} loading={submitting} onClick={onAccept}>
                Đồng ý và tiếp tục
              </Button>
              <Button
                type="link"
                block
                onClick={async () => {
                  await logout()
                  navigate('/login', { replace: true })
                }}
              >
                Không đồng ý, đăng xuất
              </Button>
            </Space>
          )}
        </Card>
      </div>
    </div>
  )
}
