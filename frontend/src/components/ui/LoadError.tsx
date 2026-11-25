import { Alert, Button, Result } from 'antd'
import { ReloadOutlined } from '@ant-design/icons'
import { errorMessage } from '../../api/client'

/**
 * Lỗi tải dữ liệu: nói chuyện gì xảy ra + nút Thử lại (ui-spec mục 2).
 * compact: dạng gọn để đặt trong một thẻ (Alert); mặc định: cả trang (Result).
 */
export default function LoadError({
  title = 'Không tải được dữ liệu',
  error,
  onRetry,
  compact,
}: {
  title?: string
  error?: unknown
  onRetry?: () => void
  compact?: boolean
}) {
  const detail = error ? errorMessage(error) : 'Kiểm tra kết nối mạng rồi thử lại.'
  const retry = onRetry && (
    <Button size={compact ? 'small' : 'middle'} icon={<ReloadOutlined />} onClick={onRetry}>
      Thử lại
    </Button>
  )

  if (compact) return <Alert type="warning" showIcon message={title} description={detail} action={retry} />
  return <Result status="warning" title={title} subTitle={detail} extra={retry} />
}
