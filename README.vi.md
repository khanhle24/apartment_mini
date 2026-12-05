# Chung Cư Mini

[English](README.md) · **Tiếng Việt**

Hệ thống quản lý chung cư mini: hóa đơn hằng tháng, lịch lấy xe, phòng / người thuê / hợp đồng / cọc, chợ đồ cũ, chat, thông báo và phiếu hỗ trợ.
Đặc tả nghiệp vụ: [docs/SPEC.md](docs/SPEC.md) · Lộ trình: [docs/ROADMAP.md](docs/ROADMAP.md) · Bảo mật: [docs/SECURITY.md](docs/SECURITY.md).

Ảnh chụp từ chế độ demo (dữ liệu giả): quản lý trên máy tính (trên), người thuê trên điện thoại (dưới).

<p>
  <img src="docs/screenshots/manager-dashboard.png" alt="Tổng quan của quản lý: doanh thu, công nợ, việc cần xử lý" width="49%">
  <img src="docs/screenshots/manager-billing.png" alt="Chốt số điện nước và hóa đơn theo phòng" width="49%">
</p>
<p>
  <img src="docs/screenshots/login-mobile.png" alt="Trang đăng nhập với nút dùng thử theo vai trò" width="19%">
  <img src="docs/screenshots/tenant-home.png" alt="Trang chủ người thuê: hóa đơn cần trả và lịch lấy xe" width="19%">
  <img src="docs/screenshots/tenant-invoice.png" alt="Chi tiết hóa đơn" width="19%">
  <img src="docs/screenshots/tenant-pickups.png" alt="Chọn giờ lấy xe buổi sáng" width="19%">
  <img src="docs/screenshots/tenant-chat.png" alt="Nhóm chat chung của tòa" width="19%">
</p>

| Phần | Công nghệ |
|---|---|
| `backend/` | Node.js 20, Express 5, Prisma 6, PostgreSQL, JWT, zod |
| `frontend/` | React 18, Vite, TypeScript, Ant Design 5 (xanh da trời + trắng), React Router, TanStack Query |

## Chạy lần đầu (Windows)

Yêu cầu: Node.js 20+, PostgreSQL 18 cài tại `C:\Program Files\PostgreSQL\18` (nếu khác, sửa `-PostgresBin` trong `scripts/db-local.ps1`).

```powershell
npm install                              # cài thư viện cho cả backend và frontend
copy backend\.env.example backend\.env   # bỏ qua nếu đã có backend\.env
npm run db:start                         # tạo và bật PostgreSQL riêng của dự án (cổng 55433)
npm run db:migrate                       # tạo bảng
npm run db:seed                          # dữ liệu mẫu: 1 tòa, 6 phòng, admin, quản lý, 2 người thuê
```

Chạy hằng ngày, mỗi lệnh một cửa sổ terminal:

```powershell
npm run db:start   # sau mỗi lần khởi động lại máy
npm run dev:api    # API: http://localhost:3001/api/health
npm run dev:web    # Web: http://localhost:5173
```

Tài khoản mẫu (mật khẩu là `SEED_PASSWORD` trong `backend/.env`; lần đầu đăng nhập phải đồng ý quyền riêng tư rồi đổi mật khẩu):

| Vai trò | Số điện thoại |
|---|---|
| Admin hệ thống | 0900000001 |
| Quản lý tòa | 0900000002 |
| Người thuê A (đại diện phòng P301, có xe) | 0900000003 |
| Người thuê B (phòng P301) | 0900000004 |

## Thử chế độ demo trên máy

Bản demo có nút **Vào vai Quản lý / Người thuê / Admin** ở trang đăng nhập và dữ liệu giả tự làm mới mỗi đêm. Dùng DB riêng `chungcu_demo`, không bao giờ bật trên DB thật. Chi tiết: [docs/DEPLOY.md](docs/DEPLOY.md) mục 10.

## Lệnh khác

| Lệnh | Việc |
|---|---|
| `npm run build` | Build frontend (kèm kiểm tra TypeScript) |
| `npm test -w backend` | Test backend: tính tiền, đăng nhập, ma trận quyền (DB riêng `chungcu_test`) |
| `npm run lint` / `npm run format` | Kiểm tra lỗi code / tự định dạng code |
| `npm run check` | Chạy tất cả: lint, format, test, build, lỗ hổng gói chạy thật — phải qua trước khi commit |
| `npm run db:backup` | Sao lưu database vào `backups/` (giữ 14 bản) |
| `npm run db:restore -- -File backups/<tệp>.dump` | Khôi phục vào một database MỚI (không ghi đè) |
| `npm run db:studio` | Mở Prisma Studio xem và sửa dữ liệu |
| `npm run db:stop` | Tắt PostgreSQL |
| `npm run e2e` | Kiểm thử giao diện bằng Playwright (tự bật API + web riêng) |
| `npm run demo:reset -w backend` | Tạo lại dữ liệu demo (chỉ chạy khi `DEMO_MODE=true` và DB là DB demo) |

## Cấu trúc

```text
docs/SPEC.md                    Đặc tả nghiệp vụ (đã chốt)
docs/ROADMAP.md                 Lộ trình, tiêu chuẩn hoàn thành, kế hoạch triển khai và chi phí
docs/SECURITY.md                Checklist bảo mật và quyền riêng tư
scripts/db-local.ps1            Bật/tắt PostgreSQL cục bộ
scripts/db-backup.ps1           Sao lưu / khôi phục database
backend/
  prisma/schema.prisma          Toàn bộ bảng dữ liệu
  prisma/migrations/            Lịch sử thay đổi database
  prisma/seed.js                Dữ liệu mẫu
  src/app.js                    Khai báo middleware và route
  src/middleware/auth.js        Xác thực, phân quyền, giới hạn theo tòa
  src/modules/<chức năng>/      Mỗi chức năng một thư mục: *.routes.js + *.service.js
  src/modules/billing/calculate.js  Công thức tính hóa đơn
  tests/                        Test (node:test); tests/helpers/ tạo dữ liệu test
frontend/src/
  theme.ts                      Màu sắc, font, bo góc cho toàn app
  navigation.tsx                Menu theo vai trò
  api/client.ts                 Gọi API, tự làm mới token
  auth/AuthContext.tsx          Trạng thái đăng nhập
  layouts/AppLayout.tsx         Khung trang: menu trái (máy tính) / ngăn kéo (điện thoại)
  pages/                        Các trang
.claude/skills/                 Skill thiết kế cho Claude Code (ui-ux-pro-max, design-system)
```

## Quy ước khi viết chức năng mới

- Mỗi route sau `/api` đã qua `requireAuth`; dùng `req.access` để biết người dùng, vai trò, tòa được phép (`buildingScope`, `assertBuildingAccess`).
- Không bao giờ lấy `userId` / `buildingId` của người đang thao tác từ dữ liệu client gửi lên.
- Kiểm tra dữ liệu vào bằng `validate({ body: zodSchema })`; ném lỗi bằng `badRequest`, `forbidden`, `notFound`… trong `src/lib/errors.js`.
- Tiền lưu kiểu số nguyên (VND). Ngày thuần (không giờ) dùng `@db.Date`.
- Thay đổi database: sửa `schema.prisma` rồi chạy `npm run db:migrate`.

## Giấy phép

[MIT](LICENSE)
