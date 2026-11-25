# Lộ trình Chung Cư Mini

Mục tiêu: hệ thống **dùng thật** cho một tòa chung cư mini thật ở Hà Nội (> 40 phòng, khoảng 150 người), **an toàn**, **chi phí thấp** (~200–300k đ/tháng). Chạy ổn định ở máy local rồi mới triển khai.
Nghiệp vụ chi tiết: [SPEC.md](SPEC.md). Bảo mật: [SECURITY.md](SECURITY.md).

## Nguyên tắc

1. **Bảo mật mặc định.** Mọi API mới phải kiểm tra quyền theo tòa và có test ma trận quyền chứng minh người tòa/phòng khác không đọc hay sửa được.
2. **Ít dữ liệu cá nhân nhất có thể.** Không lưu CCCD, có Thông báo quyền riêng tư, có chính sách xóa dữ liệu sau khi chuyển đi.
3. **Tiền không được sai.** Logic tính tiền là hàm thuần và có test. Hóa đơn đã phát hành không sửa được. Mọi thao tác liên quan tới tiền đều được ghi nhật ký.
4. **Cho người dùng thật dùng sớm.** MVP gồm tài khoản, hóa đơn và thông báo được chạy thử ở tòa thật trước khi làm chat và chợ.
5. **Tiết kiệm chi phí.** Dùng gói miễn phí khi đủ, phần còn lại đặt trên một VPS nhỏ.

## Bước 0: thống nhất với chủ nhà / quản lý (không cần code)

- [ ] Chủ nhà hoặc quản lý đồng ý dùng hệ thống và là người nhập dữ liệu thật.
- [ ] Xác nhận các khoản phí thật, quy định cọc, số ngày báo trước, quy trình thu tiền hiện tại.
- [ ] Phỏng vấn ngắn quản lý và 3–5 người thuê: họ khó chịu nhất ở khâu nào (hóa đơn, xe hay sự cố).
- [ ] Điền phần "Quy định riêng của tòa" trong `CLAUDE.md`, rồi chỉnh SPEC nếu cần.

## Các giai đoạn

| GĐ | Nội dung | Rủi ro cần làm kỹ | Trạng thái |
|---|---|---|---|
| 0 | Đặc tả, khung dự án, đăng nhập, phân quyền theo tòa | | ✅ |
| 0.5 | Nền móng an toàn: rate limit, khóa tạm tài khoản, phát hiện token bị đánh cắp, nhật ký audit, log có che dữ liệu nhạy cảm, kiểm tra cấu hình, test tích hợp + ma trận quyền, trang Quyền riêng tư, ESLint/Prettier, sao lưu | | ✅ |
| 1 | **Tài khoản & cư trú.** Admin: quản lý tòa và tài khoản quản lý. Quản lý: phòng, tài khoản người thuê, hợp đồng, cọc, thành viên, duyệt xe, báo chuyển đi và bàn giao. **Nhập hàng loạt từ Excel/CSV.** Quên mật khẩu theo hai cách: quản lý đặt lại, hoặc người dùng tự đặt lại qua email | Bàn giao trong một transaction; đổi người đại diện; người đã chuyển đi chỉ được xem; không lộ SĐT sang tòa khác; token đặt lại mật khẩu chỉ dùng 1 lần, hết hạn sau 30 phút, lưu dạng băm, phản hồi không lộ email có tồn tại hay không | ✅ |
| 2 | **Hóa đơn & thanh toán.** Đơn giá theo kỳ, chốt số, nháp, phát hành, QR VietQR (khi đã có tài khoản ngân hàng), người thuê báo đã chuyển, quản lý xác nhận, trả một phần, quá hạn sau ngày 15, in hóa đơn | Tạo nháp chạy lại không sinh trùng; hóa đơn đã phát hành không đổi; cron theo giờ VN; audit mọi thao tác tiền; test các giá trị biên; thêm Playwright | ✅ (Playwright: `npm run e2e`, chạy trong CI) |
| 2–3 | **Ẩn danh người đã chuyển đi sau 2 tháng** (SPEC 2.7): tác vụ định kỳ, sau khi đã quyết toán cọc và thanh toán đủ hóa đơn cuối | Không làm mất số liệu tiền; thu hồi phiên; test chạy theo giờ VN | ✅ |
| 3 | **Thông báo.** Thông báo trong app (Socket.IO), **PWA + Web Push**, bảng thông báo chung của tòa | Gửi đúng người; hủy đăng ký push khi đăng xuất hoặc chuyển đi; nội dung push không chứa số tiền hay chi tiết nhạy cảm | ✅ (chưa thử Web Push trên điện thoại thật; ảnh trong thông báo chung làm cùng GĐ4 khi có upload) |
| MVP | **Chạy thử ở tòa thật.** Triển khai, nhập dữ liệu thật, chạy song song một chu kỳ hóa đơn với cách thu cũ để đối chiếu | Sao lưu hằng ngày trước khi có dữ liệu thật | 🟡 Phần làm trên máy đã xong: CI, Docker Compose + Caddy, script sinh khóa / tạo admin / sao lưu / khôi phục / deploy, Playwright, [DEPLOY.md](DEPLOY.md). Còn: thuê VPS, tên miền, cài đặt, nhập dữ liệu thật |
| 4 | **Phiếu hỗ trợ + lịch lấy xe.** Đính kèm ảnh/video (lưu trên ổ đĩa server, tải về bằng đường dẫn ký ngắn hạn), bình luận, đánh giá; lấy xe trong khung 04:00–09:00, chốt lúc 21:30 | Kiểm tra loại và dung lượng tệp ở server; chặn sửa sau 21:30 kể cả khi gọi API trực tiếp | ✅ |
| 5 | **Chat** trong nhóm tòa và chat 1-1 | Giới hạn tốc độ gửi; chống XSS; rời nhóm khi chuyển đi | ✅ (chưa có thông báo đẩy cho tin nhắn; quản lý ẩn tin ở nhóm tòa) |
| 6 | **Chợ chung cư** | Bài tự ẩn khi hết hạn; người sắp chuyển đi không đặt hạn quá ngày chuyển | ✅ (ảnh lưu trên ổ đĩa; chưa thử ảnh thật trên điện thoại) |
| 7 | Dashboard doanh thu/công nợ, webhook ngân hàng (SePay) | Xác thực khóa webhook; chống ghi trùng theo mã giao dịch; không tự ghi khi vượt số nợ | ✅ (chưa thử với SePay thật vì chưa có tài khoản ngân hàng và địa chỉ công khai; Casso và tự sinh mã QR để sau) |

## Tiêu chuẩn "xong" của mỗi giai đoạn

1. Đọc mục tương ứng trong SPEC. Chỗ nào chưa rõ thì hỏi trước khi code.
2. Làm theo thứ tự schema/migration → service → route → test → giao diện, rồi cập nhật seed.
3. Test gồm: unit cho logic thuần; integration cho mọi route; **ma trận quyền** (admin / quản lý đúng tòa / quản lý tòa khác / người thuê đúng phòng / người thuê phòng khác / người đã chuyển đi). Từ giai đoạn 2 thêm Playwright cho luồng chính.
4. Giao diện làm theo skill `ui-ux-pro-max`, kiểm tra ở bề rộng 375px và trên máy tính, với từng vai trò.
5. Chạy `code-review`. Các phần đụng tới đăng nhập, tiền hoặc upload chạy thêm `security-review`.
6. `npm run check` phải qua (lint + format + test + build). `npm audit` không còn lỗ hổng mức high trong các gói chạy ở runtime.
7. Cập nhật bảng trạng thái ở trên và trong `CLAUDE.md`, rồi commit.

## Triển khai & chi phí (chốt cụ thể ở bước MVP)

| Thành phần | Lựa chọn | Chi phí/tháng |
|---|---|---|
| API + PostgreSQL + HTTPS | 1 VPS 2GB (Việt Nam hoặc Singapore), Docker Compose: Caddy (tự cấp HTTPS) + Node + Postgres | ~150–250k đ |
| Frontend | File tĩnh qua Caddy (hoặc Cloudflare Pages) | 0 |
| DNS, chống DDoS cơ bản | Cloudflare free | 0 |
| Sao lưu | `pg_dump` mã hóa hằng đêm lên Cloudflare R2 (miễn phí 10GB), giữ 30 ngày, thử khôi phục hằng tháng | 0 |
| Ảnh / video | Ổ đĩa của VPS (dung lượng 40GB+ là đủ; sao lưu cùng database) | 0 |
| Email đặt lại mật khẩu | Brevo hoặc Resend free | 0 |
| Giám sát | UptimeRobot free | 0 |
| Tên miền | .com / .vn | ~20–70k đ |

Môi trường: `local` → `staging` (cùng VPS, DB riêng) → `production`.
