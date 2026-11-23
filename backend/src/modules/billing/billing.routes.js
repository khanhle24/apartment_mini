import { Router } from 'express'
import { z } from 'zod'
import { periodParam } from '../../lib/schemas.js'
import { validate } from '../../lib/validate.js'
import { requireOnboarded, requireRole } from '../../middleware/auth.js'
import * as invoices from './invoices.service.js'
import * as readings from './readings.service.js'

// Chốt số, tạo và phát hành hóa đơn theo tháng: admin và quản lý của tòa
const router = Router()
router.use(requireOnboarded, requireRole('ADMIN', 'MANAGER'))

const buildingId = z.coerce.number().int().positive()
const meterValue = z.number().int('Chỉ số phải là số nguyên').min(0).max(99_999_999)
const replacement = z
  .object({ oldFinal: meterValue, newStart: meterValue })
  .optional()
  .nullable()
  .transform((v) => v ?? undefined)

router.get('/board', validate({ query: z.object({ buildingId, period: periodParam }) }), async (req, res) => {
  res.json(await readings.getBoard(req.access, req.valid.query))
})

router.put(
  '/readings',
  validate({
    body: z.object({
      contractId: z.number().int().positive(),
      period: periodParam,
      electricNew: meterValue,
      waterNew: meterValue,
      // Chỉ cần khi phòng chưa có chỉ số nào (lần đầu)
      electricOld: meterValue.optional(),
      waterOld: meterValue.optional(),
      electricReplacement: replacement,
      waterReplacement: replacement,
      note: z.string().trim().max(200).optional(),
    }),
  }),
  async (req, res) => {
    res.json(await readings.saveReading(req, req.valid.body))
  },
)

const monthBody = z.object({ buildingId: z.number().int().positive(), period: periodParam })

router.post('/generate', validate({ body: monthBody }), async (req, res) => {
  res.json(await invoices.generateInvoices(req, req.valid.body))
})

router.post('/issue-all', validate({ body: monthBody }), async (req, res) => {
  res.json(await invoices.issueAll(req, req.valid.body))
})

export default router
