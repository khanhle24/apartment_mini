// Lưu tệp tải lên trên ổ đĩa server. Đường dẫn do server tự đặt (UUID), người dùng không bao giờ chọn được
// tên hay thư mục, nên không có path traversal. Muốn chuyển sang kho đám mây sau này chỉ cần thay file này.
import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { config } from '../config.js'

const root = () => config.uploadDir
export const tmpDir = () => path.join(root(), 'tmp')

export async function ensureStorage() {
  await fs.mkdir(tmpDir(), { recursive: true })
}

/** Đường dẫn tuyệt đối của một khóa lưu trữ; từ chối khóa trỏ ra ngoài thư mục lưu trữ. */
export function absolutePath(key) {
  const full = path.resolve(root(), key)
  if (!full.startsWith(root() + path.sep)) throw new Error('Khóa lưu trữ không hợp lệ')
  return full
}

/** Chuyển tệp tạm vào kho chính. Trả về khóa lưu trữ. */
export async function commitTemp(tempPath, ext, now = new Date()) {
  const key = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${randomUUID()}${ext}`
  const dest = absolutePath(key)
  await fs.mkdir(path.dirname(dest), { recursive: true })
  await fs.rename(tempPath, dest)
  return key
}

export async function removeKey(key) {
  await fs.rm(absolutePath(key), { force: true })
}

export async function removeTemp(tempPath) {
  await fs.rm(tempPath, { force: true })
}

/** Xóa tệp tạm bỏ dở (người dùng ngắt giữa chừng khi đang tải lên) cũ hơn `olderThanMs`. Trả về số tệp đã xóa. */
export async function sweepTemp(olderThanMs = 60 * 60 * 1000, now = Date.now()) {
  let removed = 0
  let names = []
  try {
    names = await fs.readdir(tmpDir())
  } catch {
    return 0 // chưa có thư mục tạm
  }
  for (const name of names) {
    const full = path.join(tmpDir(), name)
    const stat = await fs.stat(full).catch(() => null)
    if (stat?.isFile() && now - stat.mtimeMs > olderThanMs) {
      await fs.rm(full, { force: true })
      removed++
    }
  }
  return removed
}
