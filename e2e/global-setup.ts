import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/** Trước khi chạy test: áp migration vào DB test rồi tạo dữ liệu mẫu riêng cho kiểm thử giao diện. */
export default function globalSetup() {
  const env = { ...process.env, NODE_ENV: 'test' }
  const backend = path.join(root, 'backend')
  const run = (script: string) =>
    execFileSync(process.execPath, ['--env-file=.env.test', script], { cwd: backend, env, stdio: 'inherit' })
  run('tests/setup-db.js')
  run('../e2e/seed.mjs')
}
