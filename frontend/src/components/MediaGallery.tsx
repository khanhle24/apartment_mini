import { Image, Space } from 'antd'
import type { MediaItem } from '../types'

/** Ảnh (bấm để phóng to) và video (có nút phát) đính kèm. */
export default function MediaGallery({ items }: { items: MediaItem[] }) {
  if (!items.length) return null
  const images = items.filter((m) => m.kind === 'IMAGE')
  const videos = items.filter((m) => m.kind === 'VIDEO')
  return (
    <Space direction="vertical" size={12} style={{ width: '100%' }}>
      {images.length > 0 && (
        <Image.PreviewGroup>
          <Space size={8} wrap>
            {images.map((m) => (
              <Image
                key={m.id}
                src={m.url}
                alt="Ảnh đính kèm"
                width={112}
                height={112}
                style={{ objectFit: 'cover', borderRadius: 8 }}
              />
            ))}
          </Space>
        </Image.PreviewGroup>
      )}
      {videos.map((m) => (
        <video
          key={m.id}
          src={m.url}
          controls
          preload="metadata"
          playsInline
          style={{ width: '100%', maxWidth: 480, borderRadius: 8, background: '#000' }}
        />
      ))}
    </Space>
  )
}
