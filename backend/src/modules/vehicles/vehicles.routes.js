import { Router } from 'express'
import { z } from 'zod'
import { paginationQuery } from '../../lib/pagination.js'
import { idParam } from '../../lib/schemas.js'
import { validate } from '../../lib/validate.js'
import { requireActiveResident, requireOnboarded, requireRole } from '../../middleware/auth.js'
import * as vehicles from './vehicles.service.js'

const plateBody = {
  plate: z.string().trim().min(5, 'Nhập biển số').max(20),
  description: z.string().trim().max(100).optional(),
}

// ───────── Quản lý / admin: /api/vehicles ─────────
export const staffRouter = Router()
staffRouter.use(requireOnboarded, requireRole('ADMIN', 'MANAGER'))

staffRouter.get(
  '/',
  validate({
    query: paginationQuery.extend({
      buildingId: z.coerce.number().int().positive(),
      status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'INACTIVE']).optional(),
    }),
  }),
  async (req, res) => {
    res.json(await vehicles.listVehicles(req.access, req.valid.query))
  },
)

staffRouter.post(
  '/',
  validate({ body: z.object({ memberId: z.number().int().positive(), ...plateBody }) }),
  async (req, res) => {
    res.status(201).json(await vehicles.addVehicleByStaff(req, req.valid.body))
  },
)

for (const kind of ['approve', 'reject', 'deactivate']) {
  staffRouter.post(
    `/:id/${kind}`,
    validate({ params: idParam, body: z.object({ reason: z.string().trim().max(200).optional() }) }),
    async (req, res) => {
      res.json(await vehicles.changeVehicleStatus(req, req.valid.params.id, kind, req.valid.body.reason))
    },
  )
}

// ───────── Người thuê: /api/me/vehicles ─────────
export const myRouter = Router()
myRouter.use(requireOnboarded, requireRole('TENANT'), requireActiveResident)

myRouter.get('/', async (req, res) => {
  res.json(await vehicles.listMyVehicles(req.access))
})

myRouter.post('/', validate({ body: z.object(plateBody) }), async (req, res) => {
  res.status(201).json(await vehicles.registerMyVehicle(req, req.valid.body))
})

myRouter.delete('/:id', validate({ params: idParam }), async (req, res) => {
  await vehicles.cancelMyVehicle(req, req.valid.params.id)
  res.status(204).end()
})
