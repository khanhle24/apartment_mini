# Đặc tả nghiệp vụ — Chung Cư Mini

Phiên bản 1.0 · chốt ngày 21/11/2026

Hệ thống hỗ trợ quản lý tòa chung cư mini: tính và gửi hóa đơn hằng tháng, xếp lịch lấy xe buổi sáng, quản lý phòng, người thuê, hợp đồng và tiền cọc, chợ đồ cũ trong tòa, chat, thông báo chung và phiếu hỗ trợ.

Giai đoạn đầu chạy cho **một tòa** (tòa của chủ dự án), nhưng dữ liệu thiết kế sẵn cho **nhiều tòa**.

---

## 1. Vai trò và phạm vi dữ liệu

| Vai trò | Phạm vi | Việc chính |
|---|---|---|
| **Admin hệ thống** | Mọi tòa | Tạo, sửa tòa; tạo, khóa tài khoản quản lý; gán quản lý vào tòa; gỡ bài chợ bất kỳ |
| **Quản lý** | Các tòa được gán | Phòng, người thuê, hợp đồng, cọc, đơn giá, chỉ số điện nước, hóa đơn, duyệt xe, xem lịch xe, thông báo, xử lý phiếu hỗ trợ, gỡ bài chợ |
| **Người thuê** | Phòng và tòa của mình | Xem hóa đơn, thanh toán, đăng ký giờ lấy xe, phiếu hỗ trợ, chợ, chat, đọc thông báo |

Quy tắc:
- Mọi bản ghi nghiệp vụ gắn `building_id`. Backend lọc theo quyền ở **mọi** truy vấn, không tin `building_id` hay `user_id` gửi từ client.
- Một quản lý có thể quản lý nhiều tòa. Một tòa có thể có nhiều quản lý.
- Tài khoản người thuê do quản lý tạo: **số điện thoại + mật khẩu tạm**, email tùy chọn. Lần đăng nhập đầu: đọc và **đồng ý Thông báo quyền riêng tư**, rồi bắt buộc đổi mật khẩu.
- **Quên mật khẩu:** (1) quản lý bấm "Đặt lại mật khẩu" → hệ thống sinh mật khẩu tạm, người thuê phải đổi khi đăng nhập; (2) người có email tự đặt lại qua đường link gửi về email (hết hạn 30 phút, dùng 1 lần).
- **Dữ liệu cá nhân tối thiểu:** chỉ lưu họ tên, SĐT, email (tùy chọn), phòng, biển số xe. **Không lưu số hay ảnh CCCD** — chủ nhà tự quản lý giấy tờ khai báo tạm trú ngoài hệ thống. Chi tiết: [SECURITY.md](SECURITY.md).

---

## 2. Phòng, người thuê, hợp đồng, tiền cọc (CN3)

### 2.1 Tài khoản và lượt ở
- `User` là tài khoản đăng nhập. Mỗi lần một người ở một phòng là một **lượt ở** (thành viên của hợp đồng) có ngày vào, ngày ra.
- Đổi phòng hoặc quay lại thuê = mở lượt ở mới; lịch sử hóa đơn cũ giữ nguyên.

### 2.2 Trạng thái phòng
`Trống` → `Đang thuê` ⇄ `Đang sửa chữa`

### 2.3 Trạng thái người thuê

| Trạng thái | Điều kiện | Quyền |
|---|---|---|
| **Đang ở** | Lượt ở đang hiệu lực, chưa báo chuyển đi | Đầy đủ |
| **Sắp chuyển đi** | Đang ở và đã có ngày chuyển đi dự kiến | Đầy đủ, bài chợ gắn nhãn **Pass đồ** |
| **Đã chuyển đi** | Lượt ở đã kết thúc | **Chỉ xem** hóa đơn cũ và kết quả quyết toán cọc **trong 2 tháng**. Mất mọi chức năng khác. Sau 2 tháng tài khoản bị ẩn danh (xem mục 2.7) |

### 2.4 Hợp đồng
- Mỗi phòng có tối đa **một hợp đồng hiệu lực** tại một thời điểm.
- Thông tin: phòng, **người đại diện** (người ký, người nhận hóa đơn), danh sách thành viên, **giá phòng thỏa thuận**, ngày bắt đầu, ngày kết thúc dự kiến, số ngày phải báo trước khi chuyển đi, ghi chú.
- Thêm thành viên vào phòng đang thuê: quản lý thêm vào hợp đồng; hóa đơn tính theo người tự cập nhật từ tháng đó.

### 2.5 Tiền cọc
- Số tiền cọc, ngày nhận, trạng thái: `Đang giữ` → `Đã hoàn` / `Hoàn một phần` / `Mất cọc`.
- Khi quyết toán, mỗi khoản khấu trừ ghi riêng: lý do (hư hỏng, nợ hóa đơn, vi phạm báo trước…) và số tiền. Số hoàn = cọc − tổng khấu trừ.

### 2.6 Quy trình chuyển đi (bàn giao)
1. Người thuê bấm **Báo chuyển đi** và chọn ngày, hoặc quản lý đặt hộ → trạng thái *Sắp chuyển đi*. Hệ thống cảnh báo nếu báo muộn hơn số ngày báo trước trong hợp đồng.
2. Đến ngày, quản lý mở màn **Bàn giao**: nhập chỉ số điện nước cuối → hệ thống tạo **hóa đơn cuối** → quyết toán cọc.
3. Trong cùng một giao dịch, hệ thống: kết thúc lượt ở, khóa xe của người đó, hạ mọi bài chợ đang mở, rút khỏi nhóm chat tòa, chuyển trạng thái *Đã chuyển đi*.
4. Nếu người rời đi là **người đại diện** và phòng còn người ở → bắt buộc chọn người đại diện mới trước khi bàn giao.
5. Người cuối cùng rời đi → hợp đồng kết thúc, phòng về *Trống*.

### 2.7 Lưu trữ dữ liệu người đã chuyển đi
- Sau khi chuyển đi **2 tháng** (và không còn ở tòa nào), hệ thống tự **ẩn danh** tài khoản: xóa họ tên, SĐT, email, mật khẩu, biển số xe, ghi chú gõ tay (hợp đồng, cọc, thanh toán); đăng xuất mọi thiết bị. Hóa đơn, thanh toán, quyết toán cọc chỉ giữ số liệu tiền để đối soát.
- Nếu hợp đồng do người đó đại diện còn hóa đơn chưa thu đủ (kể cả nháp) hoặc cọc chưa quyết toán thì **hoãn** ẩn danh cho đến khi xong việc tiền, để quản lý còn liên lạc được.
- Nếu người đó thuê lại (tòa cũ hoặc tòa khác) sau khi bị ẩn danh: quản lý tạo **tài khoản mới** như người mới.
- Trong 2 tháng đó, chỉ quản lý của **tòa ở gần nhất** mới đặt lại mật khẩu được cho người đó.

---

## 3. Hóa đơn hằng tháng (CN1)

### 3.1 Đơn giá
Quản lý chỉnh trong **Cài đặt tòa**. Đơn giá có ngày hiệu lực (có thể đặt trước giá cho tháng sau). Giá mặc định:

| Khoản | Đơn giá | Cách tính |
|---|---|---|
| Tiền phòng | Theo hợp đồng | Mỗi phòng |
| Điện | 3.800đ / số | (Số mới − Số cũ) × đơn giá |
| Nước | 30.000đ / khối | (Số mới − Số cũ) × đơn giá |
| Vệ sinh | 25.000đ / người | Số người ở |
| Gửi xe | 75.000đ / người | **Số người có đăng ký gửi xe** (không tính người không có xe) |
| Máy giặt sấy | 50.000đ / người | Số người ở |
| Internet | 75.000đ / phòng | Mỗi phòng |
| Thang máy | 25.000đ / người | Số người ở |

- **Số người trong tháng** = mọi người có ở trong phòng **bất kỳ ngày nào** của tháng. Vào giữa tháng hay chuyển đi giữa tháng đều tính **trọn tháng**.
- Khi tạo hóa đơn, đơn giá được **chép vào từng dòng hóa đơn**. Đổi giá sau đó không ảnh hưởng hóa đơn đã tạo.

### 3.2 Quy trình
1. **Cuối tháng**, quản lý mở màn **Chốt số**: danh sách phòng đang thuê, **số cũ tự điền** từ kỳ trước, quản lý nhập số mới.
   - Báo lỗi nếu số mới < số cũ; có tùy chọn *Thay đồng hồ* (nhập số cuối đồng hồ cũ và số đầu đồng hồ mới).
2. Bấm **Tạo hóa đơn** → hệ thống tính **bản nháp** cho mọi phòng đã đủ chỉ số. Phòng thiếu chỉ số được liệt kê riêng.
3. Quản lý xem lại, sửa chỉ số nếu sai (nháp tự tính lại), rồi bấm **Phát hành** (từng phòng hoặc tất cả).
4. Hóa đơn phát hành được gửi **trong app** cho **người đại diện** phòng; các thành viên khác trong phòng được xem. Người trong phòng tự chia tiền với nhau.

### 3.3 Trạng thái hóa đơn
`Nháp` → `Chưa thanh toán` → `Thanh toán một phần` → `Đã thanh toán`
- Quá **ngày hạn** (quản lý cài, ví dụ ngày 5 tháng sau) mà chưa trả đủ → `Quá hạn`.
- `Đã hủy`: chỉ khi tạo sai; hóa đơn đã có thanh toán thì không hủy được.
- Hóa đơn đã phát hành **không sửa số liệu**. Sai sót xử lý bằng hủy và tạo lại (nếu chưa thu) hoặc khoản điều chỉnh ở kỳ sau.

### 3.4 Thanh toán (giai đoạn 1: thủ công)
- Mỗi hóa đơn có **mã** dạng `HD{yymm}{mã phòng}`, ví dụ `HD2611P301`.
- Hóa đơn hiển thị **QR VietQR** chứa số tài khoản của tòa, số tiền còn nợ và nội dung là mã hóa đơn.
- Người thuê bấm **Tôi đã chuyển khoản**, có thể đính kèm ảnh màn hình → quản lý **xác nhận** và nhập số tiền thực nhận.
- Mỗi lần trả là một bản ghi thanh toán. Toàn bộ lịch sử thanh toán được lưu.
- **Webhook ngân hàng (giai đoạn 7, SePay):** khi tiền vào tài khoản của tòa, hệ thống đối chiếu nội dung chuyển khoản với mã hóa đơn.
  - **Tự ghi nhận** khi: đúng số tài khoản đã khai trong Cài đặt tòa, nội dung khớp **một** hóa đơn còn nợ (bỏ khoảng trắng/dấu, không phân biệt hoa thường; mã dài nhất thắng) và số tiền **không vượt số còn nợ**. Trả thiếu thì ghi như trả một phần. Thanh toán tạo ra có `confirmedById` rỗng (tự động), người đại diện được báo.
  - **Mọi trường hợp khác** (không có mã, khớp nhiều hóa đơn, vượt số nợ, hóa đơn đã trả đủ/đã hủy, sai tài khoản) vào hàng chờ "Ngân hàng" cho quản lý: **gán vào hóa đơn** (vẫn kiểm tra không vượt số nợ) hoặc **bỏ qua**. Không bao giờ tự ý ghi tiền thừa.
  - Chống ghi trùng theo mã giao dịch của nhà cung cấp; chỉ nhận giao dịch tiền VÀO.
  - Mỗi tòa có một khóa riêng do quản lý tạo trong Cài đặt tòa (hiện một lần, lưu dạng băm). Mới hỗ trợ SePay; Casso để sau.

### 3.5 Ví dụ kiểm tra
Phòng 3.500.000đ, 2 người, 2 người gửi xe, điện 120 số, nước 4 khối:
456.000 + 120.000 + 50.000 + 150.000 + 100.000 + 75.000 + 50.000 + 3.500.000 = **4.501.000đ**

---

## 4. Đăng ký giờ lấy xe buổi sáng (CN2)

- **Xe gắn với từng người** (và phòng của họ). Quản lý **duyệt** biển số; chỉ biển số đã duyệt mới dùng được.
- Chỉ người **có ít nhất một xe đã duyệt** mới thấy chức năng **Đăng ký giờ lấy xe**.
- Mẫu đăng ký: chọn xe (chỉ xe của mình), chọn giờ sáng hôm sau. Phòng tự điền.
- **Mỗi xe chỉ có một giờ cho mỗi ngày.** Ràng buộc duy nhất ở database theo (xe, ngày).
- Trước **21:30** được sửa hoặc hủy. **21:30 chốt**: khóa đăng ký cho ngày hôm sau.
- Sau khi chốt, hệ thống sắp danh sách theo giờ (cùng giờ thì ai đăng ký trước xếp trước) và **gửi thông báo cho quản lý**.
- Màn quản lý: danh sách theo khung 15 phút, có biển số, phòng, chủ xe; xe chưa đăng ký nằm cuối; có nút in.
- Giờ được phép chọn: khung buổi sáng do quản lý cài (mặc định 05:00–11:00; **tòa chạy thử: 04:00–09:00**). Mọi giờ tính theo giờ Việt Nam.

---

## 5. Chợ chung cư (CN4)

### 5.1 Bài đăng
Tiêu đề, danh mục (Đồ công nghệ, Sách, Đồ gia dụng, Quần áo, Nội thất, Khác), mô tả, ảnh (tối đa 6), tình trạng (Mới / Đã dùng), giá (0đ hiển thị **Miễn phí**), số lượng, thời hạn.

### 5.2 Thời hạn

| Người đăng | Thời hạn | Gia hạn |
|---|---|---|
| Đang ở | 3, 7, 14 hoặc 30 ngày | Được |
| Sắp chuyển đi | 7–14 ngày, **không quá ngày chuyển đi** | Không |
| Đã chuyển đi | Không đăng được; mọi bài bị hạ khi bàn giao | — |

Bài hết hạn tự ẩn ngay (lọc theo `expires_at`), một tác vụ định kỳ chuyển trạng thái sang *Hết hạn*.

### 5.3 Trạng thái bài
`Đang bán` → `Hết hàng` / `Hết hạn` / `Đã gỡ` (người bán tự gỡ) / `Bị gỡ` (quản lý hoặc admin, **bắt buộc ghi lý do**, người bán nhận thông báo)

### 5.4 Mua bán
1. Người mua bấm **Nhắn người bán** → mở chat 1-1 kèm thẻ bài đăng.
2. Người mua bấm **Đặt giữ** và chọn số lượng → người bán **Xác nhận** hoặc **Từ chối**. Số lượng đang giữ không cho người khác đặt.
3. Giao nhận và trả tiền trực tiếp giữa hai bên. **Hệ thống không giữ tiền.**
4. Người bán bấm **Đã giao** → số lượng giảm; về 0 thì *Hết hàng*. Đặt giữ quá 48 giờ không xác nhận thì tự hủy.

### 5.4a Quyết định khi làm (GĐ6)
- Ảnh bài đăng lưu trên ổ đĩa server như phiếu hỗ trợ; chỉ ảnh, không video.
- "Nhắn người bán" mở chat 1-1 và đính kèm **thẻ bài đăng** vào tin nhắn đầu tiên (thẻ gắn trong tin nhắn, bấm để xem bài).
- Số lượng đang giữ = lượt đã xác nhận + lượt chờ xác nhận còn hạn. Mỗi người một lượt đặt giữ đang hiệu lực cho một bài; người bán xác nhận rồi mới bấm Đã giao. Hủy được: người mua (chờ hoặc đã xác nhận), người bán (đã xác nhận).
- Người sắp chuyển đi chọn 7 hoặc 14 ngày, hạn bị rút về cuối ngày chuyển đi nếu vượt; khi báo chuyển đi, bài đang bán tự thành Pass đồ; hủy báo thì về bài thường. Gia hạn kéo dài thêm từ hạn hiện tại.
- Mỗi người bán tối đa 20 bài đang bán. Báo cáo tối đa 10 mỗi ngày. Báo lại bài đã bị bỏ qua thì mở lại báo cáo.

### 5.5 Khác
- Tab riêng **Pass đồ** cho bài của người sắp chuyển đi.
- Nút **Báo cáo** bài vi phạm → vào hàng chờ của quản lý.
- Chợ chỉ hiển thị trong phạm vi tòa của người xem.

---

## 6. Chat (CN5)
- **Nhóm chung của tòa**: mọi người đang ở và quản lý của tòa. Người đã chuyển đi bị rút khỏi nhóm.
- **Chat 1-1** giữa hai người cùng tòa (bao gồm chat với quản lý và chat từ bài chợ).
- Thời gian thực bằng Socket.IO; tải tin cũ theo con trỏ (id tin nhắn).
- Quản lý được ẩn tin vi phạm trong nhóm tòa (có thể hiện lại). Chat 1-1 là riêng tư, không ai khác đọc hay ẩn được.
- Chỉ người đang ở và quản lý của tòa tham gia; admin không vào chat. Chọn người nhắn riêng từ danh bạ cùng tòa (tên + mã phòng, không SĐT).
- Tin là văn bản thuần, tối đa 2000 ký tự, tối đa 20 tin/phút. Chưa có thông báo đẩy cho tin nhắn (làm sau nếu cần).
- Chống làm phiền: chặn người thuê khác (không chặn được quản lý) ở menu "⋮" của chat riêng; người bị chặn không nhắn riêng được. Người thuê mở tối đa 10 cuộc chat riêng mới mỗi ngày.
- Người chuyển đi rút khỏi nhóm và các chat 1-1; ẩn danh tài khoản thì xóa nội dung tin đã gửi.

## 7. Bảng thông báo chung
- Quản lý đăng thông báo cho tòa: tiêu đề, nội dung, ảnh, **ghim** bài quan trọng. (GĐ3 làm tiêu đề, nội dung, ghim; ảnh làm cùng GĐ4 khi có upload tệp.)
- Người thuê nhận thông báo trong app khi có bài mới.

## 8. Phiếu yêu cầu hỗ trợ (CN6)
- Người **đang ở** tạo phiếu: tiêu đề, loại (Điện, Nước, Thiết bị, Internet, Khác), mô tả, mức độ (Thường / Gấp), **ảnh hoặc video đính kèm** (tối đa 5 tệp; video ≤ 50MB).
- Trạng thái: `Mới` → `Đang xử lý` → `Hoàn thành` / `Từ chối` (bắt buộc lý do). Quản lý có thể hẹn giờ vào phòng.
- Bình luận qua lại giữa người thuê và quản lý. Sau khi hoàn thành, người thuê đánh giá 1–5 sao.

## 9. Thông báo trong app và Web Push
Mọi sự kiện quan trọng tạo một bản ghi thông báo và đẩy realtime: hóa đơn mới, hóa đơn sắp hoặc đã quá hạn, thanh toán được xác nhận, phiếu hỗ trợ đổi trạng thái, đặt giữ đồ, bài bị gỡ, thông báo chung mới, danh sách xe đã chốt (cho quản lý).
- Web là **PWA**: người dùng "Thêm vào màn hình chính" để dùng như app. Khi cho phép, họ nhận **thông báo đẩy (Web Push)** cả khi không mở app (iPhone cần iOS 16.4+ và đã thêm vào màn hình chính).
- Nội dung thông báo đẩy chỉ nêu sự kiện ("Có hóa đơn tháng 11"), **không chứa số tiền hay chi tiết riêng tư**; bấm vào mới mở app để xem.
- Đăng xuất hoặc chuyển đi thì hủy đăng ký nhận thông báo đẩy trên thiết bị đó.

---

## 10. Công nghệ

| Phần | Lựa chọn |
|---|---|
| Backend | Node.js 20, Express 5 |
| Database | PostgreSQL |
| Realtime | Socket.IO |
| Tác vụ định kỳ | node-cron (chốt xe 21:30, quá hạn hóa đơn, hết hạn bài chợ, hủy đặt giữ quá hạn) |
| Lưu tệp | Ổ đĩa của server (thư mục `UPLOAD_DIR`), tải về qua đường dẫn có chữ ký hết hạn sau 10 phút. Có thể chuyển sang kho đám mây (Cloudinary / R2) sau bằng cách thay `lib/storage.js` |
| Xác thực | JWT access + refresh token (cookie httpOnly, xoay vòng, phát hiện dùng lại), bcrypt, khóa tạm khi sai nhiều lần |
| Bảo vệ API | helmet, giới hạn tần suất, zod, nhật ký audit, log pino có che dữ liệu nhạy cảm |
| Email | Brevo / Resend (gói miễn phí) — đặt lại mật khẩu |
| Thông báo đẩy | PWA + Web Push (`web-push`, khóa VAPID) |
| Frontend | React 18 + Vite + TypeScript, Ant Design 5, React Router, TanStack Query |
| QR | VietQR (ảnh QR tạo từ URL, không cần key) — khi tòa có tài khoản ngân hàng |

## 11. Lộ trình
Xem [ROADMAP.md](ROADMAP.md): thứ tự giai đoạn, tiêu chuẩn "xong" của mỗi giai đoạn, kế hoạch triển khai và chi phí.

---

## 12. Đối chiếu với schema SQL của bản prototype trước (đã bỏ)

Bản prototype trước dùng schema SQL viết tay (đã xóa khỏi dự án). Ghi lại để biết vì sao thiết kế hiện tại khác. Schema đó đã làm tốt: nhiều tòa, lượt thuê và thành viên theo khoảng thời gian, đơn giá có hiệu lực, chụp đơn giá vào dòng hóa đơn, nháp có phiên bản, lệnh thanh toán chống ghi trùng, lịch xe, phiếu hỗ trợ, thông báo, chat tòa, chợ. Những điểm **lệch hoặc thiếu** so với đặc tả này:

| Mục | Schema hiện có | Đặc tả |
|---|---|---|
| Đăng nhập | `email` + `auth_subject` (nhà cung cấp ngoài) | Số điện thoại + mật khẩu băm, bắt đổi mật khẩu lần đầu |
| Phí gửi xe | Cơ sở `vehicle` (theo số xe) | Theo **số người có xe** |
| Người nhận hóa đơn | Mọi thành viên | **Người đại diện**; thành viên khác chỉ xem |
| Thanh toán | Một lệnh trả đủ; thiếu tiền vào nhật ký đối soát; xác nhận tay cần mã giao dịch ngân hàng | Cho phép **trả một phần**; xác nhận tay đơn giản, mã giao dịch không bắt buộc |
| Trạng thái hóa đơn | draft / approved + trạng thái thu | Thêm `Quá hạn`, `Đã hủy`, ngày hạn |
| Lịch xe | Tối đa **2 giờ**/xe/ngày, không giờ chốt | **1 giờ**/xe/ngày, chốt 21:30 |
| Duyệt xe | Không có | Quản lý duyệt biển số |
| Hợp đồng, cọc | Chỉ có `leases.monthly_rent` | Người đại diện, ngày báo trước, cọc, khấu trừ |
| Báo chuyển đi | Không có | Ngày chuyển đi dự kiến, trạng thái *Sắp chuyển đi* |
| Phòng | Chỉ mã phòng | Thêm trạng thái phòng |
| Phiếu hỗ trợ | submitted / accepted / resolved, không tệp đính kèm | Thêm `Từ chối`, loại, mức độ, ảnh/video, bình luận, đánh giá |
| Thông báo chung | Không ghim, không ảnh | Ghim, ảnh |
| Chat | Chỉ nhóm tòa | Thêm chat 1-1, ẩn tin |
| Chợ | Không ảnh, không đặt giữ, không báo cáo, không lý do gỡ | Ảnh, tình trạng, đặt giữ, báo cáo, lý do gỡ, gia hạn |
| Thông báo app | Có `invoice_deliveries` cho hóa đơn | Bảng `notifications` chung cho mọi sự kiện |
