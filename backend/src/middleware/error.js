import { Prisma } from '@prisma/client'
import { HttpError } from '../lib/errors.js'

export function notFoundHandler(_req, res) {
  res.status(404).json({ error: 'Không tìm thấy đường dẫn API' })
}

/**
 * Định dạng lỗi thống nhất cho mọi API: { error: string, details?: [{ path, message }] }
 * Lỗi không lường trước chỉ trả thông báo chung — chi tiết chỉ nằm trong log server.
 */
export function errorHandler(error, req, res, _next) {
  if (error instanceof HttpError) {
    return res.status(error.status).json({ error: error.message, details: error.details })
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') return res.status(409).json({ error: 'Dữ liệu bị trùng' })
    if (error.code === 'P2025') return res.status(404).json({ error: 'Không tìm thấy dữ liệu' })
  }
  if (error?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'JSON không hợp lệ' })
  }
  if (error?.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Dữ liệu gửi lên quá lớn' })
  }
  req.log?.error({ err: error }, 'Lỗi không lường trước')
  res.status(500).json({ error: 'Máy chủ gặp lỗi. Vui lòng thử lại sau.' })
}
