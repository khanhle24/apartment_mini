import { Router } from 'express'
import { z } from 'zod'
import { fullName, idParam, optionalEmail } from '../../lib/schemas.js'
import { validate } from '../../lib/validate.js'
import { requireOnboarded, requireRole } from '../../middleware/auth.js'
import * as users from './users.service.js'

const router = Router()
router.use(requireOnboarded)

const profileBody = z
  .object({ fullName: fullName.optional(), email: optionalEmail, currentPassword: z.string().max(200).optional() })
  .refine((body) => body.fullName !== undefined || body.email !== undefined, 'Không có gì để cập nhật')

// Tự sửa hồ sơ (mọi vai trò, kể cả người đã chuyển đi — để còn nhận email đặt lại mật khẩu)
router.patch('/me', validate({ body: profileBody }), async (req, res) => {
  res.json(await users.updateMyProfile(req, req.valid.body))
})

// Admin / quản lý đặt lại mật khẩu cho người khác → trả mật khẩu tạm một lần
router.post('/:id/reset-password', requireRole('ADMIN', 'MANAGER'), validate({ params: idParam }), async (req, res) => {
  res.json(await users.resetPasswordByStaff(req, req.valid.params.id))
})

export default router
