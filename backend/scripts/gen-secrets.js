// In ra các khóa bí mật mới cho deploy/.env (production). Không ghi tệp, không gửi đi đâu.
// Chạy: npm run secrets:gen -w backend      (trên máy đã cài backend)
//   hoặc: ./deploy/gen-secrets.sh            (trên VPS, chạy bên trong image API)
import crypto from 'node:crypto'
import { generateVAPIDKeys } from 'web-push'

const random = (bytes) => crypto.randomBytes(bytes).toString('hex')
const vapid = generateVAPIDKeys()

console.log(
  [
    '# Dán các dòng dưới đây vào deploy/.env. Mỗi lần chạy sinh khóa mới: chỉ dùng khi cài lần đầu.',
    '# Đổi JWT_* sau này sẽ đăng xuất mọi người; đổi VAPID_* thì mọi máy phải bật lại thông báo đẩy.',
    `POSTGRES_PASSWORD=${random(24)}`,
    `JWT_ACCESS_SECRET=${random(48)}`,
    `JWT_REFRESH_SECRET=${random(48)}`,
    `VAPID_PUBLIC_KEY=${vapid.publicKey}`,
    `VAPID_PRIVATE_KEY=${vapid.privateKey}`,
  ].join('\n'),
)
