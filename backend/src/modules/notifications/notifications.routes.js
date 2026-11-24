import { Router } from 'express'
import { z } from 'zod'
import { paginationQuery } from '../../lib/pagination.js'
import { idParam } from '../../lib/schemas.js'
import { validate } from '../../lib/validate.js'
import { requireOnboarded } from '../../middleware/auth.js'
import * as notifications from './notifications.service.js'
import * as push from './push.service.js'

// Thông báo của chính mình: mọi vai trò (kể cả người đã chuyển đi)
export const notificationRouter = Router()
notificationRouter.use(requireOnboarded)

const listQuery = paginationQuery.extend({
  unread: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
})

notificationRouter.get('/', validate({ query: listQuery }), async (req, res) => {
  res.json(await notifications.listMine(req.access, req.valid.query))
})

notificationRouter.get('/unread-count', async (req, res) => {
  res.json({ count: await notifications.unreadCount(req.access) })
})

notificationRouter.post('/read-all', async (req, res) => {
  res.json(await notifications.markAllRead(req.access))
})

notificationRouter.post('/:id/read', validate({ params: idParam }), async (req, res) => {
  await notifications.markRead(req.access, req.valid.params.id)
  res.status(204).end()
})

// ───────── Web Push ─────────
export const pushRouter = Router()
pushRouter.use(requireOnboarded)

const base64Url = z
  .string()
  .min(10)
  .max(200)
  .regex(/^[A-Za-z0-9_-]+={0,2}$/, 'Khóa không hợp lệ')

pushRouter.get('/public-key', (_req, res) => {
  res.json({ publicKey: push.publicKey() })
})

pushRouter.post(
  '/subscriptions',
  validate({
    body: z.object({
      endpoint: z.string().url().max(1000),
      keys: z.object({ p256dh: base64Url, auth: base64Url }),
    }),
  }),
  async (req, res) => {
    await push.subscribe(req.access, req.valid.body, req.get('user-agent'))
    res.status(204).end()
  },
)

pushRouter.post(
  '/unsubscribe',
  validate({ body: z.object({ endpoint: z.string().url().max(1000) }) }),
  async (req, res) => {
    await push.unsubscribe(req.access, req.valid.body.endpoint)
    res.status(204).end()
  },
)
