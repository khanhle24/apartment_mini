import crypto from 'node:crypto'
import jwt from 'jsonwebtoken'
import { config } from '../config.js'

export function signAccessToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, config.jwt.accessSecret, { expiresIn: config.jwt.accessTtl })
}

export function verifyAccessToken(token) {
  const payload = jwt.verify(token, config.jwt.accessSecret)
  return { userId: Number(payload.sub), role: payload.role, exp: payload.exp }
}

/** Refresh token là chuỗi ngẫu nhiên; DB chỉ lưu bản băm SHA-256. */
export function createRefreshToken() {
  const token = crypto.randomBytes(48).toString('base64url')
  const expiresAt = new Date(Date.now() + config.jwt.refreshDays * 24 * 60 * 60 * 1000)
  return { token, tokenHash: hashToken(token), expiresAt }
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex')
}
