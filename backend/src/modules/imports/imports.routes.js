import { Router } from 'express'
import multer from 'multer'
import { z } from 'zod'
import { badRequest } from '../../lib/errors.js'
import { validate } from '../../lib/validate.js'
import { assertBuildingAccess, requireOnboarded, requireRole } from '../../middleware/auth.js'
import { buildTemplate } from './excel.js'
import * as imports from './imports.service.js'

const router = Router()
router.use(requireOnboarded, requireRole('ADMIN', 'MANAGER'))

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const upload = multer({
  storage: multer.memoryStorage(), // không ghi file ra đĩa
  limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 5 },
})

/** Nhận đúng 1 file .xlsx ≤ 2MB; kiểm tra cả chữ ký file (zip "PK"), không chỉ đuôi tên. */
function receiveXlsx(req, res, next) {
  upload.single('file')(req, res, (error) => {
    if (error?.code === 'LIMIT_FILE_SIZE') return next(badRequest('File quá lớn (tối đa 2MB)'))
    if (error) return next(badRequest('Tải file không thành công'))
    const file = req.file
    if (!file) return next(badRequest('Chưa chọn file'))
    const looksXlsx =
      file.originalname.toLowerCase().endsWith('.xlsx') &&
      [XLSX_MIME, 'application/octet-stream'].includes(file.mimetype)
    const zipSignature = file.buffer.length > 4 && file.buffer[0] === 0x50 && file.buffer[1] === 0x4b
    if (!looksXlsx || !zipSignature) return next(badRequest('Chỉ nhận file Excel .xlsx'))
    next()
  })
}

const buildingQuery = z.object({ buildingId: z.coerce.number().int().positive() })

router.get('/template', validate({ query: buildingQuery }), async (req, res) => {
  assertBuildingAccess(req.access, req.valid.query.buildingId)
  res.setHeader('Content-Type', XLSX_MIME)
  res.setHeader('Content-Disposition', 'attachment; filename="mau-nhap-phong-nguoi-thue.xlsx"')
  res.send(await buildTemplate())
})

router.post('/preview', validate({ query: buildingQuery }), receiveXlsx, async (req, res) => {
  res.json(await imports.preview(req.access, req.valid.query.buildingId, req.file.buffer))
})

router.post('/commit', validate({ query: buildingQuery }), receiveXlsx, async (req, res) => {
  res.status(201).json(await imports.commit(req, req.valid.query.buildingId, req.file.buffer))
})

export default router
