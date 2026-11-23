import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'

const BCRYPT_COST = 11

export const hashPassword = (password) => bcrypt.hash(password, BCRYPT_COST)
export const verifyPassword = (password, hash) => bcrypt.compare(password, hash)

// Bỏ các ký tự dễ nhầm khi đọc cho nhau nghe: 0/O, 1/l/I
const LETTERS = 'abcdefghjkmnpqrstuvwxyz'
const DIGITS = '23456789'
const pick = (alphabet) => alphabet[crypto.randomInt(alphabet.length)]

/**
 * Mật khẩu tạm dễ đọc, ví dụ "Kmtp-4827": đủ chính sách (≥ 8 ký tự, có chữ và số).
 * Người dùng bắt buộc đổi ở lần đăng nhập đầu.
 */
export function generateTempPassword() {
  const letters = Array.from({ length: 4 }, () => pick(LETTERS)).join('')
  const digits = Array.from({ length: 4 }, () => pick(DIGITS)).join('')
  return `${letters[0].toUpperCase()}${letters.slice(1)}-${digits}`
}
