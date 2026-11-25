import type { ReactNode } from 'react'
import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { LeftOutlined } from '@ant-design/icons'

/**
 * Tiêu đề trang (h1) + mô tả ngắn + các nút hành động.
 * Trên điện thoại, nút chính duy nhất xuống dòng và rộng hết chiều ngang.
 * Đặt luôn document.title để tab trình duyệt và trình đọc màn hình biết đang ở trang nào.
 */
export default function PageHeader({
  title,
  description,
  extra,
  back,
}: {
  title: string
  description?: ReactNode
  extra?: ReactNode
  /** Link quay lại phía trên tiêu đề (trang chi tiết) */
  back?: { to: string; label: string }
}) {
  useEffect(() => {
    document.title = `${title} · Chung Cư Mini`
    // Rời trang thì trả lại tên chung, để trang không có PageHeader (chat, 404…) không giữ tên trang cũ
    return () => {
      document.title = 'Chung Cư Mini'
    }
  }, [title])

  return (
    <header className="ui-page-header">
      <div className="ui-page-header__main">
        {back && (
          <Link to={back.to} className="ui-page-header__back">
            <LeftOutlined aria-hidden="true" />
            {back.label}
          </Link>
        )}
        <h1 className="ui-page-header__title">{title}</h1>
        {description && <div className="ui-page-header__desc">{description}</div>}
      </div>
      {extra && <div className="ui-page-header__extra">{extra}</div>}
    </header>
  )
}
