# Chung Cư Mini — hướng dẫn cho Claude

Hệ thống quản lý chung cư mini (3 vai trò: admin hệ thống, quản lý, người thuê). Chạy trước cho một tòa, thiết kế sẵn cho nhiều tòa.
**Đặc tả nghiệp vụ đã chốt: [docs/SPEC.md](docs/SPEC.md). Đọc phần liên quan trước khi làm bất kỳ chức năng nào.** Nếu yêu cầu mâu thuẫn với SPEC thì hỏi lại, không tự đoán.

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
| `npm test -w backend` | Test backend (`node:test`, file trong `backend/test/`) |
| `npm run build` | Build frontend, kèm kiểm tra TypeScript |

Trước khi báo xong một việc: chạy `npm test -w backend` và `npm run build`, cả hai phải qua.

## Quy ước backend
- Mỗi chức năng là một thư mục `backend/src/modules/<tên>/` gồm `<tên>.routes.js` (route + schema zod) và `<tên>.service.js` (logic nghiệp vụ, truy vấn Prisma). Đăng ký route trong `src/app.js`.
- Mọi route sau `/api` đã qua `requireAuth`. Dùng `req.access` (`userId`, `role`, `buildingIds`, `residency`, `readOnly`).
- **Phân quyền theo tòa ở mọi truy vấn:** dùng `buildingScope(req.access)` trong `where`, hoặc `assertBuildingAccess(req.access, id)`. **Không bao giờ** lấy `userId` hay `buildingId` của người thao tác từ body hoặc query.
- Chức năng cho người thuê đang ở thì thêm `requireActiveResident`. Các route nghiệp vụ thêm `requirePasswordChanged`.
- Kiểm tra dữ liệu vào bằng `validate({ body, query, params })`, đọc từ `req.valid`. Báo lỗi bằng `badRequest`, `forbidden`, `notFound`, `conflict` trong `src/lib/errors.js`. Express 5 tự bắt lỗi async, không cần try/catch trong route.
- Thao tác ghi nhiều bảng dùng `prisma.$transaction`.
- Tiền là `Int` (VND). Ngày thuần dùng `@db.Date`, kỳ hóa đơn là ngày 1 của tháng (UTC). Giờ nghiệp vụ (chốt xe 21:30, hạn thanh toán) tính theo `Asia/Ho_Chi_Minh`.
- Ràng buộc Prisma không biểu diễn được (partial unique index, CHECK) thì viết SQL trong migration tạo bằng `prisma migrate dev --create-only`.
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
1. Đọc mục tương ứng trong `docs/SPEC.md`.
2. Sửa schema và migration (nếu cần), rồi đến service, route, test, cuối cùng là giao diện.
3. Cập nhật seed để có dữ liệu thử cho chức năng mới.
4. Kiểm tra trên trình duyệt ở cả màn máy tính và điện thoại, với đúng các vai trò liên quan.
5. Chạy review theo mục "Skill phải dùng", sửa lỗi, rồi cập nhật bảng tiến độ bên dưới.

## Tiến độ
| Giai đoạn | Nội dung | Trạng thái |
|---|---|---|
| 0 | Đặc tả, khung dự án, đăng nhập, phân quyền | ✅ Xong |
| 1 | Tòa, phòng, người thuê, hợp đồng, cọc, xe | ⬜ |
| 2 | Đơn giá, chốt số, hóa đơn, QR, thanh toán thủ công | ⬜ |
| 3 | Thông báo chung, phiếu hỗ trợ, đăng ký giờ lấy xe | ⬜ |
| 4 | Chat realtime (Socket.IO) | ⬜ |
| 5 | Chợ chung cư | ⬜ |
| 6 | Thông báo trong app, dashboard, triển khai | ⬜ |
| Sau | Webhook ngân hàng tự xác nhận thanh toán | ⬜ |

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
- Tên tòa:Chung cư mini số 12
- Địa chỉ:(không ghi vào repo)
- Số tầng / số phòng / mã phòng (vd: P101–P502):
- Số người tối đa mỗi phòng:không giới hạn (4-5 là nhiều người)
- Ngân hàng nhận tiền (tên ngân hàng, chủ tài khoản): hiện chưa có <!-- KHÔNG ghi số tài khoản ở đây nếu repo sẽ public; nhập trong màn Cài đặt tòa -->
- Hạn thanh toán hóa đơn (ngày mấy hằng tháng):15 hàng tháng
- Khung giờ lấy xe buổi sáng (mặc định 05:00–11:00):4-9h sáng

### Quy định riêng của tòa
<!-- Ví dụ: tiền cọc bằng 1 tháng tiền phòng; báo trước 30 ngày khi chuyển đi; giờ đóng cổng 23:00… -->
-

### Triển khai trước mắt chỉ chạy local sau khi chạy local ổn áp sẽ deploy
- Nơi deploy backend / database: <!-- vd: Render, Railway, VPS… -->
- Nơi deploy frontend: <!-- vd: Vercel, Netlify… -->
- Tên miền:

### Ghi chú và ưu tiên của bạn
xây dựng 1 hệ thống mượt mà đáp ứng cho người dùng thật , bảo mật an toàn ,tối ưu chi phi khi deploy
