import { useEffect, useState } from 'react'
import { App, Alert, Button, Flex, Typography } from 'antd'
import { BellOutlined } from '@ant-design/icons'
import { errorMessage } from '../api/client'
import { disablePush, enablePush, getPushState, type PushState } from '../push/push'

const HINT: Partial<Record<PushState, string>> = {
  unsupported: 'Trình duyệt này chưa hỗ trợ thông báo đẩy. Bạn vẫn nhận thông báo khi mở app.',
  'needs-install':
    'Trên iPhone/iPad, hãy bấm nút Chia sẻ → "Thêm vào Màn hình chính", mở app từ biểu tượng đó rồi bật thông báo đẩy (cần iOS 16.4 trở lên).',
  'server-off': 'Máy chủ chưa bật thông báo đẩy. Bạn vẫn nhận thông báo khi mở app.',
  blocked: 'Bạn đã chặn thông báo cho trang này. Hãy cho phép lại trong cài đặt của trình duyệt rồi tải lại trang.',
}

/** Bật / tắt thông báo đẩy (Web Push) cho riêng thiết bị đang dùng. */
export default function PushCard() {
  const { message } = App.useApp()
  const [state, setState] = useState<PushState | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    getPushState()
      .then(setState)
      .catch(() => setState('unsupported'))
  }, [])

  if (!state) return null

  const toggle = async () => {
    setBusy(true)
    try {
      if (state === 'on') {
        await disablePush()
        message.success('Đã tắt thông báo đẩy trên thiết bị này')
      } else {
        await enablePush()
        message.success('Đã bật thông báo đẩy trên thiết bị này')
      }
      setState(await getPushState())
    } catch (err) {
      message.error(err instanceof Error && !('response' in err) ? err.message : errorMessage(err))
      setState(await getPushState().catch(() => 'unsupported' as const))
    } finally {
      setBusy(false)
    }
  }

  const hint = HINT[state]
  if (hint) {
    return (
      <Alert
        type="info"
        showIcon
        icon={<BellOutlined />}
        message="Thông báo đẩy"
        description={hint}
        style={{ marginBottom: 16 }}
      />
    )
  }

  return (
    <Alert
      type={state === 'on' ? 'success' : 'info'}
      showIcon
      icon={<BellOutlined />}
      style={{ marginBottom: 16 }}
      message={
        <Flex justify="space-between" align="center" gap={12} wrap>
          <div>
            <Typography.Text strong>
              {state === 'on' ? 'Thông báo đẩy đang bật trên thiết bị này' : 'Nhận thông báo ngay cả khi không mở app'}
            </Typography.Text>
            <div>
              <Typography.Text type="secondary">
                Thông báo đẩy chỉ nêu sự việc (ví dụ "Có hóa đơn tháng 11"), không kèm số tiền.
              </Typography.Text>
            </div>
          </div>
          <Button type={state === 'on' ? 'default' : 'primary'} loading={busy} onClick={toggle}>
            {state === 'on' ? 'Tắt' : 'Bật thông báo đẩy'}
          </Button>
        </Flex>
      }
    />
  )
}
