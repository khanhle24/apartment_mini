# Bảo mật & quyền riêng tư

Checklist này phải được rà lại khi thêm chức năng mới và trước khi triển khai. ✅ là đã làm, ⬜ là chưa làm (kèm giai đoạn dự kiến).
Tài liệu này không phải tư vấn pháp lý. Quy định về dữ liệu cá nhân (Luật Bảo vệ dữ liệu cá nhân 2025, Nghị định 13/2023/NĐ-CP) cần được đối chiếu với văn bản chính thức.

## 1. Xác thực

- ✅ Đăng nhập bằng SĐT + mật khẩu. Mật khẩu băm bằng bcrypt (cost 11) và không bao giờ trả ra API.
- ✅ Mật khẩu tối thiểu 8 ký tự, có cả chữ và số. Tài khoản mới phải đổi mật khẩu tạm.
- ✅ Sai mật khẩu 5 lần liên tiếp thì tài khoản bị khóa 15 phút (`failedLoginCount` tăng nguyên tử, `lockedUntil`). Khóa theo tài khoản nên đổi mạng cũng không lách được.
- ✅ Giới hạn tần suất được thiết kế cho cả tòa **dùng chung một IP (Wi-Fi)**:
  - đăng nhập chỉ đếm lần thất bại: tối đa 5 lần sai / 15 phút cho mỗi cặp IP + SĐT, và 50 lần sai / 15 phút cho mỗi IP;
  - API sau đăng nhập: 300 request / phút cho mỗi tài khoản (không tính theo IP);
  - các route auth khác: 1000 / 15 phút cho mỗi IP.
- ✅ Chống dò tài khoản: sai SĐT và sai mật khẩu trả cùng thông báo, thời gian phản hồi tương đương. Lần sai gây khóa vẫn trả 401 như thường. SĐT không tồn tại cũng bị chặn 429 từ lần thứ 6 với cùng thông báo. Rủi ro còn lại: kẻ tấn công dùng nhiều IP vẫn có thể phân biệt được (chấp nhận).
- ✅ Access token JWT sống 15 phút và chỉ giữ trong bộ nhớ trình duyệt.
- ✅ Refresh token nằm trong cookie `HttpOnly`, `SameSite=Strict`, `Path=/api/auth`, và `Secure` khi chạy production. DB chỉ lưu bản băm SHA-256.
- ✅ Refresh token được xoay vòng sau mỗi lần dùng. Nếu một token **đã bị xoay vòng** được dùng lại sau quá 20 giây thì đó là dấu hiệu bị đánh cắp: toàn bộ phiên của người dùng bị thu hồi và ghi `AUTH_REFRESH_REUSE`. Token đã thu hồi do đăng xuất hoặc đổi mật khẩu chỉ trả 401, không ảnh hưởng phiên khác.
- ✅ Đổi mật khẩu thì đăng xuất mọi thiết bị.
- ⬜ (GĐ1) Quản lý đặt lại mật khẩu cho người thuê bằng mật khẩu tạm.
- ⬜ (GĐ1) Tự đặt lại mật khẩu qua email: token chỉ dùng 1 lần, hết hạn sau 30 phút, lưu dạng băm, phản hồi không cho biết email có tồn tại hay không, có rate limit.
- ⬜ (trước MVP) Khi chạy nhiều instance thì chuyển bộ đếm rate limit sang Redis.

## 2. Phân quyền

- ✅ Danh tính chỉ lấy từ token (`req.access`). Không bao giờ tin `userId` hay `buildingId` client gửi lên.
- ✅ Mọi truy vấn đều lọc theo tòa (`buildingScope`, `assertBuildingAccess`).
- ✅ Người đã chuyển đi chỉ được xem. Người chưa hoàn tất bước đầu bị chặn ở mọi API nghiệp vụ (`requireOnboarded`).
- ✅ Test ma trận quyền (`backend/tests/permissions.test.js`) bắt buộc cho mọi route mới.
- ✅ Quản lý chỉ quản trị tài khoản người thuê **đang ở tòa mình**, hoặc đã chuyển đi mà lần ở gần nhất là tòa mình. Người đã sang tòa khác thì quản lý tòa cũ mất quyền (security-review 23/11/2026 phát hiện, đã sửa, có test).
- ⬜ (mỗi GĐ) Mở rộng ma trận quyền cho từng module mới.

## 3. Dữ liệu vào / ra

- ✅ Mọi input được kiểm tra bằng zod. Giới hạn body 1MB.
- ✅ Lỗi không lường trước chỉ trả thông báo chung, chi tiết chỉ nằm trong log server.
- ✅ API trả JSON kèm CSP `default-src 'none'`, `frame-ancestors 'none'` và các header của helmet.
- ✅ Giao diện React tự escape. Không dùng `dangerouslySetInnerHTML`.
- ✅ Tin nhắn chat là văn bản thuần: server bỏ ký tự điều khiển và ký tự đảo chiều chữ, giao diện hiển thị bằng React (tự escape), không tự biến thành liên kết.
- ⬜ (GĐ1) SĐT của người khác chỉ hiện ở nơi cần thiết và chỉ trong cùng tòa.

### Thông báo & Web Push (GĐ3)

- ✅ Thông báo trong app: `userId` luôn lấy từ token; đọc thông báo của người khác trả 404; mọi route có `requireOnboarded`.
- ✅ **Chống SSRF ở đăng ký Web Push:** địa chỉ `endpoint` do trình duyệt gửi lên và server sẽ POST tới đó, nên chỉ nhận HTTPS, cổng 443, không kèm tài khoản, và tên miền thuộc dịch vụ đẩy của Chrome/Edge (`fcm.googleapis.com`), Firefox, Apple, Windows. Có test cho các địa chỉ giả mạo (localhost, 169.254.x, tên miền gắn đuôi...).
- ✅ Một thiết bị (endpoint) chỉ thuộc một người dùng: người khác đăng nhập và bật lại trên cùng máy thì chuyển sang người đó, người cũ hết nhận. Không hủy được thiết bị của người khác. Tối đa 10 thiết bị mỗi người.
- ✅ Hủy đăng ký đẩy khi: đăng xuất (thiết bị đó), chuyển đi, quản lý đặt lại mật khẩu, khóa tài khoản, ẩn danh; thiết bị báo 404/410 thì xóa.
- ✅ Nội dung thông báo đẩy chỉ có tiêu đề và đường dẫn (không có `body`, không số tiền). Service worker chỉ mở đường dẫn nội bộ.
- ✅ Thông báo được gửi (realtime + đẩy) bởi bộ gửi nền SAU khi transaction tạo ra nó đã commit; mỗi thông báo gửi đúng một lần (`FOR UPDATE SKIP LOCKED`). Bộ gửi chỉ chạy một bản: nếu sau này chạy nhiều bản API thì vẫn không gửi trùng.
- ✅ Kênh realtime (Socket.IO) xác thực bằng access token trong `auth` (không đưa lên URL), mỗi người chỉ vào phòng của mình, tự ngắt khi token hết hạn (client làm mới rồi nối lại), tài khoản bị khóa không nối được; client không gửi được sự kiện nào lên.
- ✅ Nội dung bảng thông báo chung hiển thị dạng văn bản (React tự escape), tối đa 5000 ký tự; chỉ quản lý đúng tòa đăng / sửa / xóa, có audit.
- ✅ Khóa VAPID riêng nằm trong biến môi trường, không commit. ⬜ (MVP) Tạo khóa riêng cho production.
- ⚠️ Khi triển khai: CSP của trang web cần `connect-src` cho kênh realtime (`wss://` của API) và `img-src https://img.vietqr.io`; máy chủ web phải phục vụ `/sw.js` với `Cache-Control: no-cache`; reverse proxy cần cho phép WebSocket (`/socket.io`).
- ⬜ Thử Web Push thật trên Android (Chrome) và iPhone (iOS 16.4+, đã thêm vào Màn hình chính) trước khi mở cho cư dân.

### Chat (GĐ5)

- ✅ Chỉ người **đang ở** và quản lý của tòa vào chat; admin không tham gia; người đã chuyển đi bị chặn. Quyền tính theo tình trạng hiện tại (đang ở tòa nào), không dựa vào bảng thành viên cũ. Cuộc trò chuyện không được phép xem trả 404.
- ✅ Chat 1-1 là riêng tư: chỉ hai người trong cuộc đọc và gửi được; quản lý và admin không đọc được, cũng không ẩn được tin trong chat riêng. Chỉ nhắn được người cùng tòa đang ở; một cặp người chỉ có một cuộc trò chuyện (khóa duy nhất).
- ✅ Danh bạ nhắn riêng chỉ hiện **tên và mã phòng** của người cùng tòa, không có SĐT. (Quyết định thiết kế: mã phòng giúp phân biệt trùng tên; nếu muốn ẩn thì sửa `people()` và `senderRoom` trong `chat.service.js`.)
- ✅ Gửi tối đa 20 tin/phút/tài khoản, mỗi tin ≤ 2000 ký tự. Người nhận realtime được tính lại ở mỗi tin (người vừa chuyển đi không nhận nữa), có test.
- ✅ Quản lý ẩn / hiện tin ở nhóm tòa có audit (`CHAT_MESSAGE_HIDDEN`, không ghi nội dung); người thuê chỉ thấy "tin đã bị ẩn".
- ✅ Bàn giao rút người chuyển đi khỏi nhóm và mọi chat 1-1; ẩn danh tài khoản xóa nội dung mọi tin họ đã gửi.
- ✅ **Chống làm phiền ở chat riêng:** người dùng chặn được người thuê khác (không chặn được quản lý); người bị chặn không gửi hay mở chat riêng mới được, nhóm chung không bị ảnh hưởng (vi phạm ở đó do quản lý ẩn tin). Người thuê mở tối đa 10 cuộc chat riêng mới mỗi ngày; chặn tối đa 200 người; ẩn danh xóa các quan hệ chặn.
- ✅ Realtime không gây bão yêu cầu: tin đến được đưa thẳng vào màn hình, danh sách và số chưa đọc được làm mới gộp (một lần mỗi 1,5 giây), tránh chạm giới hạn 300 yêu cầu/phút.
- ⬜ Chưa có báo cáo tin nhắn riêng cho quản lý (chat riêng không ai khác đọc được, đây là chủ ý); chưa có thông báo đẩy cho tin nhắn (chỉ số chưa đọc và realtime khi đang mở app).

### Chợ chung cư (GĐ6)

- ✅ Chợ chỉ hiển thị trong tòa của người xem: người thuê chỉ thấy bài đang bán và còn hạn của tòa mình; tòa khác, quản lý tòa khác, người đã chuyển đi không xem được (có test ma trận quyền cho mọi route).
- ✅ Người bán, người mua và tòa luôn lấy từ token / lượt ở, không nhận từ body. Người bán không đặt giữ món của chính mình; chỉ người bán xử lý lượt đặt giữ của bài mình (người khác nhận 404).
- ✅ **Không giữ vượt số lượng:** đặt giữ, xác nhận, giao, hủy đều khóa dòng bài đăng (`SELECT … FOR UPDATE`); mỗi người chỉ có một lượt đang hiệu lực cho một bài (index duy nhất một phần). Có test hai người đặt đơn vị cuối cùng cùng lúc.
- ✅ Đặt giữ chờ quá 48 giờ không còn giữ hàng ngay (lọc theo thời gian) và tự hủy bằng tác vụ định kỳ 10 phút; bài hết hạn ẩn ngay và đổi trạng thái cùng tác vụ đó.
- ✅ Thời hạn đúng SPEC 5.2; báo chuyển đi chuyển bài đang bán thành Pass đồ và rút hạn về ngày chuyển đi; bàn giao hạ bài và hủy đặt giữ của người đi.
- ✅ Quản lý / admin gỡ bài phải ghi lý do, có audit (`LISTING_REMOVED`, không ghi lý do); người bán nhận thông báo kèm lý do. Báo cáo: mỗi người một báo cáo mỗi bài, tối đa 10 báo cáo/24 giờ.
- ✅ Ảnh bài đăng: chỉ ảnh (JPEG/PNG/WebP, ≤ 10MB, tối đa 6), chỉ tệp của chính người đăng, cùng tòa, chưa dùng; tải về bằng đường dẫn ký ngắn hạn. Ảnh của bài đã kết thúc quá 60 ngày bị xóa. Ẩn danh xóa mô tả bài và lý do báo cáo.
- ✅ Thẻ bài đăng trong chat chỉ gắn vào chat riêng và là bài đang bán của chính tòa.
- ⬜ Chưa có đánh giá người bán / người mua; hệ thống không giữ tiền nên tranh chấp giao nhận do hai bên tự giải quyết (có thể báo cáo bài).

### Hóa đơn & thanh toán (GĐ2)

- ✅ Người thuê chỉ xem được hóa đơn của hợp đồng mình từng ở, và chỉ các kỳ mình có mặt; nháp và hóa đơn đã hủy không hiện. Hóa đơn không được phép xem trả 404 giống hóa đơn không tồn tại (không lộ sự tồn tại).
- ✅ Mọi thao tác tiền (báo / xác nhận / từ chối / hủy / phát hành) khóa dòng hóa đơn (`SELECT … FOR UPDATE`) nên hai thao tác đồng thời không thu vượt số còn nợ. Có test xác nhận hai khoản cùng lúc.
- ✅ Người thuê chỉ tạo được khoản "chờ xác nhận" (tối đa 5 khoản chờ trên một hóa đơn); chỉ quản lý của tòa mới đổi được số tiền đã thu. Hóa đơn đã phát hành không sửa; muốn đổi phải hủy (chỉ khi chưa có thanh toán) rồi lập lại, mã có hậu tố R2, R3.
- ✅ Tổng hóa đơn được kiểm tra ≤ 2 tỷ trước khi ghi để lỗi nhập nhầm không thành lỗi 500; tạo hàng loạt bỏ qua phòng lỗi và báo từng phòng.
- ✅ Thông báo trong app không chứa số tiền (xem SPEC mục 9).
- ⚠️ **Mã QR dùng dịch vụ công khai `img.vietqr.io`**: trình duyệt người xem gửi số tài khoản của tòa, số tiền còn nợ và mã hóa đơn tới bên thứ ba này (không có thông tin cá nhân của người thuê). Khi triển khai, CSP của trang web phải cho phép `img-src https://img.vietqr.io`. Muốn bỏ phụ thuộc: tự sinh QR ở phía server (chuỗi VietQR EMV) — để dành, làm cùng webhook ngân hàng ở GĐ7.
- ⬜ Ảnh chụp chứng từ chuyển khoản của người thuê: chưa có (hạ tầng upload đã có từ GĐ4; gắn vào thanh toán làm ở lần sau).

### Dashboard & webhook ngân hàng (GĐ7)

- ✅ Webhook `POST /api/webhooks/sepay/:buildingId` công khai nhưng bắt buộc `Authorization: Apikey <khóa>`. Mỗi tòa một khóa ngẫu nhiên 256 bit, DB chỉ lưu SHA-256, so sánh bằng `timingSafeEqual`; thiếu khóa, sai khóa, khóa của tòa khác, tòa không tồn tại đều trả cùng một lỗi 401 (không lộ tòa nào tồn tại). Đổi khóa làm khóa cũ hết hiệu lực ngay; có giới hạn 120 yêu cầu/phút cho mỗi IP + tòa.
- ✅ Chống ghi trùng bằng ràng buộc duy nhất (tòa, nhà cung cấp, mã giao dịch): SePay gửi lại hay gửi đồng thời đều chỉ ghi tiền một lần (có test gửi 3 lần song song). `Payment.bankTxnRef` cũng duy nhất.
- ✅ Tự ghi nhận chỉ khi khớp một hóa đơn của **đúng tòa**, còn nợ, số tiền không vượt số còn nợ, đúng số tài khoản đã khai; khóa dòng hóa đơn như các thao tác tiền khác. Còn lại vào hàng chờ cho quản lý; gán tay cũng kiểm tra đúng tòa và không vượt số nợ. Có audit `PAYMENT_AUTO_CONFIRMED`, `BANK_TXN_ASSIGNED`, `BANK_TXN_DISMISSED`, `BANK_WEBHOOK_KEY_ROTATED`, `BANK_WEBHOOK_DISABLED`.
- ✅ Dữ liệu SePay gửi qua schema zod (bỏ trường lạ, giới hạn độ dài, số tiền nguyên dương ≤ 2 tỷ); nội dung chuyển khoản cắt tối đa 300 ký tự và chỉ hiển thị dạng văn bản.
- ✅ `/api/dashboard` và `/api/bank/*` chỉ admin và quản lý của tòa (có test ma trận quyền); người thuê nhận 403.
- ⚠️ Nội dung chuyển khoản lưu trong `BankTransaction.content` có thể chứa tên người chuyển. Chưa có tác vụ xóa/ẩn danh bảng này khi người thuê chuyển đi; nếu cần theo chính sách dữ liệu cá nhân thì thêm vào `anonymize.service.js`.
- ⚠️ Chưa kiểm tra với SePay thật (định dạng dữ liệu theo tài liệu công khai của SePay). Khi triển khai: tạo webhook trên SePay trỏ tới địa chỉ công khai, thử chuyển khoản nhỏ rồi đối chiếu.

## 4. Upload tệp

**Nhập Excel (GĐ1):**
- ✅ Chỉ admin/quản lý của tòa. Chỉ nhận 1 file `.xlsx` ≤ 2MB, kiểm tra cả chữ ký file (zip `PK`) chứ không chỉ đuôi tên. File chỉ giữ trong RAM, không ghi ra đĩa.
- ✅ Tối đa 1000 dòng mỗi trang. Kiểm tra toàn bộ trước, lưu trong một transaction: có lỗi ở đâu thì không lưu gì.
- ✅ Mật khẩu tạm chỉ trả về một lần. File CSV mật khẩu được tạo trên trình duyệt và có cảnh báo xóa sau khi phát.
- ⚠️ Rủi ro còn lại: file zip nén cực mạnh (zip bomb) có thể tốn RAM khi giải nén. Chấp nhận vì chỉ quản lý đã đăng nhập mới tải lên được. Có thể thêm giới hạn kích thước sau khi giải nén nếu cần.
- ⚠️ `exceljs` kéo theo `uuid` < 11.1.1 (advisory mức moderate, chỉ ảnh hưởng hàm v3/v5/v6 khi truyền `buf`). Code không gọi theo cách đó. Theo dõi bản cập nhật exceljs.

**Ảnh / video (GĐ4):** lưu trên ổ đĩa server (`UPLOAD_DIR`, mặc định `backend/storage`, không commit).

- ✅ Chỉ nhận ảnh JPEG/PNG/WebP và video MP4/MOV/WebM. **Nhận dạng theo nội dung thật** (chữ ký đầu tệp), không tin đuôi tên hay Content-Type do client gửi. Ảnh ≤ 10MB, video ≤ 50MB, kiểm tra ở server. Có test với HTML, SVG, tệp thực thi đội lốt `.jpg`.
- ✅ Không nhận SVG, HTML, GIF, tệp thực thi; ảnh HEIC báo riêng để người dùng chọn lại JPEG.
- ✅ Tên tệp và thư mục do server tự đặt (UUID), người dùng không chọn được nên không có path traversal; `absolutePath()` từ chối khóa trỏ ra ngoài thư mục lưu trữ.
- ✅ Tải lên chỉ người thuê đang ở (vào tòa mình) và quản lý / admin (tòa mình có quyền). Tối đa 10 tệp chưa dùng và 30 tệp mỗi 24 giờ cho mỗi người (chống làm đầy ổ đĩa). Tệp chưa gắn vào đâu quá 24 giờ và tệp tạm bỏ dở quá 1 giờ bị dọn tự động.
- ✅ Chỉ gắn được tệp do chính mình tải, cùng tòa, chưa dùng (một lệnh UPDATE có điều kiện nên hai phiếu cùng lúc không dùng chung một tệp).
- ✅ **Tải tệp về bằng đường dẫn có chữ ký HMAC, hết hạn sau 10 phút**, chỉ ứng với đúng một tệp. API chi tiết phiếu / thông báo (đã kiểm tra quyền) mới trả đường dẫn này, nên người ngoài phòng / tòa không lấy được. Mọi lý do từ chối đều trả 404 giống nhau. Phản hồi có `X-Content-Type-Options: nosniff` và `Content-Type` do server xác định.
- ✅ Ẩn danh tài khoản xóa cả tệp trên đĩa của người đó.
- ⚠️ Đường dẫn ký bị lộ trong 10 phút thì ai có đường dẫn cũng xem được tệp đó (như S3 presigned URL). Chấp nhận vì thời hạn ngắn.
- ⚠️ Khi triển khai: **sao lưu thư mục `UPLOAD_DIR` cùng database**, đặt nó ngoài thư mục mã nguồn, và đặt giới hạn `client_max_body_size` / `request_body max_size` ở reverse proxy ≥ 50MB cho `/api/media`.
- ⬜ Không quét virus. Tệp chỉ được trả về dưới dạng ảnh / video có nosniff nên không thực thi được trên trình duyệt; nếu sau này cho tải các loại tệp khác (PDF, Word) thì phải thêm bước quét.

## 5. Nhật ký & giám sát

- ✅ Bảng `AuditLog` ghi lại: đăng nhập (thành công / thất bại / bị khóa), đăng xuất, đổi mật khẩu, phát hiện token bị dùng lại, đồng ý quyền riêng tư, tạo/sửa tòa.
- ✅ Log HTTP có cấu trúc (pino). Header `Authorization`, cookie, mật khẩu, token và SĐT đều bị che.
- ✅ Audit cho đổi vai trò, đặt lại mật khẩu, quyết toán cọc, và (GĐ2) đổi bảng giá, chốt số, tạo/phát hành/hủy/điều chỉnh hóa đơn, báo / ghi nhận / xác nhận / từ chối thanh toán, chuyển hóa đơn quá hạn.
- ⬜ (GĐ5–6) Audit cho gỡ bài.
- ⬜ (MVP) UptimeRobot, cảnh báo khi API lỗi 5xx tăng đột biến.

## 6. Cấu hình & bí mật

- ✅ Biến môi trường được kiểm tra khi khởi động. Production từ chối chạy nếu secret là giá trị mẫu, ngắn hơn 32 ký tự, hai secret trùng nhau, CLIENT_ORIGIN không phải https, hoặc `TRUST_PROXY` < 1.
- ✅ `.env` không được commit. `.env.example` chỉ chứa giá trị dùng khi phát triển.
- ✅ Secret production chỉ nằm trong `deploy/.env` trên VPS (quyền 600, không commit). Sinh bằng `deploy/gen-secrets.sh` (ngẫu nhiên, JWT 96 ký tự hex). Đổi ngay nếu nghi bị lộ.
- ✅ Production không chạy `db:seed`; admin đầu tiên tạo bằng `scripts/create-admin.js` (mật khẩu tạm in một lần, bắt đổi khi đăng nhập).

## 7. Hạ tầng (MVP)

- ✅ HTTPS bắt buộc: Caddy tự cấp chứng chỉ, chuyển http → https, HSTS. `TRUST_PROXY=1` (đặt 2 nếu thêm Cloudflare). Đã thử bằng Docker trên máy với `DOMAIN=localhost`.
- ✅ Header cho giao diện: CSP chặt (script chỉ từ chính trang; ngoại lệ font Google và ảnh `img.vietqr.io`; `style 'unsafe-inline'` vì Ant Design), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`. API giữ CSP `default-src 'none'` của riêng nó. Đã chạy thử luồng đăng nhập trên bản production: không có vi phạm CSP, WebSocket `wss://` chạy, cookie phiên `Secure; HttpOnly; SameSite=Strict`.
- ✅ PostgreSQL và API không mở cổng ra ngoài (chỉ trong mạng Docker nội bộ); container API chạy bằng user `node`, không phải root.
- ✅ (Trên VPS) Tự động cập nhật bảo mật hệ điều hành, SSH chỉ dùng khóa (tắt root và mật khẩu), `ufw` chỉ mở 22/80/443, swap, giới hạn log Docker — gộp trong `deploy/setup-vps.sh` (kiểm tra cấu hình SSH trước khi áp dụng). Đã chạy trên VPS demo.
- ✅ CI chạy `scripts/audit-runtime.mjs` mỗi lần push: chặn lỗ hổng high/critical trong gói chạy thật. Ngoại lệ có ghi rõ: các gói chỉ thuộc Prisma CLI (`prisma`, `@prisma/config`, `deepmerge-ts`, `effect`). Đã nâng `nodemailer` 7 → 10 để sửa lỗ hổng SMTP command injection.

- ✅ Bản demo công khai (`DEMO_MODE=true`, mặc định tắt): nút "Dùng thử" vào thẳng tài khoản demo theo vai trò, mật khẩu tài khoản demo ngẫu nhiên không ai biết. Hai lớp chặn để không chạm dữ liệu thật: đăng nhập demo và lệnh xóa-tạo lại chỉ chạy khi DB có dấu `DEMO_SEEDED` (hoặc DB trống). Trên bản demo chặn đổi/đặt lại mật khẩu, sửa hồ sơ, tạo/khóa quản lý, tải tệp (`demo.guard.js`, có test cả đường dẫn viết hoa). Security-review 05/12/2026: không phát hiện lỗ hổng.
- ✅ Ảnh được thu nhỏ và vẽ lại trên máy người dùng trước khi tải lên (bỏ EXIF/GPS); máy chủ vẫn kiểm tra chữ ký tệp và dung lượng như cũ.

## 8. Sao lưu

- ✅ Local: `npm run db:backup` / `npm run db:restore` (khôi phục vào DB mới, không ghi đè).
- ✅ `deploy/backup.sh` (cron hằng đêm): `pg_dump` + nén thư mục ảnh/video, giữ 30 ngày, đẩy ra ngoài bằng `rclone` (dùng remote `crypt` để mã hóa). `deploy/restore.sh verify` thử khôi phục vào DB tạm rồi xóa — đã chạy thử với Docker trên máy.
- ⬜ (Trên VPS) Bật cron, cấu hình rclone, thử khôi phục mỗi tháng.

## 9. Quyền riêng tư

- ✅ **Không lưu CCCD** (số hay ảnh), không lưu thông tin thẻ hay tài khoản ngân hàng của người thuê.
- ✅ Người dùng phải đồng ý Thông báo quyền riêng tư ở lần đăng nhập đầu, có thể xem lại bất cứ lúc nào (`/privacy`). Thời điểm đồng ý được lưu và ghi audit.
- ⬜ (GĐ1) Khi chuyển đi: giữ hóa đơn để đối chiếu, ẩn khỏi danh bạ tòa, hủy đăng ký push.
- ✅ **Chính sách lưu trữ đã chốt: ẩn danh tài khoản 2 tháng sau khi chuyển đi** (`modules/users/anonymize.service.js`, chạy 00:20 hằng ngày giờ VN và lúc khởi động). Xóa họ tên, SĐT, email, ảnh, mật khẩu (thay bằng chuỗi ngẫu nhiên), biển số và mô tả xe, thông báo, IP và trình duyệt trong nhật ký, ghi chú gõ tay ở hợp đồng / cọc / thanh toán (giữ số tiền và lý do khấu trừ cọc); xóa mọi phiên và token đặt lại mật khẩu; khóa tài khoản; ghi audit `USER_ANONYMIZED` (không chứa thông tin cá nhân). Hóa đơn, thanh toán, cọc giữ lại số tiền để đối soát. SĐT, email được giải phóng. **Chưa ẩn danh nếu** còn lượt ở đang mở ở bất kỳ phòng nào, hoặc hợp đồng do người đó đại diện còn hóa đơn nháp / chưa thu đủ hoặc tiền cọc chưa quyết toán (quản lý còn cần liên lạc); xong việc tiền là tự ẩn danh ở lần chạy sau. Quản lý không đặt lại mật khẩu được tài khoản đã ẩn danh. ⬜ Khi có Web Push (GĐ3) và ảnh/tệp (GĐ4): xóa thêm đăng ký push và tệp của người đó.
- ⬜ (GĐ1) Quản lý có chức năng xuất dữ liệu hoặc xóa dữ liệu của một người theo yêu cầu.

## 10. Khi có sự cố lộ dữ liệu

1. Khóa các tài khoản liên quan và thu hồi mọi phiên (xóa refresh token).
2. Đổi `JWT_*_SECRET` (mọi người sẽ phải đăng nhập lại) và đổi mật khẩu DB.
3. Dùng `AuditLog` và log để xác định phạm vi ảnh hưởng.
4. Thông báo cho chủ nhà và những người bị ảnh hưởng. Kiểm tra nghĩa vụ báo cáo theo quy định hiện hành.
5. Vá lỗi, thêm test để lỗi không tái diễn, rồi ghi lại bài học vào tài liệu này.
