import { Button, Result } from 'antd'
import { ReloadOutlined } from '@ant-design/icons'
import { errorMessage } from '../../api/client'

/** Lỗi tải dữ liệu: nói chuyện gì xảy ra + nút Thử lại (ui-spec mục 2). */
export default function LoadError({
  title = 'Không tải được dữ liệu',
  error,
  onRetry,
}: {
  title?: string
  error?: unknown
  onRetry?: () => void
}) {
  return (
    <Result
      status="warning"
      title={title}
      subTitle={error ? errorMessage(error) : 'Kiểm tra kết nối mạng rồi thử lại.'}
      extra={
        onRetry && (
          <Button icon={<ReloadOutlined />} onClick={onRetry}>
            Thử lại
          </Button>
        )
      }
    />
  )
}
