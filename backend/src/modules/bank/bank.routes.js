import { Router } from 'express'
import { z } from 'zod'
import { idParam } from '../../lib/schemas.js'
import { paginationQuery } from '../../lib/pagination.js'
import { validate } from '../../lib/validate.js'
import { requireOnboarded, requireRole } from '../../middleware/auth.js'
import * as bank from './bank.service.js'

// ── Webhook công khai: nhà cung cấp (SePay) gọi, xác thực bằng khóa riêng của từng tòa ──
export function createBankWebhookRouter(limiters) {
  const router = Router()
  router.post(
    '/sepay/:buildingId',
    limiters.bankWebhook,
    validate({ params: z.object({ buildingId: z.coerce.number().int().positive() }) }),
    async (req, res) => {
      // SePay gửi "Authorization: Apikey <khóa>"
      const header = req.get('authorization') ?? ''
      const key = /^apikey\s+(\S+)$/i.exec(header)?.[1]
      await bank.receiveSepay(req, req.valid.params.buildingId, key, req.body)
      res.json({ success: true }) // luôn 200 cho giao dịch đã nhận (kể cả trùng) để SePay không gửi lại
    },
  )
  return router
}

// ── Quản lý / admin: cấu hình khóa và hàng chờ giao dịch ──
const router = Router()
router.use(requireOnboarded, requireRole('ADMIN', 'MANAGER'))

const buildingQuery = z.object({ buildingId: z.coerce.number().int().positive() })
const buildingBody = z.object({ buildingId: z.number().int().positive() })

router.get('/webhook', validate({ query: buildingQuery }), async (req, res) => {
  res.json(await bank.getWebhookInfo(req.access, req.valid.query.buildingId))
})

router.post('/webhook/rotate', validate({ body: buildingBody }), async (req, res) => {
  res.json(await bank.rotateWebhookKey(req, req.valid.body.buildingId))
})

router.delete('/webhook', validate({ query: buildingQuery }), async (req, res) => {
  await bank.disableWebhook(req, req.valid.query.buildingId)
  res.status(204).end()
})

router.get(
  '/transactions',
  validate({
    query: paginationQuery.extend({
      buildingId: z.coerce.number().int().positive(),
      status: z.enum(['MATCHED', 'UNMATCHED', 'DISMISSED']).optional(),
    }),
  }),
  async (req, res) => {
    res.json(await bank.listTransactions(req.access, req.valid.query))
  },
)

router.post(
  '/transactions/:id/assign',
  validate({ params: idParam, body: z.object({ invoiceId: z.number().int().positive() }) }),
  async (req, res) => {
    res.json(await bank.assignTransaction(req, req.valid.params.id, req.valid.body.invoiceId))
  },
)

router.post('/transactions/:id/dismiss', validate({ params: idParam }), async (req, res) => {
  res.json(await bank.dismissTransaction(req, req.valid.params.id))
})

export default router
