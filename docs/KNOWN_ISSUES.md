# Danh sách lỗi đã phát hiện

Cập nhật: 25/11/2026. Nguồn: review giai đoạn 7 và review toàn dự án sau giai đoạn 7.
Trạng thái: ⬜ chưa sửa · ✅ đã sửa · ➖ giữ nguyên có lý do.

## Chưa sửa

Không còn lỗi nào.

## Đã sửa

| # | Mức | Lỗi | Vị trí | Commit |
|---|---|---|---|---|
| 1 | Quan trọng | Mọi khoản tiền vào tài khoản đều lưu và báo quản lý | `bank.service.js` | chưa commit (chỉ báo khi nội dung có mã hóa đơn) |
| 2 | Quan trọng | Ẩn danh không xóa nội dung giao dịch ngân hàng | `anonymize.service.js` | chưa commit (xóa `content`, `referenceCode`) |
| 3 | Bảo mật | Đổi email không cần nhập lại mật khẩu | `users.service.js`, `ProfilePage.tsx` | chưa commit (bắt nhập mật khẩu hiện tại) |
| 4 | Nhỏ | Khoản tự báo bị đóng làm mất ghi chú cũ | `bank.service.js` | chưa commit (giữ ghi chú, nối lý do) |
| 5 | Nhỏ | Gán tay được giao dịch vào sai tài khoản nhận | `bank.service.js`, `BankTab.tsx`, migration `20261129100000_bank_wrong_account` | chưa commit (cờ `wrongAccount`, chặn gán, vẫn cho bỏ qua) |
| 6 | Nhỏ (quy ước) | Ghi cứng mã màu trong component | 6 tệp frontend | chưa commit (dùng `theme.useToken()`) |
| 7 | Quan trọng | Khoản người thuê báo vẫn treo "Chờ xác nhận" sau khi ngân hàng đã ghi đủ tiền, xác nhận thì báo vượt số nợ | `backend/src/modules/bank/bank.service.js` | `b6d3c30` |
| 8 | Quan trọng | Hộp thoại "Gán hóa đơn" lọc hóa đơn còn nợ sau khi chỉ lấy 30 dòng, tòa nhiều hóa đơn có thể không thấy hóa đơn cần gán | `frontend/src/pages/manager/billing/BankTab.tsx` | `b6d3c30` |
| 9 | Nhỏ | Giới hạn tần suất webhook dùng mã tòa chưa chuẩn hóa (`1`, `01`, `001` có bộ đếm riêng) | `backend/src/middleware/rateLimit.js` | `b6d3c30` |
| 10 | Nhỏ | So số tài khoản nhận nguyên văn, có khoảng trắng là không tự khớp | `backend/src/modules/bank/bank.service.js` | `b6d3c30` |
| 11 | Có từ trước | Test "Báo quản lý khi chốt danh sách" fail khi chạy sau 21:30 giờ VN | `backend/tests/pickups.test.js` | `72d3c50` |

## Giới hạn đã biết (không phải lỗi, chưa làm)

- Webhook mới hỗ trợ SePay, chưa có Casso; chưa thử với SePay thật (chưa có tài khoản ngân hàng và địa chỉ công khai).
- Mã QR vẫn dùng dịch vụ `img.vietqr.io`, chưa tự sinh ở server.
- Chưa thử trên thiết bị thật: Web Push, tải ảnh chợ từ điện thoại; giao diện quản lý của chợ và chat chưa kiểm tra trên trình duyệt.
- Tin nhắn chat chưa có thông báo đẩy.
