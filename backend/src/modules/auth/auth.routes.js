import { Router } from 'express'
import { z } from 'zod'
import { config } from '../../config.js'
import { notFound } from '../../lib/errors.js'
import { validate } from '../../lib/validate.js'
import { requireAuth } from '../../middleware/auth.js'
import * as auth from './auth.service.js'
import { DEMO_ACCOUNTS, DEMO_ROLES } from '../demo/demo.accounts.js'

const COOKIE = 'cc_refresh'
const COOKIE_PATH = '/api/auth'

function setRefreshCookie(res, tokens) {
  res.cookie(COOKIE, tokens.refreshToken, {
    httpOnly: true, // JavaScript trên trang không đọc được
    sameSite: 'strict', // Không gửi kèm request từ trang web khác (chống CSRF)
    secure: config.isProduction, // Chỉ gửi qua HTTPS khi chạy thật
    path: COOKIE_PATH, // Chỉ gửi tới các route /api/auth
    expires: tokens.refreshExpiresAt,
  })
}

const loginSchema = z.object({
  phone: z.string().trim().min(9, 'Nhập số điện thoại').max(20),
  password: z.string().min(1, 'Nhập mật khẩu').max(128),
})

export const newPasswordRule = z
  .string()
  .min(8, 'Mật khẩu tối thiểu 8 ký tự')
  .max(128, 'Mật khẩu tối đa 128 ký tự')
  .regex(/[A-Za-z]/, 'Mật khẩu cần có chữ')
  .regex(/\d/, 'Mật khẩu cần có số')

const passwordSchema = z.object({
  currentPassword: z.string().min(1, 'Nhập mật khẩu hiện tại').max(128),
  newPassword: newPasswordRule,
})

const pick = (obj, ...keys) => Object.fromEntries(keys.map((k) => [k, obj[k]]))

/** @param {ReturnType<import('../../middleware/rateLimit.js').createRateLimiters>} limiters */
export function createAuthRouter(limiters) {
  const router = Router()

  router.post(
    '/login',
    limiters.loginPerIp,
    limiters.loginPerPhone,
    validate({ body: loginSchema }),
    async (req, res) => {
      const tokens = await auth.login(req.valid.body.phone, req.valid.body.password, req)
      setRefreshCookie(res, tokens)
      res.json({ accessToken: tokens.accessToken })
    },
  )

  // Bản demo: trang đăng nhập hỏi có bật không để hiện các nút "Dùng thử"
  router.get('/demo', (_req, res) => {
    if (!config.demo.enabled) return res.json({ enabled: false })
    res.json({
      enabled: true,
      accounts: DEMO_ROLES.map((role) => ({ role, ...pick(DEMO_ACCOUNTS[role], 'fullName', 'description') })),
    })
  })

  router.post(
    '/demo-login',
    limiters.demoLogin,
    validate({ body: z.object({ role: z.enum(DEMO_ROLES) }) }),
    async (req, res) => {
      if (!config.demo.enabled) throw notFound()
      const tokens = await auth.demoLogin(req.valid.body.role, req)
      setRefreshCookie(res, tokens)
      res.json({ accessToken: tokens.accessToken })
    },
  )

  router.post('/refresh', limiters.authOther, async (req, res) => {
    const tokens = await auth.refresh(req.cookies?.[COOKIE], req)
    setRefreshCookie(res, tokens)
    res.json({ accessToken: tokens.accessToken })
  })

  router.post('/logout', limiters.authOther, async (req, res) => {
    await auth.logout(req.cookies?.[COOKIE], req)
    res.clearCookie(COOKIE, { path: COOKIE_PATH })
    res.status(204).end()
  })

  router.post(
    '/forgot-password',
    limiters.authOther,
    limiters.forgotPassword,
    validate({ body: z.object({ email: z.string().trim().toLowerCase().email('Email không hợp lệ').max(150) }) }),
    async (req, res) => {
      res.status(202).json(await auth.forgotPassword(req.valid.body.email, req))
    },
  )

  router.post(
    '/reset-password',
    limiters.authOther,
    validate({ body: z.object({ token: z.string().min(20).max(200), newPassword: newPasswordRule }) }),
    async (req, res) => {
      await auth.resetPasswordWithToken(req.valid.body.token, req.valid.body.newPassword, req)
      res.status(204).end()
    },
  )

  router.get('/me', requireAuth, async (req, res) => {
    res.json({ ...(await auth.getProfile(req.access.userId)), demo: config.demo.enabled })
  })

  router.post('/accept-privacy', requireAuth, async (req, res) => {
    await auth.acceptPrivacy(req.access.userId, req)
    res.status(204).end()
  })

  router.post(
    '/change-password',
    limiters.authOther,
    requireAuth,
    validate({ body: passwordSchema }),
    async (req, res) => {
      const { currentPassword, newPassword } = req.valid.body
      const tokens = await auth.changePassword(req.access.userId, currentPassword, newPassword, req)
      setRefreshCookie(res, tokens)
      res.json({ accessToken: tokens.accessToken })
    },
  )

  return router
}
