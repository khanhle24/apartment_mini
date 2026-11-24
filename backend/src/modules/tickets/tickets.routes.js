import { Router } from 'express'
import { z } from 'zod'
import { paginationQuery } from '../../lib/pagination.js'
import { idParam } from '../../lib/schemas.js'
import { validate } from '../../lib/validate.js'
import { requireActiveResident, requireOnboarded, requireRole } from '../../middleware/auth.js'
import * as tickets from './tickets.service.js'

const router = Router()
router.use(requireOnboarded, requireActiveResident)

const CATEGORY = z.enum(['ELECTRICITY', 'WATER', 'EQUIPMENT', 'INTERNET', 'OTHER'])
const PRIORITY = z.enum(['NORMAL', 'URGENT'])
const STATUS = z.enum(['NEW', 'IN_PROGRESS', 'DONE', 'REJECTED'])

router.get(
  '/',
  validate({
    query: paginationQuery.extend({
      // Người thuê không cần (tòa lấy từ lượt ở); quản lý / admin phải chỉ rõ tòa
      buildingId: z.coerce.number().int().positive().optional(),
      status: STATUS.optional(),
      category: CATEGORY.optional(),
      priority: PRIORITY.optional(),
      q: z.string().trim().max(60).optional(),
    }),
  }),
  async (req, res) => {
    res.json(await tickets.list(req.access, req.valid.query))
  },
)

router.post(
  '/',
  requireRole('TENANT'),
  validate({
    body: z.object({
      title: z.string().trim().min(3, 'Nhập tiêu đề (ít nhất 3 ký tự)').max(120),
      description: z.string().trim().min(3, 'Hãy mô tả sự cố').max(4000),
      category: CATEGORY.default('OTHER'),
      priority: PRIORITY.default('NORMAL'),
      mediaIds: z.array(z.number().int().positive()).max(tickets.MAX_ATTACHMENTS, 'Tối đa 5 tệp đính kèm').default([]),
    }),
  }),
  async (req, res) => {
    res.status(201).json(await tickets.create(req, req.valid.body))
  },
)

router.get('/:id', validate({ params: idParam }), async (req, res) => {
  res.json(await tickets.get(req.access, req.valid.params.id))
})

router.post(
  '/:id/comments',
  validate({ params: idParam, body: z.object({ body: z.string().trim().min(1, 'Nhập nội dung').max(1000) }) }),
  async (req, res) => {
    res.status(201).json(await tickets.addComment(req, req.valid.params.id, req.valid.body.body))
  },
)

router.post(
  '/:id/rating',
  requireRole('TENANT'),
  validate({
    params: idParam,
    body: z.object({ rating: z.number().int().min(1).max(5), comment: z.string().trim().max(300).optional() }),
  }),
  async (req, res) => {
    res.json(await tickets.rate(req, req.valid.params.id, req.valid.body))
  },
)

router.post(
  '/:id/status',
  requireRole('ADMIN', 'MANAGER'),
  validate({
    params: idParam,
    body: z.object({
      action: z.enum(['start', 'done', 'reject']),
      reason: z.string().trim().min(3, 'Lý do quá ngắn').max(300).optional(),
    }),
  }),
  async (req, res) => {
    res.json(await tickets.changeStatus(req, req.valid.params.id, req.valid.body))
  },
)

router.put(
  '/:id/appointment',
  requireRole('ADMIN', 'MANAGER'),
  validate({
    params: idParam,
    body: z.object({
      appointmentAt: z
        .string()
        .datetime({ offset: true })
        .nullable()
        .transform((v) => (v ? new Date(v) : null)),
    }),
  }),
  async (req, res) => {
    res.json(await tickets.setAppointment(req, req.valid.params.id, req.valid.body.appointmentAt))
  },
)

export default router
