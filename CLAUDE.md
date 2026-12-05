# Chung Cư Mini — hướng dẫn cho Claude

Hệ thống quản lý chung cư mini (3 vai trò: admin hệ thống, quản lý, người thuê). Chạy trước cho một tòa, thiết kế sẵn cho nhiều tòa.
**Đặc tả nghiệp vụ đã chốt: [docs/SPEC.md](docs/SPEC.md). Đọc phần liên quan trước khi làm bất kỳ chức năng nào.** Nếu yêu cầu mâu thuẫn với SPEC thì hỏi lại, không tự đoán.
Lộ trình và tiêu chuẩn "xong": [docs/ROADMAP.md](docs/ROADMAP.md). Checklist bảo mật: [docs/SECURITY.md](docs/SECURITY.md) — cập nhật trạng thái khi làm xong một mục.
Mục tiêu: dùng thật cho người dùng thật, bảo mật là ưu tiên số một, chi phí vận hành thấp.
Mục tiêu trước mắt :dùng local ổn đã rùi mới đẩy lên mạng và hạn chế phát sinh chi phí thuê tên miền
## Giao tiếp
- Trả lời người dùng bằng **tiếng Việt**. Mọi chữ hiển thị trong app, thông báo lỗi API, comment trong code đều viết tiếng Việt.
- Tên biến, hàm, bảng, enum viết tiếng Anh.

## Công nghệ và lệnh
- `backend/`: Node.js 20 (ESM, JavaScript), Express 5, Prisma 6, PostgreSQL, zod, JWT.
- `frontend/`: React 18, Vite, TypeScript, Ant Design 5, React Router 7, TanStack Query, axios, dayjs.
- npm workspaces: chạy `npm install` ở thư mục gốc, không cài riêng trong `backend/` hay `frontend/` (thêm gói bằng `npm install <gói> -w backend`).

| Lệnh (chạy ở gốc) | Việc |
|---|---|
| `npm run db:start` | Bật PostgreSQL cục bộ (cổng 55433, dữ liệu ở `.pgdata/`) |
| `npm run dev:api` / `npm run dev:web` | API cổng 3001 / web cổng 5173 (proxy `/api`) |
| `npm run db:migrate` | Tạo migration sau khi sửa `backend/prisma/schema.prisma` |
| `npm run db:seed` | Dữ liệu mẫu (chạy lại an toàn) |
| `npm test -w backend` | Test backend (`node:test`, file `*.test.js` trong `backend/tests/`, DB riêng `chungcu_test`) |
| `npm run build` | Build frontend, kèm kiểm tra TypeScript |
| `npm run lint` / `npm run format` | ESLint / Prettier cho cả dự án |
| `npm run check` | lint + kiểm tra format + test + build + lỗ hổng gói chạy thật (chạy trước khi commit, giống CI) |
| `npm run e2e` | Kiểm thử giao diện Playwright (tự bật API cổng 3101 + web 5174, DB `chungcu_test`) |
| `npm run audit:runtime` | Lỗ hổng high/critical trong gói chạy thật (CI chặn) |
| `npm run secrets:gen -w backend` / `admin:create -w backend` | Sinh khóa production / tạo admin đầu tiên |
| `npm run db:backup` / `npm run db:restore -- -File <tệp>` | Sao lưu / khôi phục (vào DB mới, không ghi đè) |

Trước khi báo xong một việc: `npm run check` phải qua (đổi giao diện luồng chính thì chạy thêm `npm run e2e`).
Triển khai VPS: [docs/DEPLOY.md](docs/DEPLOY.md), cấu hình trong `deploy/` (Docker Compose + Caddy). Production không bao giờ chạy `db:seed`.
Không chạy `prisma migrate reset` (Prisma chặn AI và nó xóa dữ liệu); test tự dọn bảng bằng `resetDb()`.

## Quy ước backend
- Mỗi chức năng là một thư mục `backend/src/modules/<tên>/` gồm `<tên>.routes.js` (route + schema zod) và `<tên>.service.js` (logic nghiệp vụ, truy vấn Prisma). Đăng ký route trong `src/app.js`.
- Mọi route sau `/api` đã qua `requireAuth`. Dùng `req.access` (`userId`, `role`, `buildingIds`, `residency`, `readOnly`).
- **Phân quyền theo tòa ở mọi truy vấn:** dùng `buildingScope(req.access)` trong `where`, hoặc `assertBuildingAccess(req.access, id)`. **Không bao giờ** lấy `userId` hay `buildingId` của người thao tác từ body hoặc query.
- Router nghiệp vụ luôn có `router.use(requireOnboarded)` (đã đồng ý quyền riêng tư + đã đổi mật khẩu tạm). Chức năng cho người thuê đang ở thì thêm `requireActiveResident`.
- Thao tác quan trọng (tiền, phân quyền, tài khoản, gỡ nội dung) phải gọi `audit(req, 'ACTION', {...})` từ `src/lib/audit.js` (trong transaction thì truyền `tx`).
- API danh sách dùng `paginationQuery` + `paginate()` trong `src/lib/pagination.js`. Ngày giờ nghiệp vụ dùng `src/lib/time.js` (`vnToday`, `periodOf`, `isPastTimeOfDay`), không dùng `new Date()` trực tiếp để suy ra ngày.
- Log bằng `req.log` (pino), không `console.log`. Không đưa mật khẩu, token, SĐT đầy đủ vào log hay `meta` của audit.
- **Mỗi route mới phải có test ma trận quyền** theo mẫu `backend/tests/permissions.test.js` (dùng factory trong `backend/tests/helpers/`).
- Kiểm tra dữ liệu vào bằng `validate({ body, query, params })`, đọc từ `req.valid`. Báo lỗi bằng `badRequest`, `forbidden`, `notFound`, `conflict` trong `src/lib/errors.js`. Express 5 tự bắt lỗi async, không cần try/catch trong route.
- Thao tác ghi nhiều bảng dùng `prisma.$transaction`.
- Tiền là `Int` (VND). Ngày thuần dùng `@db.Date`, kỳ hóa đơn là ngày 1 của tháng (UTC). Giờ nghiệp vụ (chốt xe 21:30, hạn thanh toán) tính theo `Asia/Ho_Chi_Minh`.
- Ràng buộc Prisma không biểu diễn được (partial unique index, CHECK) thì viết SQL trong migration. Nếu `migrate dev` từ chối vì chạy không tương tác, tạo SQL bằng `prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --script`, đặt vào thư mục `prisma/migrations/<thời gian>_<tên>/migration.sql`, rồi `prisma migrate deploy`.
- Logic tính toán thuần (như `modules/billing/calculate.js`) tách riêng và có test.

## Quy ước frontend
- Chỉ dùng component Ant Design. **Không thêm Tailwind, shadcn hay thư viện UI khác.**
- Màu, font, bo góc chỉnh trong `src/theme.ts` (xanh da trời `#0ea5e9` + trắng). Không ghi cứng mã màu trong component nếu đã có token.
- Giao diện đơn giản, hiện đại, dễ hiểu với người mới dùng. Phải dùng tốt trên điện thoại (người thuê chủ yếu dùng điện thoại).
- Gọi API qua `api` trong `src/api/client.ts` cùng TanStack Query (`useQuery`/`useMutation`). Lấy thông báo lỗi bằng `errorMessage(err)`.
- Trang mới: tạo trong `src/pages/`, thêm vào menu ở `src/navigation.tsx`, gắn route trong `src/routes/AppRoutes.tsx` (thay `ComingSoonPage`).
- Tiền hiển thị dạng `3.500.000đ`, ngày dạng `DD/MM/YYYY`.

## Skill phải dùng
- **Làm hoặc sửa giao diện** (trang, form, bảng, layout): dùng skill `ui-ux-pro-max`, áp dụng với Ant Design. Bỏ qua phần gợi ý Tailwind hay stack khác.
- **Thay đổi màu, font, khoảng cách, token:** dùng skill `design-system`, kết quả ghi vào `frontend/src/theme.ts`.
- **Cuối mỗi giai đoạn:** chạy `code-review` trên phần vừa làm.
- **Phần đăng nhập, phân quyền, thanh toán, upload tệp:** chạy thêm `security-review`.
- Câu chữ giao diện quan trọng (thông báo lỗi, nút, màn trống): có thể dùng `design:ux-copy`.

## Quy trình làm theo giai đoạn
Làm đúng "Tiêu chuẩn xong" trong [docs/ROADMAP.md](docs/ROADMAP.md):
1. Đọc mục tương ứng trong `docs/SPEC.md`; chỗ chưa rõ thì hỏi trước.
2. Schema/migration → service → route → test (gồm ma trận quyền) → giao diện; cập nhật seed.
3. Kiểm tra trên trình duyệt ở cả màn máy tính và điện thoại (375px), với đúng các vai trò liên quan.
4. Chạy review theo mục "Skill phải dùng", sửa lỗi; cập nhật `docs/SECURITY.md` nếu có mục bảo mật mới.
5. `npm run check` qua, cập nhật bảng tiến độ bên dưới, commit.

## Tiến độ
| Giai đoạn | Nội dung | Trạng thái |
|---|---|---|
| 0 | Đặc tả, khung dự án, đăng nhập, phân quyền | ✅ Xong |
| 0.5 | Nền móng an toàn (rate limit, khóa tài khoản, audit, test quyền, quyền riêng tư, lint, sao lưu) | ✅ Xong |
| 1 | Tài khoản & cư trú: tòa, quản lý, phòng, người thuê, hợp đồng, cọc, xe, nhập Excel, quên mật khẩu | ✅ Xong |
| 2 | Hóa đơn & thanh toán | ✅ Xong |
| 3 | Thông báo trong app + Web Push (PWA), bảng thông báo chung | ✅ Xong |
| MVP | Triển khai, chạy thử ở tòa thật | ⬜ |
| 4 | Phiếu hỗ trợ + lịch lấy xe | ✅ Xong |
| 5 | Chat | ✅ Xong |
| 6 | Chợ chung cư | ✅ Xong |
| 7 | Dashboard, webhook ngân hàng (SePay) | ✅ Xong |
| 8 | Hoàn thiện giới thiệu: tải trang theo nhu cầu, nén ảnh trước khi tải lên, chế độ demo, README tiếng Anh | ✅ Xong |

## Không được làm
- Không sửa migration đã áp dụng. Muốn đổi thì tạo migration mới.
- Không commit `.env`, `.pgdata/`, mật khẩu hay khóa thật.
- Không thay đổi quy tắc nghiệp vụ trong SPEC khi chưa hỏi.
- Không mở Codex làm việc song song trong thư mục này.
- Các thư mục `_old/`, `chung-cu-mini-db/`, `.cache/` là đồ cũ của Codex, đang chờ xóa bằng quyền admin: không đọc, không dùng làm tham khảo.

---

## Phần bạn tự điền
<!-- Điền xong có thể xóa các dòng chú thích này. Để trống mục nào thì Claude sẽ hỏi khi cần. -->

### Thông tin tòa thật (dùng cho seed hoặc cài đặt, không dùng cho dữ liệu mẫu công khai)
- Tên tòa, địa chỉ: **không ghi vào repo** (repo công khai). Nhập trực tiếp trong màn Cài đặt tòa trên bản chạy thật.
- Số tầng / số phòng / mã phòng (vd: P101–P502):
- Số người tối đa mỗi phòng:không giới hạn (4-5 là nhiều người)
- Ngân hàng nhận tiền (tên ngân hàng, chủ tài khoản): hiện chưa có <!-- KHÔNG ghi số tài khoản ở đây nếu repo sẽ public; nhập trong màn Cài đặt tòa -->
- Hạn thanh toán hóa đơn (ngày mấy hằng tháng):15 hàng tháng
- Khung giờ lấy xe buổi sáng (mặc định 05:00–11:00):4-9h sáng

### Quy định riêng của tòa
<!-- Ví dụ: tiền cọc bằng 1 tháng tiền phòng; báo trước 30 ngày khi chuyển đi; giờ đóng cổng 23:00… -->
- Các khoản phí (điện, nước, vệ sinh, gửi xe, giặt sấy, internet, thang máy…) không cố định: quản lý tự điều chỉnh qua **bảng giá** trong app (đơn giá có ngày hiệu lực, hóa đơn cũ giữ giá cũ). Không ghi cứng giá trong code; giá trong `DEFAULT_PRICES` chỉ là giá gợi ý khi tạo tòa mới.
- Báo trước khi chuyển đi: **1 tháng** (mặc định `noticeDays = 30` khi tạo hợp đồng).
- Người đã chuyển đi: tài khoản được **ẩn danh sau 2 tháng** (SPEC 2.7). Thuê lại thì tạo tài khoản mới.

### Triển khai trước mắt chỉ chạy local sau khi chạy local ổn áp sẽ deploy
- Nơi deploy backend / database: <!-- vd: Render, Railway, VPS… -->
- Nơi deploy frontend: <!-- vd: Vercel, Netlify… -->
- Tên miền:

### Ghi chú và ưu tiên của bạn
xây dựng 1 hệ thống mượt mà đáp ứng cho người dùng thật , bảo mật an toàn ,tối ưu chi phi khi deploy
Mọi giao diện phải dùng tokens và component trong docs/design-system.md không tự đặt màu hay khoảng cách mới
