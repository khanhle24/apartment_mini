import { Router } from 'express'
import { z } from 'zod'
import { config } from '../../config.js'
import { validate } from '../../lib/validate.js'
import { requireAuth } from '../../middleware/auth.js'
import * as auth from './auth.service.js'

const router = Router()
const COOKIE = 'cc_refresh'

function setRefreshCookie(res, tokens) {
  res.cookie(COOKIE, tokens.refreshToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction,
    path: '/api/auth',
    expires: tokens.refreshExpiresAt,
  })
}

const loginSchema = z.object({
  phone: z.string().min(9, 'Nhập số điện thoại'),
  password: z.string().min(1, 'Nhập mật khẩu'),
})

const passwordSchema = z.object({
  currentPassword: z.string().min(1, 'Nhập mật khẩu hiện tại'),
  newPassword: z
    .string()
    .min(8, 'Mật khẩu tối thiểu 8 ký tự')
    .regex(/[A-Za-z]/, 'Mật khẩu cần có chữ')
    .regex(/\d/, 'Mật khẩu cần có số'),
})

router.post('/login', validate({ body: loginSchema }), async (req, res) => {
  const tokens = await auth.login(req.valid.body.phone, req.valid.body.password)
  setRefreshCookie(res, tokens)
  res.json({ accessToken: tokens.accessToken })
})

router.post('/refresh', async (req, res) => {
  const tokens = await auth.refresh(req.cookies?.[COOKIE])
  setRefreshCookie(res, tokens)
  res.json({ accessToken: tokens.accessToken })
})

router.post('/logout', async (req, res) => {
  await auth.logout(req.cookies?.[COOKIE])
  res.clearCookie(COOKIE, { path: '/api/auth' })
  res.status(204).end()
})

router.get('/me', requireAuth, async (req, res) => {
  res.json(await auth.getProfile(req.access.userId))
})

router.post('/change-password', requireAuth, validate({ body: passwordSchema }), async (req, res) => {
  const { currentPassword, newPassword } = req.valid.body
  const tokens = await auth.changePassword(req.access.userId, currentPassword, newPassword)
  setRefreshCookie(res, tokens)
  res.json({ accessToken: tokens.accessToken })
})

export default router
