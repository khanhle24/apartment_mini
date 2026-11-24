import { Router } from 'express'
import { z } from 'zod'
import { dateOnly } from '../../lib/schemas.js'
import { validate } from '../../lib/validate.js'
import { requireActiveResident, requireOnboarded, requireRole } from '../../middleware/auth.js'
import * as pickups from './pickups.service.js'

// ───────── Người thuê: đăng ký giờ lấy xe của chính mình ─────────
export const myRouter = Router()
myRouter.use(requireOnboarded, requireRole('TENANT'), requireActiveResident)

const vehicleParam = z.object({ vehicleId: z.coerce.number().int().positive() })

myRouter.get('/', async (req, res) => {
  res.json(await pickups.mine(req.access))
})

myRouter.put(
  '/:vehicleId',
  validate({ params: vehicleParam, body: z.object({ time: z.string().regex(/^\d{2}:\d{2}$/, 'Giờ không hợp lệ') }) }),
  async (req, res) => {
    res.json(await pickups.setMine(req, req.valid.params.vehicleId, req.valid.body.time))
  },
)

myRouter.delete('/:vehicleId', validate({ params: vehicleParam }), async (req, res) => {
  res.json(await pickups.cancelMine(req, req.valid.params.vehicleId))
})

// ───────── Quản lý: danh sách theo ngày ─────────
export const staffRouter = Router()
staffRouter.use(requireOnboarded, requireRole('ADMIN', 'MANAGER'))

staffRouter.get(
  '/',
  validate({ query: z.object({ buildingId: z.coerce.number().int().positive(), date: dateOnly.optional() }) }),
  async (req, res) => {
    res.json(await pickups.listForDay(req.access, req.valid.query))
  },
)
