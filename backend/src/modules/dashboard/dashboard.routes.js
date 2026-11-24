import { Router } from 'express'
import { z } from 'zod'
import { periodOf } from '../../lib/time.js'
import { periodParam } from '../../lib/schemas.js'
import { validate } from '../../lib/validate.js'
import { requireOnboarded, requireRole } from '../../middleware/auth.js'
import { getDashboard } from './dashboard.service.js'

// Chỉ admin và quản lý của tòa; người thuê không có quyền
const router = Router()
router.use(requireOnboarded, requireRole('ADMIN', 'MANAGER'))

router.get(
  '/',
  validate({ query: z.object({ buildingId: z.coerce.number().int().positive(), period: periodParam.optional() }) }),
  async (req, res) => {
    const { buildingId, period } = req.valid.query
    res.json(await getDashboard(req.access, { buildingId, period: period ?? periodOf() }))
  },
)

export default router
