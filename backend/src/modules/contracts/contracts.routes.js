import { Router } from 'express'
import { z } from 'zod'
import { paginationQuery } from '../../lib/pagination.js'
import { dateOnly, fullName, idParam, money, optionalEmail, phone } from '../../lib/schemas.js'
import { validate } from '../../lib/validate.js'
import { requireActiveResident, requireOnboarded, requireRole } from '../../middleware/auth.js'
import * as contracts from './contracts.service.js'

// ───────── Quản lý / admin: /api/contracts ─────────
export const staffRouter = Router()
staffRouter.use(requireOnboarded, requireRole('ADMIN', 'MANAGER'))

const person = { fullName, phone, email: optionalEmail }
const depositBody = z.object({ amount: money, receivedOn: dateOnly })
const memberParams = idParam.extend({ memberId: z.coerce.number().int().positive() })
const nullableDate = z.union([dateOnly, z.null()]).optional()

const createBody = z.object({
  roomId: z.number().int().positive(),
  rent: money,
  startDate: dateOnly,
  endDate: nullableDate,
  noticeDays: z.number().int().min(0).max(365).default(30),
  note: z.string().trim().max(1000).optional(),
  deposit: depositBody.optional(),
  members: z
    .array(z.object({ ...person, isRepresentative: z.boolean().default(false) }))
    .min(1, 'Hợp đồng cần ít nhất một người')
    .max(20),
})

const updateBody = z
  .object({
    rent: money,
    endDate: nullableDate,
    noticeDays: z.number().int().min(0).max(365),
    note: z.union([z.string().trim().max(1000), z.null()]),
    representativeId: z.number().int().positive(),
  })
  .partial()
  .refine((b) => Object.values(b).some((v) => v !== undefined), 'Không có gì để cập nhật')

const listQuery = paginationQuery.extend({
  buildingId: z.coerce.number().int().positive(),
  status: z.enum(['ACTIVE', 'ENDED']).optional(),
  q: z.string().trim().max(50).optional(),
})

staffRouter.get('/', validate({ query: listQuery }), async (req, res) => {
  res.json(await contracts.listContracts(req.access, req.valid.query))
})

staffRouter.get('/:id', validate({ params: idParam }), async (req, res) => {
  res.json(await contracts.getContractOrThrow(req.access, req.valid.params.id))
})

staffRouter.post('/', validate({ body: createBody }), async (req, res) => {
  res.status(201).json(await contracts.createContract(req, req.valid.body))
})

staffRouter.patch('/:id', validate({ params: idParam, body: updateBody }), async (req, res) => {
  res.json(await contracts.updateContract(req, req.valid.params.id, req.valid.body))
})

staffRouter.post(
  '/:id/members',
  validate({ params: idParam, body: z.object({ ...person, joinedOn: dateOnly }) }),
  async (req, res) => {
    res.status(201).json(await contracts.addMember(req, req.valid.params.id, req.valid.body))
  },
)

staffRouter.post(
  '/:id/members/:memberId/move-out-notice',
  validate({ params: memberParams, body: z.object({ plannedLeaveOn: dateOnly }) }),
  async (req, res) => {
    const { id, memberId } = req.valid.params
    res.json(await contracts.setMoveOutNotice(req, id, memberId, req.valid.body.plannedLeaveOn))
  },
)

staffRouter.post('/:id/members/:memberId/cancel-move-out', validate({ params: memberParams }), async (req, res) => {
  const { id, memberId } = req.valid.params
  res.json(await contracts.cancelMoveOutNotice(req, id, memberId))
})

staffRouter.post(
  '/:id/members/:memberId/handover',
  validate({
    params: memberParams,
    body: z.object({ leftOn: dateOnly, newRepresentativeId: z.number().int().positive().optional() }),
  }),
  async (req, res) => {
    const { id, memberId } = req.valid.params
    res.json(await contracts.handover(req, id, memberId, req.valid.body))
  },
)

staffRouter.put('/:id/deposit', validate({ params: idParam, body: depositBody }), async (req, res) => {
  res.json(await contracts.upsertDeposit(req, req.valid.params.id, req.valid.body))
})

staffRouter.post(
  '/:id/deposit/settle',
  validate({
    params: idParam,
    body: z.object({
      deductions: z
        .array(z.object({ reason: z.string().trim().min(2, 'Nhập lý do khấu trừ').max(200), amount: money.min(1) }))
        .max(20)
        .default([]),
      note: z.string().trim().max(500).optional(),
    }),
  }),
  async (req, res) => {
    res.json(await contracts.settleDeposit(req, req.valid.params.id, req.valid.body))
  },
)

// ───────── Người thuê tự xem / báo chuyển đi: /api/me ─────────
export const meRouter = Router()
meRouter.use(requireOnboarded)

// Người đã chuyển đi vẫn xem được (kết quả hoàn cọc), nên không dùng requireActiveResident ở đây
meRouter.get('/residence', requireRole('TENANT'), async (req, res) => {
  res.json(await contracts.myResidence(req.access))
})

meRouter.post(
  '/move-out-notice',
  requireRole('TENANT'),
  requireActiveResident,
  validate({ body: z.object({ plannedLeaveOn: dateOnly }) }),
  async (req, res) => {
    res.json(await contracts.myMoveOutNotice(req, req.valid.body.plannedLeaveOn))
  },
)

meRouter.post('/cancel-move-out', requireRole('TENANT'), requireActiveResident, async (req, res) => {
  await contracts.myCancelMoveOut(req)
  res.status(204).end()
})
