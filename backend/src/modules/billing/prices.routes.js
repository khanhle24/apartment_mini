import { Router } from 'express'
import { z } from 'zod'
import { periodParam } from '../../lib/schemas.js'
import { validate } from '../../lib/validate.js'
import { requireOnboarded, requireRole } from '../../middleware/auth.js'
import { PRICE_CODES } from './calculate.js'
import * as prices from './prices.service.js'

const router = Router()
router.use(requireOnboarded, requireRole('ADMIN', 'MANAGER'))

const price = z.number().int('Đơn giá phải là số nguyên').min(0).max(10_000_000)
const buildingQuery = z.object({ buildingId: z.coerce.number().int().positive() })

router.get('/', validate({ query: buildingQuery }), async (req, res) => {
  res.json(await prices.getPrices(req.access, req.valid.query.buildingId))
})

router.put(
  '/',
  validate({
    body: z.object({
      buildingId: z.number().int().positive(),
      effectiveFrom: periodParam,
      prices: z.object(Object.fromEntries(PRICE_CODES.map((code) => [code, price]))),
    }),
  }),
  async (req, res) => {
    res.json(await prices.setPrices(req, req.valid.body))
  },
)

export default router
