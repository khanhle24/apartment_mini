import nodemailer from 'nodemailer'
import { config } from '../config.js'
import { logger } from './logger.js'

/**
 * Gửi email.
 *  - Có SMTP_HOST: gửi thật qua SMTP.
 *  - Không có (khi phát triển): in nội dung ra log server để thử luồng.
 *  - Khi chạy test: lưu vào `outbox` để test đọc lại.
 */
export const outbox = []

const transport = config.mail.host
  ? nodemailer.createTransport({
      host: config.mail.host,
      port: config.mail.port,
      secure: config.mail.port === 465,
      auth: config.mail.user ? { user: config.mail.user, pass: config.mail.pass } : undefined,
    })
  : null

export async function sendMail({ to, subject, text, html }) {
  if (config.isTest) {
    outbox.push({ to, subject, text, html })
    return
  }
  if (!transport) {
    if (config.isProduction) {
      logger.error({ subject }, 'Chưa cấu hình SMTP: không gửi được email')
      return
    }
    logger.info({ to, subject }, `[EMAIL — chỉ in ra log khi phát triển]\n${text}`)
    return
  }
  await transport.sendMail({ from: config.mail.from, to, subject, text, html })
}
