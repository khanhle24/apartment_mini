import { Router } from 'express'
import { z } from 'zod'
import { paginationQuery } from '../../lib/pagination.js'
import { idParam, money } from '../../lib/schemas.js'
import { validate } from '../../lib/validate.js'
import { requireOnboarded, requireRole } from '../../middleware/auth.js'
import * as rooms from './rooms.service.js'

// Quản lý phòng: admin và quản lý của tòa
const router = Router()
router.use(requireOnboarded, requireRole('ADMIN', 'MANAGER'))

const nullableNumber = (schema) => z.union([schema, z.null()]).optional()

const roomFields = {
  code: z
    .string()
    .trim()
    .min(1, 'Nhập mã phòng')
    .max(20, 'Mã phòng tối đa 20 ký tự')
    .regex(/^[\p{L}\d\s.\-_/]+$/u, 'Mã phòng chỉ gồm chữ, số và . - _ /'),
  floor: nullableNumber(z.number().int().min(-5).max(200)),
  area: nullableNumber(z.number().positive().max(1000)),
  defaultRent: nullableNumber(money),
  maxPeople: nullableNumber(z.number().int().min(1).max(50)),
  note: z.union([z.string().trim().max(500), z.null()]).optional(),
}

const listQuery = paginationQuery.extend({
  buildingId: z.coerce.number().int().positive(),
  status: z.enum(['VACANT', 'OCCUPIED', 'MAINTENANCE']).optional(),
  q: z.string().trim().max(20).optional(),
})
const createBody = z.object({ buildingId: z.number().int().positive(), ...roomFields })
const updateBody = z
  .object({ ...roomFields, status: z.enum(['VACANT', 'OCCUPIED', 'MAINTENANCE']) })
  .partial()
  .refine((b) => Object.values(b).some((v) => v !== undefined), 'Không có gì để cập nhật')

router.get('/', validate({ query: listQuery }), async (req, res) => {
  res.json(await rooms.listRooms(req.access, req.valid.query))
})

router.get('/:id', validate({ params: idParam }), async (req, res) => {
  res.json(await rooms.getRoom(req.access, req.valid.params.id))
})

router.post('/', validate({ body: createBody }), async (req, res) => {
  res.status(201).json(await rooms.createRoom(req, req.valid.body))
})

router.patch('/:id', validate({ params: idParam, body: updateBody }), async (req, res) => {
  res.json(await rooms.updateRoom(req, req.valid.params.id, req.valid.body))
})

router.delete('/:id', validate({ params: idParam }), async (req, res) => {
  await rooms.deleteRoom(req, req.valid.params.id)
  res.status(204).end()
})

export default router
