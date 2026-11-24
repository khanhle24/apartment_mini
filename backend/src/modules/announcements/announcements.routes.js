import { Router } from 'express'
import { z } from 'zod'
import { paginationQuery } from '../../lib/pagination.js'
import { idParam } from '../../lib/schemas.js'
import { validate } from '../../lib/validate.js'
import { requireActiveResident, requireOnboarded, requireRole } from '../../middleware/auth.js'
import * as announcements from './announcements.service.js'

const router = Router()
router.use(requireOnboarded)

const title = z.string().trim().min(2, 'Nhập tiêu đề').max(120)
const body = z.string().trim().min(1, 'Nhập nội dung').max(5000)

// Mọi vai trò xem được; người thuê phải đang ở (tòa lấy từ lượt ở)
router.get(
  '/',
  requireActiveResident,
  validate({ query: paginationQuery.extend({ buildingId: z.coerce.number().int().positive().optional() }) }),
  async (req, res) => {
    res.json(await announcements.list(req.access, req.valid.query))
  },
)

router.post(
  '/',
  requireRole('ADMIN', 'MANAGER'),
  validate({
    body: z.object({
      buildingId: z.number().int().positive(),
      title,
      body,
      pinned: z.boolean().default(false),
      imageId: z.number().int().positive().optional(),
    }),
  }),
  async (req, res) => {
    res.status(201).json(await announcements.create(req, req.valid.body))
  },
)

router.patch(
  '/:id',
  requireRole('ADMIN', 'MANAGER'),
  validate({
    params: idParam,
    body: z
      .object({
        title: title.optional(),
        body: body.optional(),
        pinned: z.boolean().optional(),
        imageId: z.number().int().positive().nullable().optional(),
      })
      .refine((v) => Object.keys(v).length > 0, 'Không có gì để cập nhật'),
  }),
  async (req, res) => {
    res.json(await announcements.update(req, req.valid.params.id, req.valid.body))
  },
)

router.delete('/:id', requireRole('ADMIN', 'MANAGER'), validate({ params: idParam }), async (req, res) => {
  await announcements.remove(req, req.valid.params.id)
  res.status(204).end()
})

export default router
