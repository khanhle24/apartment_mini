import { Router } from 'express'
import multer from 'multer'
import { badRequest } from '../../lib/errors.js'
import { VIDEO_MAX_BYTES } from '../../lib/mediaSniff.js'
import { idParam } from '../../lib/schemas.js'
import { verifyMediaSignature } from '../../lib/signedMedia.js'
import { ensureStorage, removeTemp, tmpDir } from '../../lib/storage.js'
import { validate } from '../../lib/validate.js'
import { requireActiveResident, requireOnboarded } from '../../middleware/auth.js'
import * as media from './media.service.js'

// ───────── Tải tệp về: công khai nhưng bắt buộc có chữ ký còn hạn (đường dẫn do API chi tiết trả về) ─────────
export const mediaDeliveryRouter = Router()

mediaDeliveryRouter.get('/:id', async (req, res) => {
  const id = Number(req.params.id)
  const { exp, sig } = req.query
  const notFound = () => res.status(404).json({ error: 'Không tìm thấy tệp' })
  // Mọi lý do từ chối đều trả 404 giống nhau: không cho dò xem tệp nào tồn tại
  if (!Number.isInteger(id) || !verifyMediaSignature(id, exp, sig)) return notFound()
  const file = await media.findForDelivery(id)
  if (!file) return notFound()
  res.sendFile(
    file.path,
    {
      headers: { 'Content-Type': file.mime, 'Cache-Control': 'private, max-age=300', 'Content-Disposition': 'inline' },
    },
    (error) => {
      if (error && !res.headersSent) notFound()
    },
  )
})

// ───────── Tải lên (cần đăng nhập) ─────────
export const mediaRouter = Router()
mediaRouter.use(requireOnboarded, requireActiveResident)

const uploader = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => ensureStorage().then(() => cb(null, tmpDir()), cb),
    // Tên tạm do server đặt, không dùng tên người dùng gửi
    filename: (_req, _file, cb) => cb(null, `${Date.now()}-${Math.random().toString(36).slice(2)}`),
  }),
  limits: { fileSize: VIDEO_MAX_BYTES, files: 1, fields: 2, parts: 4 },
})

mediaRouter.post(
  '/',
  (req, res, next) => {
    uploader.single('file')(req, res, (error) => {
      if (error?.code === 'LIMIT_FILE_SIZE') return next(badRequest('Tệp quá lớn (ảnh tối đa 10MB, video tối đa 50MB)'))
      if (error) return next(badRequest('Tải tệp không thành công'))
      if (!req.file) return next(badRequest('Chưa chọn tệp'))
      next()
    })
  },
  async (req, res) => {
    const buildingId = Number(req.body?.buildingId) || undefined
    try {
      const saved = await media.upload(req.access, { tempPath: req.file.path, size: req.file.size, buildingId })
      res.status(201).json(media.mediaView(saved))
    } catch (error) {
      await removeTemp(req.file.path)
      throw error
    }
  },
)

mediaRouter.delete('/:id', validate({ params: idParam }), async (req, res) => {
  await media.deletePending(req.access, req.valid.params.id)
  res.status(204).end()
})
