import { Router } from 'express'
import { z } from 'zod'
import { paginationQuery } from '../../lib/pagination.js'
import { fullName, idParam, optionalEmail, phone } from '../../lib/schemas.js'
import { validate } from '../../lib/validate.js'
import { requireOnboarded, requireRole } from '../../middleware/auth.js'
import * as managers from './managers.service.js'

// Chỉ admin hệ thống quản lý tài khoản quản lý
const router = Router()
router.use(requireOnboarded, requireRole('ADMIN'))

const buildingIds = z.array(z.number().int().positive()).min(1, 'Chọn ít nhất một tòa').max(50)

const createBody = z.object({ fullName, phone, email: optionalEmail, buildingIds })
const updateBody = z
  .object({ fullName, phone, email: optionalEmail, buildingIds, isActive: z.boolean() })
  .partial()
  .refine((body) => Object.values(body).some((v) => v !== undefined), 'Không có gì để cập nhật')

router.get(
  '/',
  validate({ query: paginationQuery.extend({ q: z.string().trim().max(50).optional() }) }),
  async (req, res) => {
    res.json(await managers.listManagers(req.valid.query))
  },
)

router.post('/', validate({ body: createBody }), async (req, res) => {
  res.status(201).json(await managers.createManager(req, req.valid.body))
})

router.patch('/:id', validate({ params: idParam, body: updateBody }), async (req, res) => {
  res.json(await managers.updateManager(req, req.valid.params.id, req.valid.body))
})

export default router
