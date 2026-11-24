import { useEffect, useState } from 'react'
import { Button, Tooltip } from 'antd'
import { CheckOutlined, CopyOutlined } from '@ant-design/icons'

/** Nút sao chép: đổi sang ✓ trong 2 giây và báo cho trình đọc màn hình. */
export default function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const t = window.setTimeout(() => setCopied(false), 2000)
    return () => window.clearTimeout(t)
  }, [copied])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      // Trình duyệt chặn clipboard (http, iframe): không làm gì, người dùng vẫn chọn và chép tay được
    }
  }

  return (
    <>
      <Tooltip title={copied ? 'Đã sao chép' : label}>
        <Button
          type="text"
          size="small"
          aria-label={label}
          icon={copied ? <CheckOutlined /> : <CopyOutlined />}
          onClick={copy}
          style={{ minWidth: 32, minHeight: 32 }}
        />
      </Tooltip>
      <span className="sr-only" aria-live="polite">
        {copied ? 'Đã sao chép' : ''}
      </span>
    </>
  )
}
