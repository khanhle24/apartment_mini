import { Router } from 'express'
import { z } from 'zod'
import { idParam } from '../../lib/schemas.js'
import { validate } from '../../lib/validate.js'
import { requireActiveResident, requireOnboarded, requireRole } from '../../middleware/auth.js'
import * as chat from './chat.service.js'

const buildingId = z.coerce.number().int().positive().optional()

/** Chat chỉ dành cho người đang ở và quản lý (admin không tham gia). Người thuê lấy tòa từ lượt ở, quản lý chỉ rõ tòa. */
export function createChatRouter(limiters) {
  const router = Router()
  router.use(requireOnboarded, requireRole('TENANT', 'MANAGER'), requireActiveResident)

  router.get('/conversations', validate({ query: z.object({ buildingId }) }), async (req, res) => {
    res.json(await chat.listConversations(req.access, req.valid.query.buildingId))
  })

  router.get('/unread', async (req, res) => {
    res.json({ count: await chat.unreadTotal(req.access) })
  })

  router.get(
    '/people',
    validate({ query: z.object({ buildingId, q: z.string().trim().max(60).optional() }) }),
    async (req, res) => {
      res.json(await chat.people(req.access, req.valid.query))
    },
  )

  router.post(
    '/direct',
    validate({ body: z.object({ userId: z.number().int().positive(), buildingId }) }),
    async (req, res) => {
      res.json(await chat.startDirect(req.access, req.valid.body))
    },
  )

  router.get('/blocks', async (req, res) => {
    res.json(await chat.listBlocks(req.access))
  })

  router.post(
    '/blocks',
    validate({ body: z.object({ userId: z.number().int().positive(), buildingId }) }),
    async (req, res) => {
      res.json(await chat.block(req.access, req.valid.body))
    },
  )

  router.delete('/blocks/:id', validate({ params: idParam }), async (req, res) => {
    res.json(await chat.unblock(req.access, req.valid.params.id))
  })

  router.get(
    '/conversations/:id/messages',
    validate({
      params: idParam,
      query: z.object({
        before: z.coerce.number().int().positive().optional(),
        limit: z.coerce.number().int().min(1).max(50).default(chat.PAGE_SIZE),
      }),
    }),
    async (req, res) => {
      res.json(await chat.listMessages(req.access, req.valid.params.id, req.valid.query))
    },
  )

  router.post(
    '/conversations/:id/messages',
    limiters.chatSend,
    validate({
      params: idParam,
      body: z.object({ body: z.string().max(chat.MAX_BODY * 2), listingId: z.number().int().positive().optional() }),
    }),
    async (req, res) => {
      res
        .status(201)
        .json(await chat.sendMessage(req, req.valid.params.id, req.valid.body.body, req.valid.body.listingId))
    },
  )

  router.post('/conversations/:id/read', validate({ params: idParam }), async (req, res) => {
    res.json(await chat.markRead(req.access, req.valid.params.id))
  })

  router.post('/messages/:id/hide', requireRole('MANAGER'), validate({ params: idParam }), async (req, res) => {
    res.json(await chat.setHidden(req, req.valid.params.id, true))
  })

  router.delete('/messages/:id/hide', requireRole('MANAGER'), validate({ params: idParam }), async (req, res) => {
    res.json(await chat.setHidden(req, req.valid.params.id, false))
  })

  return router
}
