// Kiểm tra lỗ hổng các gói chạy thật (npm audit --omit=dev). Dừng (exit 1) nếu có lỗ hổng mức high/critical,
// trừ các gói chỉ thuộc công cụ dòng lệnh Prisma (dùng để chạy migration, không phục vụ request nào).
// Chạy: node scripts/audit-runtime.mjs   (CI chạy tự động)
import { execSync } from 'node:child_process'

/** Gói chỉ nằm trong chuỗi phụ thuộc của Prisma CLI. Xem lại mỗi lần nâng Prisma; bỏ khỏi đây khi đã có bản sửa. */
const CLI_ONLY = new Set(['prisma', '@prisma/config', 'deepmerge-ts', 'effect'])

let raw
try {
  raw = execSync('npm audit --omit=dev --json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
} catch (error) {
  // npm audit trả mã lỗi khác 0 khi có lỗ hổng; kết quả JSON vẫn nằm trong stdout
  raw = error.stdout
}
const report = JSON.parse(raw)
const serious = Object.values(report.vulnerabilities ?? {}).filter((v) => ['high', 'critical'].includes(v.severity))
const blocking = serious.filter((v) => !CLI_ONLY.has(v.name))

for (const v of serious) {
  const titles = v.via.filter((x) => typeof x === 'object').map((x) => x.title)
  const tag = CLI_ONLY.has(v.name) ? 'bỏ qua (chỉ Prisma CLI)' : 'CHẶN'
  console.log(`[${tag}] ${v.name} (${v.severity})${titles.length ? `: ${titles.join(' | ')}` : ''}`)
}
if (blocking.length) {
  console.error(
    `\nCó ${blocking.length} gói chạy thật bị lỗ hổng mức high/critical. Hãy nâng cấp trước khi triển khai.`,
  )
  process.exit(1)
}
console.log('\nKhông có lỗ hổng high/critical trong các gói chạy thật.')
