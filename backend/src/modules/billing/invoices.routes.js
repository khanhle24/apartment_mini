import { Router } from 'express'
import { z } from 'zod'
import { conflict } from '../../lib/errors.js'
import { paginationQuery } from '../../lib/pagination.js'
import { idParam, money, periodParam } from '../../lib/schemas.js'
import { validate } from '../../lib/validate.js'
import { requireOnboarded, requireRole } from '../../middleware/auth.js'
import * as invoices from './invoices.service.js'
import * as payments from './payments.service.js'

const staff = requireRole('ADMIN', 'MANAGER')

// ───────── /api/invoices ─────────
export const invoiceRouter = Router()
invoiceRouter.use(requireOnboarded)

const listQuery = paginationQuery.extend({
  buildingId: z.coerce.number().int().positive(),
  period: periodParam.optional(),
  status: z.enum(['DRAFT', 'UNPAID', 'PARTIAL', 'PAID', 'OVERDUE', 'CANCELLED']).optional(),
  contractId: z.coerce.number().int().positive().optional(),
  q: z.string().trim().max(30).optional(),
})

invoiceRouter.get('/', staff, validate({ query: listQuery }), async (req, res) => {
  res.json(await invoices.listInvoices(req.access, req.valid.query))
})

// Mọi vai trò; người thuê chỉ xem được hóa đơn của hợp đồng mình từng ở (kiểm tra trong service)
invoiceRouter.get('/:id', validate({ params: idParam }), async (req, res) => {
  res.json(await invoices.getInvoice(req.access, req.valid.params.id))
})

invoiceRouter.post('/:id/recalculate', staff, validate({ params: idParam }), async (req, res) => {
  res.json(await invoices.recalculateDraft(req, req.valid.params.id))
})

invoiceRouter.post(
  '/:id/issue',
  staff,
  validate({ params: idParam, body: z.object({ expectedTotal: z.number().int().min(0).optional() }) }),
  async (req, res) => {
    const result = await invoices.issueInvoice(req, req.valid.params.id, req.valid.body.expectedTotal)
    if (!result.issued) {
      throw conflict('Số liệu hóa đơn vừa thay đổi (đã cập nhật lại). Hãy xem lại rồi phát hành.')
    }
    res.json(result)
  },
)

invoiceRouter.post(
  '/:id/cancel',
  staff,
  validate({ params: idParam, body: z.object({ reason: z.string().trim().min(3, 'Nhập lý do hủy').max(200) }) }),
  async (req, res) => {
    await invoices.cancelInvoice(req, req.valid.params.id, req.valid.body.reason)
    res.status(204).end()
  },
)

invoiceRouter.delete('/:id', staff, validate({ params: idParam }), async (req, res) => {
  await invoices.deleteDraft(req, req.valid.params.id)
  res.status(204).end()
})

invoiceRouter.post(
  '/:id/adjustments',
  staff,
  validate({
    params: idParam,
    body: z.object({
      label: z.string().trim().min(2, 'Nhập nội dung điều chỉnh').max(100),
      amount: z
        .number()
        .int()
        .min(-100_000_000)
        .max(100_000_000)
        .refine((n) => n !== 0, 'Số tiền phải khác 0'),
    }),
  }),
  async (req, res) => {
    res.status(201).json(await invoices.addAdjustment(req, req.valid.params.id, req.valid.body))
  },
)

invoiceRouter.delete(
  '/:id/adjustments/:itemId',
  staff,
  validate({ params: idParam.extend({ itemId: z.coerce.number().int().positive() }) }),
  async (req, res) => {
    const { id, itemId } = req.valid.params
    res.json(await invoices.removeAdjustment(req, id, itemId))
  },
)

// Quản lý ghi nhận thanh toán (xác nhận luôn); người thuê báo đã chuyển khoản (chờ xác nhận)
invoiceRouter.post(
  '/:id/payments',
  validate({
    params: idParam,
    body: z.object({
      amount: money.min(1, 'Số tiền phải lớn hơn 0'),
      method: z.enum(['BANK_TRANSFER', 'CASH']).default('BANK_TRANSFER'),
      note: z.string().trim().max(200).optional(),
    }),
  }),
  async (req, res) => {
    res.status(201).json(await payments.recordPayment(req, req.valid.params.id, req.valid.body))
  },
)

// ───────── /api/payments (quản lý) ─────────
export const paymentRouter = Router()
paymentRouter.use(requireOnboarded, staff)

paymentRouter.get(
  '/',
  validate({
    query: paginationQuery.extend({
      buildingId: z.coerce.number().int().positive(),
      status: z.enum(['PENDING', 'CONFIRMED', 'REJECTED']).default('PENDING'),
    }),
  }),
  async (req, res) => {
    res.json(await payments.listPayments(req.access, req.valid.query))
  },
)

paymentRouter.post(
  '/:id/confirm',
  validate({ params: idParam, body: z.object({ amount: money.min(1).optional() }) }),
  async (req, res) => {
    res.json(await payments.confirmPayment(req, req.valid.params.id, req.valid.body))
  },
)

paymentRouter.post(
  '/:id/reject',
  validate({
    params: idParam,
    body: z.object({ reason: z.string().trim().min(3, 'Nhập lý do từ chối').max(200) }),
  }),
  async (req, res) => {
    await payments.rejectPayment(req, req.valid.params.id, req.valid.body)
    res.status(204).end()
  },
)

// ───────── /api/me/invoices (người thuê) ─────────
export const myInvoiceRouter = Router()
myInvoiceRouter.use(requireOnboarded, requireRole('TENANT'))

myInvoiceRouter.get('/', validate({ query: paginationQuery }), async (req, res) => {
  res.json(await invoices.listMyInvoices(req.access, req.valid.query))
})
