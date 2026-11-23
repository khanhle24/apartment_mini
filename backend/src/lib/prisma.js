import { PrismaClient } from '@prisma/client'

// Lỗi nghiệp vụ (vd. trùng dữ liệu) đã được errorHandler xử lý và ghi log; Prisma chỉ tự log khi phát triển.
const LOG_LEVELS = { production: ['error'], test: [], development: ['warn', 'error'] }

export const prisma = new PrismaClient({
  log: LOG_LEVELS[process.env.NODE_ENV] ?? LOG_LEVELS.development,
})
