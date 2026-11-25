# UI spec bàn giao — Chung Cư Mini

> Spec cho dev, dựng từ [design-system.md](design-system.md) (token, component) và [SPEC.md](SPEC.md) (nghiệp vụ).
> Khi tài liệu này mâu thuẫn với SPEC thì **SPEC thắng**. Khi mâu thuẫn với design-system thì design-system thắng và sửa lại tài liệu này.
> Ký hiệu: 🆕 = khác với giao diện hiện tại, cần làm mới · ♻️ = giữ như hiện tại, chỉ chỉnh token/trạng thái.

---

## 0. Cách đọc

### 0.1 Tên token dùng trong tài liệu

Tài liệu chỉ ghi **tên token**, không ghi giá trị. Giá trị nằm trong `frontend/src/theme.ts`.

| Viết trong spec | Trong TSX | Trong CSS |
|---|---|---|
| `c.primary`, `c.textSecondary`… | `token.colorPrimary`, `token.colorTextSecondary` hoặc `semantic[mode].x` | `var(--color-primary)`, `var(--color-text-secondary)` |
| `space.md` | `space.md` | `var(--space-md)` |
| `radius.lg` | `radius.lg` | `var(--radius-lg)` |
| `shadow.md` | `shadow[mode].md` | `var(--shadow-md)` |
| `t.pageTitle`, `t.body`, `t.caption`… | `typography.pageTitle` | — |
| `touch` | `touchTarget` (44) | `var(--touch-target)` |
| `bp.lg` | `breakpoints.lg` / `Grid.useBreakpoint().lg` | `@media (min-width: 992px)` |

Ba chế độ màn hình dùng xuyên suốt tài liệu:
- **Điện thoại**: < `bp.md` (768).
- **Tablet**: `bp.md`–`bp.lg`.
- **Máy tính**: ≥ `bp.lg` (992).

Mỗi màn được kiểm tra ở **375px** và **1280px** (theo CLAUDE.md).

### 0.2 Cấu trúc mỗi màn

**Mục đích** → **Bố cục** (máy tính / điện thoại) → **Component** → **Token riêng** (chỉ ghi khi khác mặc định) → **Trạng thái** → **Tương tác** → **Trường hợp biên** → **Tiếp cận** (a11y).

Những gì đã quy định ở mục 1–2 (khung, trạng thái chung) thì các màn không nhắc lại.

---

## 1. Khung ứng dụng (`AppLayout`)

### 1.1 Máy tính (≥ `bp.lg`)

```
┌──────────┬─────────────────────────────────────────────┐
│ Logo     │ [Tên tòa / Select tòa]        🔔  (Avatar ▾)│  Header 64, nền c.bgSurface, viền dưới c.border
│──────────│─────────────────────────────────────────────│
│ Menu     │  PageHeader                                  │
│ 248px    │  Nội dung (.page / .page--narrow)            │
│ sticky   │                                              │
└──────────┴─────────────────────────────────────────────┘
```

- **Sidebar:** rộng 248, nền `c.bgSurface`, viền phải `c.border`, dính (sticky) cao 100vh. Mỗi mục menu cao `touch`, bo góc 8. Mục đang chọn có nền `c.primarySoft` và chữ `c.primarySoftText`.
- **Nhãn menu không được cắt chữ.** 🆕 Đổi "Người thuê & hợp đồng" thành **"Người thuê"**.
- **Header:**
  - Bên trái: tên tòa (`t.body`, `c.textSecondary`). Nếu quản lý có nhiều tòa thì thay bằng Select tòa rộng 220.
  - Bên phải: chuông thông báo (`touch`×`touch`) và nút tài khoản (avatar 40 + tên `t.bodyStrong` + dòng phụ `t.caption`).
- **Menu tài khoản:** Hồ sơ · Đổi mật khẩu · Quyền riêng tư · 🆕 **Giao diện: Sáng / Tối / Theo máy** (Segmented 3 nút ngay trong menu) · ─ · Đăng xuất (màu `c.danger`).

### 1.2 Điện thoại và tablet (< `bp.lg`)

**Người thuê (đang ở)** 🆕

```
┌─────────────────────────────┐
│ Logo Chung Cư Mini   🔔 (Av)│  Header 56, không có nút ☰
├─────────────────────────────┤
│ Nội dung                    │  padding-bottom = 56 + safe-area + space.md
│                             │
├─────────────────────────────┤
│ 🏠    📄    🚗    💬    ⋯   │  BottomNav 56 + env(safe-area-inset-bottom)
│ Trang Hóa  Lấy  Tin  Thêm   │
│ chủ   đơn  xe   nhắn        │
└─────────────────────────────┘
```

- **`BottomNav`** gồm 5 mục: Trang chủ `/` · Hóa đơn `/invoices` · Lấy xe `/pickups` · Tin nhắn `/chat` · Thêm.
  - "Thêm" mở **bottom sheet** gồm: Phòng của tôi, Yêu cầu hỗ trợ, Thông báo tòa, Chợ chung cư, Hồ sơ, Giao diện, Đăng xuất.
  - Người thuê **không có xe đã duyệt** thì mục "Lấy xe" đổi thành "Chợ" (`/market`), theo SPEC mục 4: chức năng lấy xe ẩn với người chưa có xe.
- **Mỗi mục:** icon 22 + nhãn `t.micro`, vùng bấm ≥ `touch`.
  - Mục đang chọn: icon và chữ màu `c.primary`, icon chuyển sang kiểu Filled.
  - Mục không chọn: màu `c.textSecondary`.
  - Nền thanh `c.bgSurface`, viền trên `c.border`, không có bóng.
- **Badge chưa đọc:** mục Tin nhắn hiện `Badge count` (tối đa 99+) đặt trên icon.
- **Ẩn BottomNav** khi:
  - đang mở một cuộc chat (`/chat/:id`), vì ô soạn tin chiếm đáy màn hình;
  - bàn phím đang mở (`visualViewport.height` nhỏ hơn 75% `innerHeight`).

**Quản lý, admin, người đã chuyển đi**

- Header 56 gồm: nút ☰ (`touch`×`touch`) + logo + chuông + avatar.
- ☰ mở Drawer bên trái rộng 280 chứa menu y như sidebar.
- Lý do không dùng thanh dưới cho quản lý: họ có 11 mục menu, thanh dưới không chứa nổi.

### 1.3 Vùng nội dung

| Lớp | Bề rộng tối đa | Dùng cho |
|---|---|---|
| `.page` | 1120 | Danh sách, bảng, dashboard, chợ |
| `.page--narrow` 🆕 | 760 | Form, chi tiết, cài đặt, thông báo, lịch xe |

- Cả hai lớp dùng `margin: 0` (căn trái, **không căn giữa**) 🆕, nhờ vậy tiêu đề không nhảy vị trí khi đổi trang.
- Padding: `space.lg` `space.md` `space.xxl` trên máy tính; `space.md` `space.md` `space.xxl` trên điện thoại.
- Xóa mọi `style={{ maxWidth: … }}` đang đặt riêng trong từng trang.

### 1.4 `PageHeader` ♻️

- Gồm tiêu đề (`t.pageTitle`; trên điện thoại cỡ 22/30), mô tả (`t.body`, `c.textSecondary`, tối đa 2 dòng) và `extra`.
- Khoảng cách dưới: `space.lg`.
- **Trên điện thoại:**
  - Nút chính trong `extra` xuống dòng và rộng 100%.
  - Nếu trang có nút hành động chính cần dùng thường xuyên (Đăng bán, Gửi yêu cầu, Tạo hợp đồng) thì thay bằng **nút nổi** (FloatButton) 56×56, đặt cách đáy = BottomNav + `space.md` và cách phải `space.md`, có `aria-label`.
- 🆕 Thêm prop `back?: { to: string; label: string }` cho trang chi tiết. Prop này hiện link "‹ Quay lại …" phía trên tiêu đề (`t.caption`, `c.textSecondary`, vùng bấm `touch`).

---

## 2. Trạng thái dùng chung

Mọi màn phải xử lý đủ 6 trạng thái sau. Các màn ở mục 3–6 chỉ ghi phần **khác** quy định này.

| Trạng thái | Hiển thị | Ghi chú |
|---|---|---|
| **Đang tải lần đầu** | `Skeleton` mô phỏng đúng hình nội dung (xem từng màn), chỉ hiện sau 300ms | Không dùng Spin toàn trang |
| **Đang tải lại** (đổi bộ lọc, refetch) | Giữ nội dung cũ, thêm `Spin size="small"` cạnh tiêu đề bảng | 🆕 Không làm mờ cả bảng. Hiện tại bảng mờ đi khoảng 1–2 giây |
| **Trống** | `EmptyState` (icon 64–96 + tiêu đề `t.sectionTitle` + 1 câu `c.textSecondary` + nút nếu có việc làm được) | Câu chữ cho từng màn ghi trong mục đó |
| **Trống do lọc** | "Không có kết quả cho bộ lọc này" + nút "Xóa bộ lọc" | Khác với trống thật |
| **Lỗi tải** | `Result status="warning"` + tiêu đề "Không tải được …" + nút "Thử lại" (refetch) | Lỗi 403 → "Bạn không có quyền xem trang này". Lỗi 404 → "Không tìm thấy …" + nút quay lại |
| **Mất mạng** | `OfflineBar`: thanh dính trên cùng (dưới header), nền `c.warningSoft`, chữ `c.warningSoftText`: "Mất kết nối. Đang thử lại…" | Theo `navigator.onLine` và lỗi mạng của axios |
| **Chỉ xem** (`readOnly`, người đã chuyển đi) | `Alert type="info"` đầu trang: "Bạn đã chuyển đi ngày DD/MM/YYYY. Bạn xem được hóa đơn cũ và quyết toán cọc đến DD/MM/YYYY." | Ẩn mọi nút ghi, không chỉ làm mờ |

**Gửi form / thao tác:**
- Nút gửi chuyển sang `loading`, các ô trong form bị khóa.
- Thành công: `message.success` ngắn (động từ quá khứ, ví dụ "Đã lưu chỉ số") rồi điều hướng hoặc đóng modal.
- Lỗi từ API: `Alert type="error"` ở đầu form, lấy nội dung từ `errorMessage(err)`. Lỗi của từng ô (400 có `details: [{ path, message }]`) hiện ngay dưới ô đó.
- Lỗi 409 (xung đột, ví dụ hóa đơn vừa đổi) → `Alert type="warning"` + nút "Tải lại".

**Hộp xác nhận thao tác nguy hiểm** (xóa, gỡ, hủy, kết thúc, khóa):
- Máy tính dùng `Modal.confirm`, điện thoại dùng bottom sheet.
- Tiêu đề là câu hỏi nêu đúng việc sẽ làm. Mô tả nêu hậu quả. Nút xác nhận là động từ cụ thể, `danger`.

---

## 3. Xác thực và bắt đầu

### 3.1 Đăng nhập `/login` ♻️

- **Mục đích:** vào app bằng số điện thoại và mật khẩu.
- **Bố cục:** nền `.auth-screen` (gradient từ `c.primarySoft` sang `c.bgPage`), khối giữa rộng tối đa 400. Thứ tự từ trên xuống:
  - Logo 56 (nền `c.brand`, icon `c.onPrimary`) → tên app `t.pageTitle` → mô tả `t.body` `c.textSecondary`;
  - Card (padding `space.lg`) chứa: `Alert` lỗi (nếu có) → ô Số điện thoại → ô Mật khẩu → nút "Đăng nhập" (`primary`, `block`, `size="large"`);
  - Dưới card: link "Quên mật khẩu?" và dòng `t.caption` "Chưa có tài khoản? Liên hệ quản lý tòa nhà."
- **Component:** `Input` có `inputMode="tel"` và `autoComplete="username"`; `Input.Password` có `autoComplete="current-password"`.
- **Trạng thái:**
  - Sai thông tin: "Số điện thoại hoặc mật khẩu không đúng".
  - Sai nhiều lần: hiện đúng thông báo từ API ("Đăng nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút."). Tài khoản bị quản lý khóa: "Tài khoản đã bị khóa. Vui lòng liên hệ quản lý."
  - Mất mạng: "Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại."
- **Tương tác:**
  - Enter để gửi.
  - Tự focus ô số điện thoại khi vào trang.
  - Sau khi đăng nhập thì chuyển về trang định vào trước đó (nếu có), không thì về `/`.
- **Trường hợp biên:** số điện thoại có khoảng trắng hoặc dấu chấm thì bỏ đi trước khi gửi.

### 3.2 Quên mật khẩu `/forgot-password` · Đặt lại mật khẩu `/reset-password` ♻️

- **Bố cục:** giống trang đăng nhập.
- **Quên mật khẩu:** gồm 1 ô Email → nút "Gửi link đặt lại".
  - Sau khi gửi luôn hiện `Result` "Đã gửi yêu cầu", **dù email có tồn tại hay không** (chống dò tài khoản), kèm dòng: "Không có email? Nhờ quản lý tòa đặt lại mật khẩu cho bạn."
- **Đặt lại mật khẩu:** gồm Mật khẩu mới và Nhập lại, kèm gợi ý độ mạnh dạng chữ: "Ít nhất 8 ký tự, có chữ và số".
  - Link hết hạn hoặc đã dùng → `Result status="warning"` "Link đã hết hạn" + nút "Gửi link mới".

### 3.3 Quyền riêng tư (lần đầu) `/privacy` · Đổi mật khẩu bắt buộc `/change-password` ♻️

- **Thứ tự bắt buộc ở lần đăng nhập đầu:** Quyền riêng tư → Đổi mật khẩu → Trang chủ. Thêm `Steps` nhỏ "Bước 1/2", "Bước 2/2" ở đầu trang. 🆕
- **Trang Quyền riêng tư:** dùng `.page--narrow`, gồm 6 mục (Chúng tôi lưu những gì, Dùng để làm gì, Ai được xem, Lưu trong bao lâu, Bảo vệ dữ liệu, Quyền của bạn), mỗi mục là tiêu đề `t.sectionTitle` + danh sách `t.body`.
  - Trên điện thoại: nút "Tôi đã đọc và đồng ý" dính đáy màn hình (nền `c.bgSurface`, viền trên `c.border`).
  - Khi mở lại từ menu tài khoản thì không hiện nút đồng ý.
- **Trang Đổi mật khẩu:** 3 ô (hiện tại, mới, nhập lại). Nếu là lần đầu thì ẩn ô "hiện tại" vì đã có mật khẩu tạm từ phiên đăng nhập; giữ đúng như backend đang yêu cầu.

---

## 4. Người thuê

### 4.1 Trang chủ `/` 🆕 (làm lại)

- **Mục đích:** trả lời ngay hai câu "tháng này mình cần làm gì, nợ bao nhiêu" thay cho danh sách đường dẫn như hiện tại.
- **Bố cục:** điện thoại 1 cột; máy tính 2 cột (8/4 trên lưới 12), khoảng cách `space.md`.

```
Chào buổi sáng, Hà                    ← t.pageTitle
Phòng P301 · Người đại diện           ← t.caption c.textSecondary (thay hàng 5 tag)

┌ Hóa đơn tháng 11/2026   [Chưa thanh toán] ┐  ← InvoiceSummaryCard
│ 4.501.000đ                                │  ← t.display
│ Hạn 15/12/2026 · còn 3 ngày               │  ← c.warning nếu ≤ 3 ngày
│ [ Thanh toán ]  (primary, block)          │
└───────────────────────────────────────────┘
┌ Lấy xe sáng mai 26/11 ────────────────────┐  ← chỉ hiện nếu có xe đã duyệt
│ 29B1-123.45  ·  06:30           [Đổi giờ] │
│ Sửa được đến 21:30 hôm nay                │
└───────────────────────────────────────────┘
┌ Đang chờ ─────────────────────────────────┐  ← chỉ hiện khi có mục
│ ▸ Yêu cầu "Vòi nước rỉ" · Đang xử lý      │
│ ▸ Đặt giữ "Bàn học gỗ" · Chờ xác nhận     │
└───────────────────────────────────────────┘
┌ Thông báo tòa ────────────── Xem tất cả › ┐
│ 📌 Cắt điện bảo trì 25/11 · 2 ngày trước  │  ← 2 bài mới nhất, bài ghim trước
└───────────────────────────────────────────┘
```

- **Component:** `InvoiceSummaryCard` (mục 7), `Card` cho lịch xe, `List` cho "Đang chờ" và "Thông báo tòa", `StatusBadge`.
- **Dữ liệu:** cần một endpoint tổng hợp `GET /api/home` 🆕 trả về hóa đơn chưa trả gần nhất, lịch xe ngày mai, phiếu đang mở, đặt giữ, 2 thông báo. Mục đích là chỉ gọi 1 request, tránh 5 request riêng.
- **Thẻ hóa đơn có 4 dạng:**
  - Chưa có hóa đơn: "Chưa có hóa đơn tháng này".
  - Đã trả hết: badge "Đã thanh toán", số tiền ở cỡ `t.sectionTitle`, nút đổi thành "Xem hóa đơn".
  - Nhiều hóa đơn còn nợ: hiện **tổng còn nợ** và dòng "2 hóa đơn chưa trả".
  - Quá hạn: badge Quá hạn (đỏ đặc) và dòng hạn màu `c.danger` "Quá hạn 4 ngày".
- **Trạng thái:** Skeleton gồm 1 thẻ cao 180 và 2 thẻ cao 96.
- **Trường hợp biên:**
  - Tên dài: câu chào chỉ dùng **tên gọi** (từ cuối cùng của họ tên).
  - Người không phải đại diện: vẫn xem được hóa đơn, nút "Thanh toán" vẫn hiện (SPEC 3.2 cho thành viên xem; ai trong phòng cũng chuyển khoản được).
- **Tiếp cận:** mỗi thẻ có `aria-labelledby` trỏ tới tiêu đề thẻ. Số tiền đọc thành "4 triệu 501 nghìn đồng" nhờ `aria-label`.

### 4.2 Phòng của tôi `/my-room` ♻️

- **Bố cục:** `.page--narrow`, gồm các thẻ xếp dọc:
  1. Thông tin thuê
  2. Người ở cùng phòng
  3. Xe của tôi (`MyVehiclesCard`)
  4. Tiền cọc
- **Thẻ Thông tin thuê:** `Descriptions column={1}` trên điện thoại, `column={2}` trên máy tính. Nhãn màu `c.textSecondary`, giá trị màu `c.text`.
  - 🆕 Bỏ dòng địa chỉ giả lấy từ seed. Nếu tòa chưa có địa chỉ thì không hiện gì.
  - Nút "Báo chuyển đi" (`default`) đặt cuối thẻ.
- **Báo chuyển đi:** mở bottom sheet / Modal với `DatePicker` (không cho chọn ngày trong quá khứ).
  - Nếu ngày chọn sớm hơn mức `noticeDays` của hợp đồng: hiện `Alert type="warning"` "Bạn đang báo trước 12 ngày, hợp đồng yêu cầu 30 ngày. Có thể bị trừ cọc." Vẫn cho gửi.
  - Nút gửi: "Gửi báo chuyển đi".
- **Sau khi đã báo:** đầu thẻ có badge vàng "Sắp chuyển đi · DD/MM/YYYY" và nút "Hủy báo chuyển đi".
- **Người ở cùng:** `List`, mỗi dòng gồm avatar 32 (chữ cái đầu) + tên + badge "Đại diện" (`primary` soft). Người đang xem ghi thêm "(bạn)".
- **Xe của tôi:**
  - Mỗi xe một dòng: biển số `t.bodyStrong` (`tabular-nums`) + mô tả `t.caption` + badge trạng thái (Chờ duyệt: vàng soft · Đã duyệt: xanh lá soft · Bị từ chối: neutral outline kèm lý do).
  - Nút "Khai xe" mở form gồm Biển số (tự viết hoa, mẫu `29B1-123.45`) và Mô tả.
- **Tiền cọc:** số tiền, ngày nộp, trạng thái. Nếu đã quyết toán: danh sách khấu trừ (lý do + số tiền âm `c.danger`) và dòng "Được hoàn lại" in đậm.
- **Trống:** chưa có hợp đồng → EmptyState "Bạn chưa được gắn vào phòng nào" · "Liên hệ quản lý tòa để được thêm vào hợp đồng."

### 4.3 Hóa đơn `/invoices` ♻️

- **Bố cục:** `.page--narrow`. Phần đầu trang có 🆕 **dải tóm tắt**: "Còn nợ **4.501.000đ**" (`t.sectionTitle`) hoặc "Bạn đã trả hết" (`c.success`). Dưới đó là danh sách hóa đơn mới nhất trước.
- **Mỗi dòng** (Card bấm được, cao ≥ 72):
  - Hàng 1: "Tháng 11/2026" `t.bodyStrong` + `StatusBadge` bên phải.
  - Hàng 2: số tiền còn lại `t.bodyStrong` `tabular-nums` + "Hạn 15/12" `t.caption`.
  - Khi có thanh toán đang chờ quản lý xác nhận: thêm badge `primary` outline "Đang chờ xác nhận".
- **Trạng thái:** Skeleton 4 dòng. Trống: "Chưa có hóa đơn nào" · "Hóa đơn tháng sẽ hiện ở đây sau khi quản lý chốt số và phát hành."
- **Tương tác:** bấm cả thẻ để mở `/invoices/:id`. Trên máy tính, hover hiện `shadow.sm`.

### 4.4 Chi tiết hóa đơn `/invoices/:id` (người thuê) 🆕 (sắp xếp lại)

- **Bố cục:** `.page--narrow`, có `back` "‹ Hóa đơn". Thứ tự từ trên xuống:
  1. **Thẻ đầu:** "Hóa đơn tháng 11/2026" + `StatusBadge` + mã `HD2611P301` (`t.caption`, có nút sao chép) → **Còn phải trả** (`t.display`) → thanh tiến độ khi trả một phần ("Đã trả 2.000.000đ / 4.501.000đ") → hạn (đổi màu theo mục 4.1) → nút **"Thanh toán"** (`primary`, `size="large"`, block trên điện thoại).
  2. **Chi tiết** (`Collapse`; mở sẵn trên máy tính, đóng sẵn trên điện thoại): mỗi khoản một dòng gồm tên + cách tính `t.caption` ("135 số × 3.800đ") + số tiền căn phải `tabular-nums`. Dòng tổng in đậm, có đường kẻ trên `c.border`.
  3. **Lịch sử thanh toán:** `Timeline` gồm ngày giờ, số tiền, hình thức, trạng thái (Chờ xác nhận / Đã xác nhận / Bị từ chối kèm lý do). Trống: "Chưa có thanh toán nào."
- **Bottom sheet "Thanh toán"** (`PaymentSheet`, mục 7):
  - QR VietQR 240×240 trên nền **trắng cố định** (kể cả ở chế độ tối), lề trắng `space.md`.
  - Bên dưới: Ngân hàng · Số tài khoản [Sao chép] · Chủ tài khoản · Số tiền [Sao chép] · **Nội dung `HD2611P301` [Sao chép]**, kèm dòng `c.warningSoftText` "Giữ nguyên nội dung để được xác nhận tự động."
  - Nút "Lưu ảnh QR" (`default`) và nút "Tôi đã chuyển khoản" (`primary`) → form Số tiền đã chuyển (`MoneyInput`, mặc định = số còn nợ) + Ghi chú.
  - Tòa chưa khai tài khoản ngân hàng: ẩn QR, hiện `Alert info` "Tòa chưa cài tài khoản nhận tiền. Bạn thanh toán trực tiếp với quản lý."
- **Trạng thái:**
  - Hóa đơn đã trả: ẩn nút Thanh toán, hiện dòng ✓ "Đã thanh toán đủ ngày DD/MM/YYYY".
  - Hóa đơn đã hủy: hiện lý do hủy trong `Alert`, số tiền gạch ngang.
  - Lỗi 404: "Không mở được hóa đơn".
- **Tiếp cận:**
  - Nút sao chép có `aria-label="Sao chép số tài khoản"`. Sau khi bấm thì đổi icon thành ✓ trong 2 giây và báo bằng `aria-live="polite"` "Đã sao chép".
  - QR có `alt` "Mã QR chuyển khoản 4.501.000đ cho hóa đơn HD2611P301".

### 4.5 Lịch lấy xe `/pickups` (người thuê) 🆕

- **Bố cục:** `.page--narrow`.
  - **Thẻ thông tin** (nền `c.primarySoft`): "Đăng ký cho ngày mai DD/MM/YYYY" · "Sửa hoặc hủy được đến 21:30 hôm nay. Giờ lấy xe từ 04:00 đến 09:00." ♻️
  - **Mỗi xe một thẻ:** biển số `t.bodyStrong` + loại xe `t.caption` → trạng thái ("Chưa chọn giờ" màu `c.textSecondary` / "Đã lưu **06:30**" màu `c.success` / "Đang chọn **07:00** · chưa lưu" màu `c.warning`) → **lưới giờ `TimeSlotGrid`** 🆕 (thay Select đang bị cắt chữ "Chọn …").
- **`TimeSlotGrid`:**
  - Nút giờ mỗi 15 phút trong khung của tòa, 4 cột, mỗi nút cao `touch`, khoảng cách `space.xs`.
  - Giờ đã lưu: nền `c.primary`, chữ `c.onPrimary`.
  - **Chọn rồi xác nhận** ♻️ (thay cho "bấm là lưu ngay", để chạm nhầm không đổi lịch):
    - Bấm một giờ chỉ **chọn**: nút đó nền `c.primarySoft` viền `c.primary`; giờ đã lưu trước đó (nếu có) chuyển sang viền nét đứt.
    - Ngay dưới lưới hiện thanh xác nhận: nút chính **"Xác nhận giờ 07:00"** (`primary`, `large`) + nút phụ **"Giữ giờ cũ 06:30"** (hoặc "Bỏ chọn" khi chưa có giờ). Trên điện thoại hai nút xếp dọc, rộng hết thẻ.
    - Xác nhận xong: `message.success` "Đã lưu giờ lấy xe 07:00", trạng thái về "Đã lưu". Lỗi (vd quá 21:30): `message.error`, giữ nguyên lựa chọn để thử lại.
    - Bấm lại đúng giờ đã lưu thì bỏ lựa chọn. Còn giờ chưa xác nhận mà đóng tab / tải lại trang thì trình duyệt hỏi lại.
  - Nút "Hủy đăng ký giờ" (`text`, `danger`) chỉ hiện khi xe đã có giờ và không có lựa chọn chờ xác nhận.
- **Sau 21:30 (đã khóa):** lưới chuyển sang chế độ chỉ đọc (giờ đã chọn vẫn tô màu, các giờ khác ẩn đi) + `Alert` "Đã qua 21:30, lịch ngày mai đã chốt. Cần đổi giờ, bạn nhắn quản lý nhé."
- **Trống:**
  - Chưa có xe đã duyệt: EmptyState "Bạn chưa có xe được duyệt" · "Khai xe trong Phòng của tôi, quản lý duyệt xong là đăng ký giờ được." · nút "Khai xe".
- **Trường hợp biên:**
  - Nhiều xe (tối đa khoảng 3): mỗi xe một thẻ. Nếu có ≥ 2 xe thì thu gọn lưới của các xe đã chọn giờ.
  - Đổi ngày lúc 00:00: refetch khi tab được focus lại.
- **Tiếp cận:** lưới giờ là `role="radiogroup"` với `aria-label="Giờ lấy xe 29B1-123.45"`, mỗi nút là `role="radio"`. Phím mũi tên di chuyển giữa các giờ.

### 4.6 Yêu cầu hỗ trợ `/tickets`, `/tickets/new`, `/tickets/:id`

Các màn dùng chung cho cả quản lý. Phần riêng của quản lý ghi ở 5.8.

- **Danh sách ♻️:** dùng `.page` (🆕 bỏ `maxWidth` riêng).
  - Lọc: `Segmented` (Tất cả / Mới / Đang xử lý / Hoàn thành / Từ chối, kèm số đếm) + Select loại + ô tìm kiếm. Trên điện thoại, Segmented cuộn ngang và Select + ô tìm kiếm nằm 2 hàng.
  - Mỗi phiếu: tiêu đề `t.bodyStrong` (tối đa 2 dòng) + badge Gấp (đỏ soft, `ThunderboltOutlined`) đặt trước `StatusBadge` + dòng `t.caption` "Điện · P301 · 2 giờ trước".
  - Phiếu gấp và mới được xếp lên đầu.
  - Người thuê có nút "Gửi yêu cầu" (FloatButton trên điện thoại).
  - Trống, người thuê: "Bạn chưa gửi yêu cầu nào" · "Hỏng điện, nước, thiết bị trong phòng? Gửi yêu cầu kèm ảnh để quản lý xử lý." · nút "Gửi yêu cầu".
- **Tạo phiếu ♻️:** dùng `.page--narrow`, gồm các ô:
  - Tiêu đề (tối đa 120, `showCount`)
  - Loại (`Segmented` 5 lựa chọn trên máy tính, `Select` trên điện thoại)
  - Mức độ (`Radio.Group` Thường / Gấp, mỗi lựa chọn có mô tả `t.caption`)
  - Mô tả (tối đa 4000)
  - `MediaUploader` (tối đa 5 tệp, video ≤ 50MB). Mỗi tệp hiện thumbnail 80×80 + nút xóa + thanh tiến độ upload. Lỗi kích thước báo ngay trên tệp đó.
  - Nút gửi dính đáy trên điện thoại.
- **Chi tiết:** dùng `.page--narrow`, có `back`.
  - Thẻ đầu: tiêu đề + badge + `Descriptions` (Phòng, Người gửi, Gửi lúc, Hẹn vào phòng, Người xử lý) + `MediaGallery` (lưới 3 cột, bấm để xem toàn màn hình).
  - Thẻ "Trao đổi (n)": bình luận dạng bong bóng chat (mục 7). Ô soạn bình luận ở cuối.
  - Khi phiếu Hoàn thành và người thuê chưa đánh giá: thẻ "Bạn thấy việc xử lý lần này thế nào?" gồm `Rate` 5 sao (mỗi sao ≥ 36px) + ô nhận xét.
  - Khi Từ chối: `Alert` hiện lý do.

### 4.7 Thông báo tòa `/announcements` ♻️

- **Bố cục:** `.page--narrow`. Bài ghim đứng đầu, có icon 📌 (`PushpinOutlined`, màu `c.accent`) và viền trái 3px `c.accent` (bo góc 0 ở cạnh đó).
- **Mỗi bài:** tiêu đề `t.sectionTitle`, thời gian `t.caption`, nội dung `t.body` (giữ nguyên xuống dòng, link tự nhận dạng), ảnh 16:9 bo góc `radius.md`.
  - Nội dung dài hơn 6 dòng thì thu gọn, có nút "Xem thêm".
- **Trống:** "Chưa có thông báo nào" · "Thông báo của quản lý tòa (cắt điện, bảo trì, nhắc phí…) sẽ hiện ở đây."

### 4.8 Chợ chung cư `/market`, `/market/:id`, `/market/new`

- **Danh sách ♻️:** dùng `.page`.
  - Tab: Tất cả / Pass đồ / Của tôi.
  - Thanh lọc: ô tìm kiếm (rộng hết dòng trên điện thoại) → Select danh mục + checkbox "Miễn phí".
  - Lưới `ListingCard`: 2 cột trên điện thoại (khoảng cách `space.sm`), 3 cột ở `bp.md`, 4 cột ở `bp.xl`.
  - Nút "Đăng bán": `primary` màu `c.accent` (ngoại lệ duy nhất dùng accent cho nút); FloatButton trên điện thoại.
  - Trống: "Chợ đang trống" · "Đồ không dùng nữa? Đăng bán hoặc pass lại cho hàng xóm." · nút "Đăng bán".
  - Trống ở tab Pass đồ: "Chưa có ai pass đồ" (không có nút).
- **`ListingCard` 🆕:**
  - Ảnh 1:1, thiếu ảnh thì hiện nền `c.bgSubtle` với icon `PictureOutlined` màu `c.textCaption` (không dùng nền xanh như hiện tại).
  - Badge đặt góc trên trái ảnh.
  - Giá `t.bodyStrong`; nếu 0đ thì ghi "Miễn phí" màu `c.accent`.
  - Tiêu đề tối đa 2 dòng (`ellipsis`), metadata `t.caption` tối đa 2 dòng.
  - Bài hết hàng / hết hạn: ảnh chuyển xám (`filter: grayscale(1)`), chữ giữ nguyên màu.
- **Chi tiết:** máy tính chia 2 cột (ảnh 7/12, thông tin 5/12); điện thoại 1 cột với ảnh dạng `Carousel` có chấm chỉ vị trí và vuốt ngang được.
  - Thông tin: giá `t.display`, tiêu đề, badge, `Descriptions` (Danh mục, Tình trạng, Còn lại, Hạn, Người bán · phòng).
  - **Nút theo vai trò:**
    - Người mua: "Nhắn người bán" (`default`) + "Đặt giữ" (`primary`).
    - Người bán: "Sửa" · "Gia hạn" · "Gỡ bài" (danger).
    - Quản lý / admin: "Gỡ bài vi phạm" (danger, bắt buộc nhập lý do).
    - Mọi người (trừ người bán): "Báo cáo" (`text`, đặt trong menu ⋮).
  - Trên điện thoại, cặp nút của người mua dính đáy màn hình.
  - **Đặt giữ:** sheet gồm `InputNumber` số lượng (1 đến số còn lại) + dòng giải thích "Người bán xác nhận trong 48 giờ, quá hạn tự hủy."
  - **Lượt đặt giữ** (người bán xem): `List`, mỗi lượt gồm tên · số lượng · thời gian + nút Xác nhận / Từ chối hoặc Đã giao / Hủy tùy trạng thái.
  - Số lượng đã được giữ hết thì nút Đặt giữ bị khóa, có dòng giải thích "Đang được giữ hết".
- **Đăng bán:** dùng `.page--narrow`, gồm các ô:
  - Ảnh (tối đa 6, kéo để sắp thứ tự, ảnh đầu tiên làm ảnh bìa)
  - Tiêu đề (tối đa 120)
  - Danh mục
  - Tình trạng (`Segmented` Mới / Đã dùng)
  - Giá (`MoneyInput`, có công tắc "Cho miễn phí" để đặt giá về 0)
  - Số lượng
  - Bán trong (`Segmented` 3/7/14/30 ngày). Người sắp chuyển đi chỉ thấy 7/14 kèm dòng "Hạn không quá ngày chuyển đi DD/MM".
  - Mô tả (tối đa 2000)
- **Trường hợp biên:** đã có 20 bài đang bán → nút Đăng bán bị khóa, có tooltip "Bạn đã có 20 bài đang bán. Gỡ bớt để đăng thêm."

### 4.9 Tin nhắn `/chat`, `/chat/:id` ♻️

- **Máy tính:** chia 2 cột trong `.page` — danh sách 320 bên trái, nội dung chat bên phải. Khi chưa chọn cuộc nào: "Chọn một cuộc trò chuyện".
- **Điện thoại:** danh sách và cuộc chat là 2 màn riêng. Cuộc chat có header riêng gồm ‹ + tên + menu ⋮, và ẩn BottomNav.
- **Danh sách:**
  - Mỗi dòng cao ≥ 64: avatar 40 (nhóm: `TeamOutlined` nền `c.accentSoft`) + tên `t.bodyStrong` (1 dòng, `ellipsis`) + tin cuối `t.caption` (1 dòng) + thời gian `t.caption` + Badge số tin chưa đọc.
  - Dòng chưa đọc: tên và tin cuối in đậm.
  - Nút "Nhắn riêng" mở `NewChatModal` (tìm theo tên / mã phòng, không hiện số điện thoại).
- **Khung chat:** dùng `ChatBubble` (mục 7).
  - Tin mới nhất ở dưới cùng. Cuộn lên đầu thì tải thêm tin cũ (hiện Spin nhỏ ở đầu danh sách).
  - Có vạch ngày "Hôm nay", "Hôm qua", "DD/MM/YYYY".
  - Tin có kèm bài chợ: hiện thẻ bài thu nhỏ (ảnh 48 + tiêu đề + giá), bấm để mở bài.
  - Đang không ở cuối mà có tin mới: hiện nút "↓ Tin mới" nổi.
- **Ô soạn tin:**
  - `TextArea autoSize` 1–5 dòng, tối đa 2000 ký tự. Chỉ hiện bộ đếm khi đã gõ quá 1800 ký tự.
  - Enter để gửi trên máy tính; trên điện thoại Enter xuống dòng và phải bấm nút gửi.
  - Nút gửi 44×44, có `aria-label="Gửi"`.
- **Trạng thái:**
  - Đã chặn người kia: thay ô soạn bằng `Alert` "Bạn đã chặn người này. Bỏ chặn để nhắn tin lại."
  - Vượt giới hạn 20 tin/phút: "Bạn gửi hơi nhanh, thử lại sau ít giây."
  - Tin bị quản lý ẩn: bong bóng chuyển nét đứt, chữ `c.textCaption` "Tin nhắn đã bị ẩn".
- **Chân trang danh sách:** dòng `t.caption` "Tin nhắn không thay thế thông báo chính thức của quản lý." ♻️

### 4.10 Thông báo cá nhân `/notifications` · Hồ sơ `/profile` ♻️

- **Thông báo:** dùng `.page--narrow`.
  - `List`, mỗi dòng gồm icon theo loại (hóa đơn, thanh toán, phiếu, chợ, thông báo tòa — lấy theo bảng icon trong design-system) trong ô 40 nền `c.bgSubtle` + nội dung `t.body` + thời gian tương đối `t.caption`.
  - Dòng chưa đọc có chấm `c.primary` 8px bên trái, nền `c.primarySoft` ở độ mờ 40% (dùng `color-mix`).
  - Có nút "Đánh dấu đã đọc hết". `PushCard` (bật thông báo đẩy) đặt ở đầu trang nếu người dùng chưa bật.
  - Trống: "Chưa có thông báo nào" · "Hóa đơn, thanh toán và thông báo chung của tòa sẽ hiện ở đây."
- **Chuông trên header:** popover rộng 360 (máy tính) hiện 5 thông báo mới nhất + link "Xem tất cả". Trên điện thoại bấm chuông thì đi thẳng tới `/notifications`.
- **Hồ sơ:** dùng `.page--narrow`.
  - Avatar 64 + nút đổi ảnh.
  - Form gồm Họ tên, Email (đổi email phải nhập mật khẩu hiện tại), Số điện thoại đăng nhập (chỉ đọc, ghi chú "Liên hệ quản lý để đổi"), Vai trò (chỉ đọc).

---

## 5. Quản lý

### 5.1 Tổng quan `/` ♻️ + 🆕

- **Bố cục:** dùng `.page`.
  - Hàng 1: 4 thẻ thống kê (Phát hành tháng · Đã thu · Còn phải thu · Nợ quá hạn). Máy tính 4 cột, điện thoại 2×2. **Cùng chiều cao**: nhãn tối đa 1 dòng, rút gọn chữ khi cần (🆕 "Nợ quá hạn (mọi tháng)" đổi thành "Nợ quá hạn" + tooltip giải thích).
  - Hàng 2: Doanh thu 6 tháng (8/12) · Việc cần xử lý (4/12).
  - Hàng 3: Hóa đơn tháng này (tiến độ thu) · Phòng nợ nhiều nhất.
- **Token:**
  - Số "Đã thu" dùng `c.success` (🆕 thay màu xanh lá hiện tại vì chỉ đạt 2,4:1). Số "Nợ quá hạn" khi lớn hơn 0 dùng `c.danger`; các số khác dùng `c.text`.
  - Biểu đồ: cột "Đã thu" màu `c.primary`, cột "Phát hành" màu `c.brand` ở độ mờ 40%. Trục chữ `t.caption`, rút gọn số tiền dạng `4,5tr`.
- **Việc cần xử lý:** `List`, mỗi việc gồm số đếm (Badge) + nhãn + mũi tên ›, bấm để đi tới trang liên quan. Bỏ qua các việc có số 0. Trống: "Không có việc tồn đọng" kèm icon ✓ màu `c.success`.
- **Trạng thái:** tòa mới chưa có dữ liệu → khu biểu đồ hiện EmptyState nhỏ "Chưa có doanh thu. Số liệu xuất hiện sau khi phát hành hóa đơn đầu tiên." 🆕 (thay cho biểu đồ trục trống như hiện tại).

### 5.2 Phòng `/rooms` ♻️

- **Bố cục:** dùng `.page`. Gồm PageHeader (nút "Thêm phòng") → 4 thẻ đếm (Tổng · Đang thuê · Trống · Sửa chữa) → `Segmented` lọc + ô tìm kiếm → `ResponsiveTable`.
  - 🆕 Trên điện thoại, 4 thẻ đếm gộp thành 1 dòng: "6 phòng · 1 đang thuê · 5 trống" và **bấm được để lọc**.
- **Bảng (máy tính):** Phòng (fixed left, sắp xếp được) · Tầng · Trạng thái (`StatusBadge`) · Người đại diện + số người · Giá phòng (căn phải) · ⋮ (fixed right).
- **Thẻ (điện thoại):**
  - Hàng 1: "P101 · Tầng 1" + badge.
  - Hàng 2: người đại diện, hoặc "Chưa có người thuê" (`c.textCaption`).
  - Hàng 3: giá `/tháng` + nút "⋮".
- **Menu ⋮:** Sửa · Đặt đang sửa chữa / Hết sửa chữa · Tạo hợp đồng (chỉ khi phòng trống) · Xóa (chỉ khi phòng chưa từng có hợp đồng).
- **Form phòng** (Modal / sheet): Mã phòng (tự viết hoa, duy nhất trong tòa) · Tầng · Giá niêm yết (`MoneyInput`) · Ghi chú.
- **Trống:** "Chưa có phòng nào" · "Thêm phòng để bắt đầu tạo hợp đồng và hóa đơn." · nút "Thêm phòng".

### 5.3 Người thuê `/tenants` ♻️

- **Danh sách:** gồm PageHeader (các nút "Nhập từ Excel" `default` + "Tạo hợp đồng" `primary`) → `Segmented` Đang thuê / Đã kết thúc + ô tìm kiếm (phòng, tên, số điện thoại) → bảng.
  - Cột: Phòng · Người đại diện · Số người · Giá phòng · Bắt đầu · Tiền cọc (`StatusBadge` + số tiền) · "Chi tiết".
  - Người sắp chuyển đi có badge vàng cạnh tên.
- **Tạo hợp đồng `/tenants/new`:** dùng `.page--narrow`, chia 3 thẻ theo thứ tự nhập:
  1. **Phòng và điều khoản:** Phòng trống (Select có tìm kiếm), Giá phòng (tự điền theo giá niêm yết), Ngày bắt đầu, Kết thúc dự kiến (tùy chọn), Báo trước (mặc định 30 ngày).
  2. **Người ở:** danh sách người có thể thêm. Mỗi người gồm Họ tên, Số điện thoại, Email (tùy chọn) và radio "Người đại diện". Có nút "+ Thêm người" và nút xóa người.
  3. **Tiền cọc:** công tắc "Có tiền cọc" → Số tiền, Ngày nhận.
  - Nút "Tạo hợp đồng" dính đáy. Thành công thì mở `TempPasswordModal`.
- **`TempPasswordModal` ♻️:**
  - Liệt kê mật khẩu tạm của từng người, có nút "Sao chép tất cả" (định dạng "Tên – SĐT – mật khẩu") và cảnh báo "Mật khẩu chỉ hiện một lần".
  - Modal **không đóng khi bấm ra ngoài**; chỉ đóng bằng nút "Tôi đã lưu".
  - Số điện thoại hiển thị đầy đủ ở đây vì quản lý cần gửi cho người thuê.
- **Chi tiết hợp đồng `/tenants/:id`:** dùng `.page--narrow`, có `back`. Gồm các thẻ:
  - **Hợp đồng** (Descriptions + nút Sửa).
  - **Người ở:** mỗi người một dòng gồm avatar + tên + badge (Đại diện / Sắp chuyển đi) + `t.caption` (số điện thoại che bớt, ngày vào ở) + menu ⋮ (Đặt làm người đại diện · Báo chuyển đi / Hủy · Bàn giao · Thêm xe · Đặt lại mật khẩu).
  - **Tiền cọc.**
  - **Hóa đơn gần đây** (5 hóa đơn, link "Xem tất cả").
- **Bàn giao** (Modal rộng 720 / màn toàn trang trên điện thoại) 🆕 dạng `Steps` 3 bước:
  1. **Chỉ số cuối:** `MeterInput` điện + nước. Số cũ tự điền.
  2. **Hóa đơn cuối:** xem trước các khoản, sửa được.
  3. **Quyết toán cọc:** danh sách khấu trừ (lý do + số tiền, có nút thêm/xóa dòng) → dòng "Hoàn lại" tự tính `t.sectionTitle`.
  - Nếu người rời đi là người đại diện và phòng còn người: **chặn ở bước 1**, bắt chọn người đại diện mới (SPEC 2.6.4).
  - Bước cuối có nút "Hoàn tất bàn giao" (`primary`). Hộp xác nhận liệt kê những gì sẽ xảy ra: kết thúc lượt ở, khóa xe, hạ bài chợ, rút khỏi nhóm chat.
- **Nhập Excel `/tenants/import` ♻️:** 3 thẻ đánh số.
  1. **Tải file mẫu.**
  2. **Tải file lên:** `Upload.Dragger`, chỉ nhận `.xlsx`, tối đa 2MB.
  3. **Kết quả kiểm tra:** bảng các dòng lỗi, cột Lỗi màu `c.danger`, mỗi lỗi ghi rõ ô nào (ví dụ "Dòng 5, cột SĐT: thiếu số 0 đầu").
  - Nút "Nhập" chỉ bật khi không còn dòng lỗi. Xong thì mở `TempPasswordModal`.

### 5.4 Chốt số & hóa đơn `/billing`

- **Đầu trang:** PageHeader có `extra` là `DatePicker picker="month"` (Kỳ). 4 tab: Chốt số · Hóa đơn · Chờ xác nhận (n) · Ngân hàng (n).
- **Tab Chốt số 🆕:**
  - Thay 5 thẻ đếm bằng **một dải tiến độ**: "Đã chốt 3/6 phòng" + `Progress` + các chip trạng thái bấm để lọc (Chưa chốt · Đã chốt · Nháp · Đã phát hành).
  - Thanh nút: "Tạo hóa đơn nháp (n)" · "Phát hành tất cả nháp (n)". Khi số là 0 thì nút bị khóa và có chữ phụ `t.caption` dưới nút: "Chốt số ít nhất 1 phòng để tạo nháp".
  - **Bảng nhập nhanh (máy tính) 🆕:**
    - Cột: Phòng · Đại diện · Điện (cũ → **[ô số mới]** · dùng) · Nước (tương tự) · Trạng thái · Hóa đơn.
    - Ô số mới là `MeterInput` nhúng trong ô bảng.
    - Tab / Enter chuyển sang ô kế tiếp (điện → nước → điện của phòng sau).
    - Rời ô thì **tự lưu**: ô lưu xong hiện ✓ nhỏ `c.success`; lỗi thì viền `c.danger` + tooltip.
    - Mức dùng lớn hơn 3 lần trung bình 3 tháng → icon ⚠ `c.warning` + tooltip, vẫn lưu.
    - Nút "Thay đồng hồ" trong menu ⋮ của hàng mở `ReadingModal` ♻️ (số cuối đồng hồ cũ, số đầu đồng hồ mới).
  - **Điện thoại:** mỗi phòng một thẻ có nút "Chốt số" → mở bottom sheet `ReadingModal` gồm 2 `MeterInput`. Nút "Lưu và sang phòng tiếp" (`primary`) + "Lưu" (`default`).
- **Tab Hóa đơn ♻️:**
  - Lọc trạng thái + ô tìm kiếm.
  - Bảng: Mã · Phòng · Người nhận · Tổng · Đã thu · Hạn · Trạng thái · "Chi tiết". Mặc định sắp **Quá hạn → Chưa trả → Một phần → Đã trả**.
  - Hàng cuối bảng là dòng tổng (Tổng, Đã thu).
  - Nút "Xuất Excel" (`default`).
- **Tab Chờ xác nhận ♻️:**
  - Mỗi khoản người thuê báo gồm: Phòng · Hóa đơn · Người báo · Số tiền khai · Còn nợ · Lúc báo · ảnh đính kèm (thumbnail).
  - Nút "Xác nhận" mở form Số tiền thực nhận (mặc định = số khai). Nút "Từ chối" bắt buộc lý do, kèm dòng "người thuê sẽ thấy lý do này".
  - Trống: "Không có khoản nào chờ xác nhận".
- **Tab Ngân hàng ♻️:**
  - Giao dịch chưa khớp: Thời gian · Số tiền · Nội dung (font mono, tô đậm phần trông giống mã hóa đơn) · Trạng thái.
  - Nút "Gán vào hóa đơn" (Select có tìm theo mã phòng / mã hóa đơn, hiện số còn nợ) và "Bỏ qua".
  - Giao dịch sai tài khoản có badge đỏ soft "Sai tài khoản".
- **Chi tiết hóa đơn `/invoices/:id` (quản lý):** bố cục như 4.4 nhưng **không có QR**. Thay vào đó có các nút:
  - Nháp: Sửa dòng · Thêm khoản điều chỉnh · Phát hành · Hủy.
  - Đã phát hành: Ghi nhận thanh toán (tiền mặt / chuyển khoản) · Hủy (chỉ khi chưa có thanh toán) · In.
  - Bản in: dùng `@media print` ♻️, nền trắng, ẩn các nút.

### 5.5 Bảng giá `/prices` ♻️

- **Bố cục:** dùng `.page--narrow`.
  - Thẻ "Giá hiện hành": bảng Khoản · Đơn giá · Cách tính · Áp dụng từ.
  - Thẻ "Giá đã hẹn": các giá sẽ áp dụng từ tháng sau, mỗi dòng có nút Xóa.
- **Đổi giá:** nút "Đổi giá" mở form gồm "Áp dụng từ tháng" (không cho chọn tháng đã qua) và `MoneyInput` cho từng khoản. Có dòng cảnh báo `c.textSecondary`: "Hóa đơn đã tạo giữ giá cũ."
- **Trống:** tòa chưa có giá → hiện `Alert` lỗi ở tab Chốt số kèm link sang trang này.

### 5.6 Lịch lấy xe `/pickups` (quản lý) ♻️

- **Bố cục:** dùng `.page--narrow`.
  - Thanh ngày: ‹ (Ngày trước) · DatePicker · › (Ngày sau), cùng các thẻ đếm (Đã đăng ký · Giờ chốt).
  - Danh sách **nhóm theo khung 15 phút**: tiêu đề nhóm "06:30 · 3 xe" `t.bodyStrong`, nền `c.bgSubtle`, dính (sticky) khi cuộn. Mỗi xe gồm biển số `tabular-nums` · phòng · chủ xe.
  - Nhóm cuối cùng là "Chưa đăng ký giờ (n)", chữ `c.textSecondary`.
- **Nút "In":** bố cục in là 1 trang A4: tên tòa, ngày, bảng 3 cột (Giờ · Biển số · Phòng), chữ 12pt, nền trắng.
- **Trống:** "Chưa có xe nào đăng ký giờ cho ngày này".

### 5.7 Xe đăng ký `/vehicles` ♻️

- **Lọc:** `Segmented` Chờ duyệt (mặc định) / Đã duyệt / Bị từ chối / Tất cả.
- **Bảng:** Biển số · Chủ xe (phòng) · Mô tả · Ngày khai · Trạng thái · thao tác.
  - Xe chờ duyệt có nút "Duyệt" (`primary` size small) và "Từ chối" (lý do không bắt buộc).
- **Duyệt hàng loạt:** chọn nhiều xe bằng checkbox → thanh thao tác dính dưới "Duyệt n xe".
- **Trống (Chờ duyệt):** "Không có xe chờ duyệt" kèm icon ✓.

### 5.8 Yêu cầu hỗ trợ (quản lý)

- Danh sách như 4.6 nhưng có thêm cột / dòng Phòng · Người gửi.
- **Chi tiết:** thêm thẻ **"Xử lý"** dính bên phải trên máy tính (lưới 8/4); trên điện thoại thẻ này nằm ngay dưới thẻ đầu. Gồm:
  - Select trạng thái, hoặc các nút chuyển theo luồng: "Nhận xử lý" → "Hoàn thành" / "Từ chối".
  - "Hẹn giờ vào phòng": DatePicker kèm giờ, định dạng `DD/MM/YYYY HH:mm`.
  - Từ chối bắt buộc lý do, kèm dòng "người thuê sẽ thấy lý do này".

### 5.9 Thông báo tòa (quản lý) ♻️

- Như 4.7, có thêm nút "Đăng thông báo" và menu ⋮ trên từng bài (Ghim / Bỏ ghim · Sửa · Xóa).
- **Form:** Tiêu đề (tối đa 120) · Nội dung (tối đa 5000, `showCount`) · Ảnh (tùy chọn) · checkbox "Ghim lên đầu". Kèm dòng `t.caption` "Cư dân nhận thông báo trong app ngay khi đăng."

### 5.10 Chợ (quản lý) ♻️

- Như 4.8 nhưng không có nút Đăng bán. Có thêm tab **"Báo cáo (n)"**:
  - Lọc: Chờ xử lý / Đã gỡ bài / Đã bỏ qua.
  - Mỗi báo cáo gồm thẻ bài thu nhỏ + lý do + người báo + thời gian + nút "Gỡ bài" (danger, bắt buộc lý do) / "Bỏ qua".

### 5.11 Cài đặt tòa `/settings` ♻️

- **Bố cục:** dùng `.page--narrow`, chia các thẻ:
  1. **Thông tin tòa:** Tên, Địa chỉ.
  2. **Hóa đơn và lịch xe:** Hạn thanh toán (ngày 1–28), Khung giờ lấy xe (2 TimePicker cách 15 phút), Giờ chốt.
  3. **Tài khoản nhận tiền:** Ngân hàng (🆕 Select có tìm kiếm theo tên ngân hàng thay cho ô nhập mã BIN), Số tài khoản, Chủ tài khoản (tự viết hoa, bỏ dấu). Kèm **bản xem trước QR** với số tiền 1.000đ để quản lý quét thử.
  4. **Tự động xác nhận chuyển khoản (SePay)** — `BankWebhookCard`.
- **Lưu:** mỗi thẻ có nút "Lưu" riêng 🆕 (hiện tại chỉ có 1 nút cho cả trang). Khi có thay đổi chưa lưu mà rời trang thì hỏi "Bỏ thay đổi chưa lưu?".
- **Khóa webhook:** sau khi tạo, hiện **một lần** trong ô chỉ đọc có nút Sao chép, kèm `Alert` vàng "Khóa chỉ hiện một lần. Lưu lại trước khi đóng."

---

## 6. Admin

### 6.1 Tổng quan `/` ♻️
Gồm các thẻ đếm (Số tòa · Quản lý đang hoạt động · Phòng · Người đang ở) và danh sách tòa kèm tỉ lệ lấp đầy.

### 6.2 Tòa nhà `/buildings` ♻️
- Bảng: Tòa · Số phòng · Hạn thanh toán · Tài khoản nhận tiền (✓ / "Chưa cài") · ⋮.
- Form tòa dùng chung `BuildingForm` với trang Cài đặt tòa.

### 6.3 Tài khoản quản lý `/managers` ♻️
- Bảng: Quản lý (tên + số điện thoại che bớt) · Tòa phụ trách (các tag) · Trạng thái (Đang hoạt động: xanh lá soft / Đã khóa: neutral outline + `LockOutlined`) · Đăng nhập gần nhất (tương đối) · ⋮ (Sửa · Đặt lại mật khẩu · Khóa / Mở khóa).
- Khóa tài khoản phải xác nhận: "Khóa tài khoản Nguyễn A? Người này bị đăng xuất khỏi mọi thiết bị."

### 6.4 Chợ (admin) ♻️
Có Select "Chọn tòa" ở đầu trang. Phần còn lại giống 5.10.

---

## 7. Component dùng chung cần làm hoặc sửa

| Component | Trạng thái | Props chính | Ghi chú |
|---|---|---|---|
| `StatusBadge` | 🆕 | `kind: keyof typeof statusStyles` (trừ `urgent`, `leavingListing`), `status`, `size?: 'sm'\|'md'` | Tông màu, kiểu nền, icon từ `statusStyles`; nhãn từ `types.ts`. Thay mọi `Tag` trạng thái |
| `MoneyInput` | 🆕 | `value: number`, `onChange`, `min?`, `allowNegative?` | `InputNumber` có dấu chấm ngăn nghìn, hậu tố `đ`, `inputMode="numeric"`, căn phải, `tabular-nums`. Dán chuỗi "3.500.000đ" vẫn hiểu đúng |
| `MeterInput` | 🆕 | `previous: number`, `unit: 'kWh'\|'m³'`, `value`, `onChange`, `avgUsage?` | Dòng dưới ô: "Số cũ: 12.210 · Dùng: 135 kWh". Số mới < số cũ → lỗi. Mức dùng > 3 lần trung bình → cảnh báo |
| `TimeSlotGrid` | 🆕 | `slots: string[]`, `value?`, `savedValue?`, `onChange`, `disabled?` | Xem 4.5 |
| `BottomNav` | 🆕 | `items`, `unread` | Xem 1.2 |
| `PaymentSheet` | 🆕 | `invoice`, `bank` | QR + các dòng sao chép + "Tôi đã chuyển khoản". Điện thoại dùng Drawer bottom, máy tính dùng Modal 480 |
| `InvoiceSummaryCard` | 🆕 | `invoice \| summary` | Dùng ở Trang chủ và đầu trang chi tiết hóa đơn |
| `EmptyState` | 🆕 | `icon`, `title`, `description`, `action?` | Bọc `Empty` của Ant Design và áp thang chữ |
| `OfflineBar` | 🆕 | — | Xem mục 2 |
| `CopyButton` | 🆕 | `text`, `label` | Icon `CopyOutlined` → ✓ trong 2 giây + `aria-live` |
| `PageHeader` | ♻️ sửa | thêm `back?` | Xem 1.4 |
| `ResponsiveTable` | ♻️ sửa | thêm `cardRender?` | Dùng Skeleton thay cho loading làm mờ bảng. Thẻ điện thoại theo bố cục 3 hàng (design-system) |
| `ListingCard` | ♻️ sửa | — | Xem 4.8 |
| `ChatBubble` | ♻️ tách ra từ `ChatThread` | `mine`, `status`, `hidden`, `listing?` | Theo bảng trong design-system |
| `StatCard` | 🆕 | `label`, `value`, `tone?`, `hint?` | Cùng chiều cao trong một hàng, nhãn 1 dòng |

---

## 8. Chuyển động

| Phần tử | Khi | Hiệu ứng | Thời gian | Easing |
|---|---|---|---|---|
| Bottom sheet | mở / đóng | trượt lên từ đáy + nền tối mờ dần | `motion.slow` / `motion.base` | `motion.ease` |
| Drawer menu | mở / đóng | trượt từ trái | `motion.base` | `motion.ease` |
| Thẻ bấm được | hover (máy tính) | `shadow.sm` + viền `c.borderStrong` | `motion.fast` | ease-out |
| Nút giờ (`TimeSlotGrid`) | chọn | đổi nền màu (không phóng to) | `motion.fast` | ease-out |
| Ô chỉ số | lưu xong | ✓ hiện mờ dần rồi tắt sau 1,5 giây | `motion.base` | ease-out |
| Tin nhắn mới | đến | trượt lên 8px + hiện dần | `motion.base` | `motion.ease` |
| Skeleton | đang tải | hiệu ứng nhấp nháy mặc định của Ant Design | — | — |

Khi người dùng bật `prefers-reduced-motion: reduce` thì tắt hiệu ứng trượt, chỉ giữ hiện mờ dần trong `motion.fast`.

---

## 9. Trường hợp biên chung

| Tình huống | Xử lý |
|---|---|
| Họ tên dài (> 24 ký tự) | Danh sách: 1 dòng + `ellipsis` + `title` đầy đủ. Header: chỉ hiện tên gọi |
| Số tiền lớn (≥ 100.000.000đ) | `t.display` giảm xuống 28 trên màn < 360px. Không bao giờ cắt bớt số tiền |
| Mã phòng dài (P1201A) | Cột Phòng rộng tối thiểu 72 |
| Tòa có > 100 phòng | Bảng phân trang 20 dòng; tab Chốt số dùng virtual list (`Table virtual`) |
| Mạng chậm (3G) | Skeleton sau 300ms. Upload hiện tiến độ theo %. Không cho bấm gửi hai lần |
| Thiếu dữ liệu tùy chọn | Ẩn cả dòng trong `Descriptions`, không hiện "—", trừ trong bảng (giữ cột thẳng hàng) |
| Hết phiên đăng nhập | Tự gọi refresh. Thất bại thì chuyển về `/login` với thông báo "Phiên đăng nhập đã hết, bạn đăng nhập lại nhé." |
| Chế độ tối | QR, ảnh hóa đơn và bản in luôn nền trắng. Ảnh người dùng không đổi màu |
| Chữ tiếng Việt có dấu | Chiều cao dòng tối thiểu 1,33. Không dùng `line-height: 1` cho chữ có thể có dấu (nhãn badge, số liệu đi kèm chữ) |

---

## 10. Tiếp cận (áp dụng cho mọi màn)

- **Thứ tự focus:** header (chuông → tài khoản) → menu / BottomNav → nội dung chính → hành động dính đáy. Thêm link ẩn "Bỏ qua tới nội dung chính" ở đầu trang, chỉ hiện khi focus.
- **Mỗi trang:** có đúng một `<h1>` (tiêu đề trong `PageHeader`; hiện tại đang dùng `Title level={3}` nên cần thêm prop `as="h1"`). Đổi trang thì cập nhật `document.title` thành "Tên trang · Chung Cư Mini".
- **Vùng mốc (landmark):** `<nav aria-label="Menu chính">` cho sidebar / BottomNav và `<main>` cho nội dung.
- **Thông báo động:** toast và kết quả lưu đặt trong `aria-live="polite"`. Lỗi form đặt trong `role="alert"`.
- **Bàn phím:** mọi thao tác trong menu ⋮ dùng được bằng phím; modal giữ focus bên trong; Esc để đóng; sau khi đóng thì focus quay về nút đã mở modal.
- **Badge trạng thái:** đọc được thành chữ đầy đủ ("Trạng thái: Quá hạn"). Icon trong badge đặt `aria-hidden`.
- **Kiểm tra trước khi xong mỗi màn:** chạy axe DevTools (không lỗi critical/serious), đi hết màn chỉ bằng phím Tab, và kiểm tra ở 375px với cỡ chữ hệ thống 200%.

---

## 11. Thứ tự triển khai đề xuất

| Bước | Nội dung | Lý do |
|---|---|---|
| 1 | `StatusBadge`, `EmptyState`, `MoneyInput`, `CopyButton`, sửa `PageHeader` + `.page--narrow`, Skeleton trong `ResponsiveTable` | Nền cho mọi màn, ít rủi ro |
| 2 | `BottomNav` + làm lại Trang chủ người thuê (4.1) + `GET /api/home` | Tác động lớn nhất tới người thuê |
| 3 | `PaymentSheet` + chi tiết hóa đơn (4.4) | Luồng tiền: chạy thêm `security-review` |
| 4 | `TimeSlotGrid` (4.5) | Sửa ô chọn giờ đang bị cắt chữ |
| 5 | Bảng nhập nhanh chỉ số (5.4) + `MeterInput` | Việc lặp lại hằng tháng của quản lý |
| 6 | Bàn giao dạng Steps (5.3), Cài đặt tòa lưu theo thẻ (5.11) | |
| 7 | Bật chế độ tối | Token đã sẵn sàng |

Mỗi bước làm theo "Tiêu chuẩn xong" trong ROADMAP: test ma trận quyền nếu có route mới, kiểm tra ở 375px và 1280px với đúng các vai trò liên quan, rồi `npm run check`.
