import pino from 'pino'
import { config } from '../config.js'

/**
 * Logger dạng JSON (production) hoặc dễ đọc (khi phát triển).
 * Các trường nhạy cảm bị thay bằng [ẩn] — không bao giờ ghi mật khẩu, token, cookie vào log.
 */
export const logger = pino({
  level: config.logLevel,
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'res.headers["set-cookie"]',
      '*.password',
      '*.currentPassword',
      '*.newPassword',
      '*.passwordHash',
      '*.accessToken',
      '*.refreshToken',
      '*.token',
      '*.phone',
    ],
    censor: '[ẩn]',
  },
  transport:
    config.env === 'development'
      ? { target: 'pino-pretty', options: { translateTime: 'SYS:HH:MM:ss', ignore: 'pid,hostname' } }
      : undefined,
})
