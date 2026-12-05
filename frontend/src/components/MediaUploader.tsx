import { useState } from 'react'
import { App, Upload, type UploadFile } from 'antd'
import { PlusOutlined } from '@ant-design/icons'
import { api, errorMessage } from '../api/client'
import type { MediaItem } from '../types'
import { compressImage } from '../utils/compressImage'

const IMAGE_MAX = 10 * 1024 * 1024
const VIDEO_MAX = 50 * 1024 * 1024

interface Props {
  /** Số tệp tối đa */
  max: number
  /** Chỉ cho chọn ảnh (thông báo tòa) */
  imagesOnly?: boolean
  /** Quản lý / admin tải vào tòa này; người thuê để trống (tòa lấy từ nơi ở) */
  buildingId?: number
  /** Id các tệp đã tải lên (gửi kèm khi tạo phiếu / thông báo) */
  onChange: (ids: number[]) => void
  onBusyChange?: (busy: boolean) => void
}

/**
 * Chọn ảnh / video và tải lên ngay (có thanh tiến độ); trả về danh sách id tệp đã tải xong.
 * Tệp bỏ dở (không gửi) được server tự dọn sau 24 giờ.
 */
export default function MediaUploader({ max, imagesOnly, buildingId, onChange, onBusyChange }: Props) {
  const { message } = App.useApp()
  const [files, setFiles] = useState<UploadFile<MediaItem>[]>([])

  const sync = (next: UploadFile<MediaItem>[]) => {
    setFiles(next)
    onChange(next.flatMap((f) => (f.status === 'done' && f.response ? [f.response.id] : [])))
    onBusyChange?.(next.some((f) => f.status === 'uploading'))
  }

  return (
    <Upload
      listType="picture-card"
      accept={
        imagesOnly
          ? 'image/jpeg,image/png,image/webp'
          : 'image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm'
      }
      fileList={files}
      maxCount={max}
      multiple
      onChange={({ fileList }) => sync(fileList)}
      beforeUpload={async (file) => {
        const isVideo = file.type.startsWith('video/')
        if (imagesOnly && isVideo) {
          message.error('Chỉ đính kèm được ảnh')
          return Upload.LIST_IGNORE
        }
        // Ảnh được thu nhỏ trên máy trước: ảnh gốc hơn 10MB nén xong vẫn có thể gửi được
        const upload = isVideo ? file : await compressImage(file)
        if (upload.size > (isVideo ? VIDEO_MAX : IMAGE_MAX)) {
          message.error(isVideo ? 'Video quá lớn (tối đa 50MB)' : 'Ảnh quá lớn (tối đa 10MB)')
          return Upload.LIST_IGNORE
        }
        return upload
      }}
      customRequest={async ({ file, onProgress, onSuccess, onError }) => {
        const form = new FormData()
        if (buildingId) form.append('buildingId', String(buildingId))
        form.append('file', file as File)
        try {
          const res = await api.post<MediaItem>('/media', form, {
            onUploadProgress: (e) => e.total && onProgress?.({ percent: Math.round((e.loaded / e.total) * 100) }),
          })
          onSuccess?.(res.data)
        } catch (err) {
          message.error(errorMessage(err, 'Không tải được tệp'))
          onError?.(err as Error)
        }
      }}
      onRemove={async (file) => {
        // Bỏ tệp đã tải lên mà chưa gửi: xóa luôn trên máy chủ
        if (file.response?.id) await api.delete(`/media/${file.response.id}`).catch(() => undefined)
        return true
      }}
    >
      {files.length >= max ? null : (
        <div>
          <PlusOutlined />
          <div style={{ marginTop: 8 }}>{imagesOnly ? 'Thêm ảnh' : 'Ảnh / video'}</div>
        </div>
      )}
    </Upload>
  )
}
