import { Prisma } from '@prisma/client'
import { HttpError } from '../lib/errors.js'

export function notFoundHandler(_req, res) {
  res.status(404).json({ error: 'Không tìm thấy đường dẫn API' })
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(error, _req, res, _next) {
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
  console.error(error)
  res.status(500).json({ error: 'Máy chủ gặp lỗi. Vui lòng thử lại sau.' })
}
