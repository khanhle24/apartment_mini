import { Router } from 'express'
import { z } from 'zod'
import { paginationQuery } from '../../lib/pagination.js'
import { idParam } from '../../lib/schemas.js'
import { validate } from '../../lib/validate.js'
import { requireActiveResident, requireOnboarded, requireRole } from '../../middleware/auth.js'
import * as market from './market.service.js'
import * as reports from './reports.service.js'
import * as reservations from './reservations.service.js'

const router = Router()
router.use(requireOnboarded, requireActiveResident)

const CATEGORY = z.enum(['ELECTRONICS', 'BOOKS', 'HOUSEHOLD', 'CLOTHES', 'FURNITURE', 'OTHER'])
const buildingId = z.coerce.number().int().positive().optional()
const reason = z.string().trim().min(3, 'Lý do quá ngắn').max(300)

const listingFields = {
  title: z.string().trim().min(3, 'Tiêu đề quá ngắn').max(120),
  description: z.string().trim().max(2000),
  category: CATEGORY,
  condition: z.enum(['NEW', 'USED']),
  price: z.number().int('Giá phải là số nguyên').min(0).max(100_000_000, 'Giá quá lớn'),
  quantity: z.number().int().min(1, 'Số lượng tối thiểu là 1').max(999),
}

// ───────────── Bài đăng ─────────────

router.get(
  '/listings',
  validate({
    query: paginationQuery.extend({
      // Người thuê không cần (tòa lấy từ lượt ở); quản lý / admin phải chỉ rõ tòa
      buildingId,
      tab: z.enum(['all', 'moveout']).optional(),
      category: CATEGORY.optional(),
      q: z.string().trim().max(60).optional(),
      free: z
        .enum(['0', '1'])
        .optional()
        .transform((v) => v === '1'),
      status: z.enum(['ACTIVE', 'SOLD_OUT', 'EXPIRED', 'WITHDRAWN', 'REMOVED']).optional(),
    }),
  }),
  async (req, res) => {
    res.json(await market.list(req.access, req.valid.query))
  },
)

router.post(
  '/listings',
  requireRole('TENANT'),
  validate({
    body: z.object({
      ...listingFields,
      description: listingFields.description.default(''),
      days: z.number().int(),
      mediaIds: z.array(z.number().int().positive()).max(market.MAX_IMAGES, 'Tối đa 6 ảnh').default([]),
    }),
  }),
  async (req, res) => {
    res.status(201).json(await market.create(req, req.valid.body))
  },
)

router.get('/listings/:id', validate({ params: idParam }), async (req, res) => {
  res.json(await market.get(req.access, req.valid.params.id))
})

router.patch(
  '/listings/:id',
  requireRole('TENANT'),
  validate({
    params: idParam,
    body: z
      .object(listingFields)
      .omit({ category: true })
      .extend({ category: CATEGORY })
      .partial()
      .refine((v) => Object.keys(v).length > 0, 'Không có gì để sửa'),
  }),
  async (req, res) => {
    res.json(await market.update(req, req.valid.params.id, req.valid.body))
  },
)

router.post('/listings/:id/withdraw', requireRole('TENANT'), validate({ params: idParam }), async (req, res) => {
  res.json(await market.withdraw(req, req.valid.params.id))
})

router.post(
  '/listings/:id/renew',
  requireRole('TENANT'),
  validate({ params: idParam, body: z.object({ days: z.number().int() }) }),
  async (req, res) => {
    res.json(await market.renew(req, req.valid.params.id, req.valid.body.days))
  },
)

router.post(
  '/listings/:id/remove',
  requireRole('ADMIN', 'MANAGER'),
  validate({ params: idParam, body: z.object({ reason }) }),
  async (req, res) => {
    res.json(await market.remove(req, req.valid.params.id, req.valid.body.reason))
  },
)

// ───────────── Của tôi ─────────────

router.get('/my/listings', requireRole('TENANT'), validate({ query: paginationQuery }), async (req, res) => {
  res.json(await market.mine(req.access, req.valid.query))
})

router.get('/my/reservations', requireRole('TENANT'), validate({ query: paginationQuery }), async (req, res) => {
  res.json(await reservations.mine(req.access, req.valid.query))
})

// ───────────── Đặt giữ ─────────────

router.post(
  '/listings/:id/reservations',
  requireRole('TENANT'),
  validate({ params: idParam, body: z.object({ quantity: z.number().int().min(1).max(999) }) }),
  async (req, res) => {
    res.status(201).json(await reservations.reserve(req, req.valid.params.id, req.valid.body.quantity))
  },
)

for (const action of ['confirm', 'reject', 'cancel', 'complete']) {
  router.post(`/reservations/:id/${action}`, requireRole('TENANT'), validate({ params: idParam }), async (req, res) => {
    res.json(await reservations[action](req, req.valid.params.id))
  })
}

// ───────────── Báo cáo vi phạm ─────────────

router.post(
  '/listings/:id/report',
  requireRole('TENANT'),
  validate({ params: idParam, body: z.object({ reason }) }),
  async (req, res) => {
    res.status(201).json(await reports.report(req, req.valid.params.id, req.valid.body.reason))
  },
)

router.get(
  '/reports',
  requireRole('ADMIN', 'MANAGER'),
  validate({
    query: paginationQuery.extend({ buildingId, status: z.enum(['OPEN', 'RESOLVED', 'DISMISSED']).optional() }),
  }),
  async (req, res) => {
    res.json(await reports.list(req.access, req.valid.query))
  },
)

router.post(
  '/reports/:id/resolve',
  requireRole('ADMIN', 'MANAGER'),
  validate({
    params: idParam,
    body: z.object({ action: z.enum(['remove', 'dismiss']), reason: reason.optional() }),
  }),
  async (req, res) => {
    res.json(await reports.resolve(req, req.valid.params.id, req.valid.body))
  },
)

export default router
