# Design system — Chung Cư Mini

> Nguồn sự thật cho mọi màn hình. Token nằm trong [`frontend/src/theme.ts`](../frontend/src/theme.ts); CSS variables sinh ra từ cùng file đó (`applyCssVariables`).
> Thư viện UI: **Ant Design 5** (theo CLAUDE.md, không dùng Tailwind/shadcn). Mọi component dưới đây là component Ant Design được cấu hình qua token, hoặc component dùng chung trong `src/components/`.

**Đã chốt:** màu phương án A (xanh trời chủ đạo + tím điểm nhấn) · font Inter · chế độ tối theo máy + nút đổi · xưng "bạn" với người thuê.

**Cảm giác:** gọn gàng, đáng tin như app ngân hàng; nhẹ và nhiều khoảng trắng như Notion. Màu chỉ dùng khi mang nghĩa.

---

## 1. Màu sắc

### 1.1 Cấu trúc token

```
palette (giá trị thô: sky700, violet600…)  →  semantic (primary, textSecondary…)  →  theme Ant Design / CSS variables
```

Component **chỉ dùng semantic**: `theme.useToken()` trong TSX, `var(--color-…)` trong CSS. Không ghi mã hex trong component.

### 1.2 Bảng màu semantic

| Token | Sáng | Tối | Dùng cho |
|---|---|---|---|
| `primary` | `#0369a1` | `#38bdf8` | Nút chính, link, focus, tab đang chọn |
| `primaryHover` / `primaryActive` | `#075985` / `#0c4a6e` | `#7dd3fc` / `#0ea5e9` | Trạng thái hover / nhấn |
| `onPrimary` | `#ffffff` | `#082f49` | Chữ trên nền `primary` |
| `primarySoft` / `primarySoftText` | `#e0f2fe` / `#075985` | `#0c2a43` / `#7dd3fc` | Menu đang chọn, badge xanh, ô thông tin |
| `brand` | `#0ea5e9` | `#38bdf8` | Logo, minh họa, biểu đồ. **Không làm nền cho chữ** |
| `accent` | `#7c3aed` | `#a78bfa` | Điểm nhấn tím: Chợ, "Pass đồ", số liệu nổi bật |
| `accentSoft` / `accentSoftText` | `#ede9fe` / `#5b21b6` | `#2e1065` / `#c4b5fd` | Badge tím |
| `bgPage` | `#f8fafc` | `#0b1220` | Nền trang |
| `bgSurface` | `#ffffff` | `#111827` | Thẻ, bảng, modal |
| `bgSubtle` | `#f1f5f9` | `#1e293b` | Hover hàng bảng, đầu bảng, ô thống kê |
| `border` / `borderStrong` | `#e2e8f0` / `#cbd5e1` | `#1f2a3c` / `#334155` | Viền thẻ / viền ô nhập |
| `text` | `#0f172a` | `#e2e8f0` | Chữ chính |
| `textSecondary` | `#475569` | `#94a3b8` | Mô tả, nhãn |
| `textCaption` | `#64748b` | `#8b9ab0` | Chú thích, metadata, placeholder |
| `textDisabled` | `#94a3b8` | `#64748b` | Chữ bị vô hiệu hóa |

### 1.3 Màu ngữ nghĩa

| Ý nghĩa | Chữ/icon (sáng · tối) | Nền nhạt + chữ (sáng) | Nền nhạt + chữ (tối) |
|---|---|---|---|
| Thành công | `#15803d` · `#4ade80` | `#dcfce7` + `#166534` | `#052e16` + `#86efac` |
| Cảnh báo | `#b45309` · `#fbbf24` | `#fef3c7` + `#92400e` | `#451a03` + `#fcd34d` |
| Lỗi | `#b91c1c` · `#f87171` (nền đặc luôn là `#b91c1c` + chữ trắng) | `#fee2e2` + `#991b1b` | `#450a0a` + `#fca5a5` |
| Thông tin | dùng `primary` | `#e0f2fe` + `#075985` | `#0c2a43` + `#7dd3fc` |

### 1.4 Kiểm tra tương phản (WCAG AA ≥ 4,5:1 cho chữ thường)

Đã đo bằng công thức WCAG 2.1. Tất cả đều đạt.

| Cặp chữ / nền | Tỉ lệ | | Cặp chữ / nền (tối) | Tỉ lệ |
|---|---|---|---|---|
| `text` / `bgPage` | 17,1 | | `text` / `bgPage` | 15,2 |
| `textSecondary` / `bgPage` | 7,2 | | `textSecondary` / `bgSurface` | 6,9 |
| `textCaption` / `bgPage` | 4,55 | | `textCaption` / `bgSurface` | 6,2 |
| trắng / `primary` (nút) | 5,9 | | `onPrimary` / `primary` | 6,5 |
| `primary` / trắng (link) | 5,9 | | `primary` / `bgSurface` | 8,3 |
| `primarySoftText` / `primarySoft` | 6,6 | | `primarySoftText` / `primarySoft` | 8,8 |
| trắng / `accent` | 5,7 | | `onAccent` / `accent` | 6,6 |
| `accentSoftText` / `accentSoft` | 7,6 | | `accentSoftText` / `accentSoft` | 8,3 |
| `success` / trắng | 5,0 | | xanh lá nhạt / nền | 10,6 |
| `successSoftText` / `successSoft` | 6,5 | | vàng nhạt / nền | 10,4 |
| `warning` / trắng | 5,0 | | đỏ nhạt / nền | 8,5 |
| `warningSoftText` / `warningSoft` | 6,4 | | trắng / `dangerSolid` | 6,5 |
| `dangerSoftText` / `dangerSoft` | 6,8 | | | |
| trắng / `dangerSolid` | 6,5 | | | |

⚠️ Hai lưu ý:
- `textCaption` (`#64748b`) chỉ đạt trên `bgPage`/`bgSurface`. Trên `bgSubtle` chỉ còn 4,3:1, nên đặt trên nền đó thì dùng `textSecondary`.
- Màu cũ `#0ea5e9` + chữ trắng chỉ đạt **2,77:1**, vì vậy đã chuyển sang làm màu `brand`, chỉ dùng cho logo và biểu đồ.

### 1.5 Badge trạng thái

Mỗi trạng thái được phân biệt bằng **4 yếu tố cùng lúc**: màu, kiểu nền (đặc / nhạt / viền / viền đứt), icon và chữ. Nhờ vậy người mù màu vẫn nhận ra mà không cần dựa vào màu. Quy tắc: badge **luôn có chữ**, không bao giờ chỉ có chấm màu.

Tông màu, kiểu nền và icon nằm trong `statusStyles` của `theme.ts` (đủ cho hóa đơn, thanh toán, phòng, cư trú, cọc, xe, phiếu, bài chợ, đặt giữ, giao dịch ngân hàng, nhãn Gấp và Pass đồ). **Nhãn chữ** lấy từ các bảng `*_STATUS` trong `types.ts`. Component `StatusBadge` / `ToneBadge` trong `src/components/ui` tô màu bằng CSS variables (`ui.css`), tự đổi theo chế độ sáng/tối.

**Hóa đơn**

| Trạng thái | Tông | Kiểu | Icon (`@ant-design/icons`) | Lý do |
|---|---|---|---|---|
| Nháp | trung tính | viền **đứt** | `EditOutlined` | Chưa phát hành: viền đứt gợi "chưa xong" |
| Chưa thanh toán | xanh | nhạt | `ClockCircleOutlined` | Trạng thái bình thường, chờ trả |
| Thanh toán một phần | vàng | nhạt | `PieChartOutlined` | Hình nửa tròn = "một phần" |
| Đã thanh toán | xanh lá | nhạt | `CheckCircleOutlined` | |
| Quá hạn | đỏ | **đặc** (chữ trắng) | `ExclamationCircleOutlined` | Nổi nhất trong bảng, cần xử lý |
| Đã hủy | trung tính | nhạt, chữ **gạch ngang** | `StopOutlined` | |

**Phòng:** Trống (xanh lá nhạt, `CheckOutlined`) · Đang thuê (xanh nhạt, `UserOutlined`) · Đang sửa chữa (vàng nhạt, `ToolOutlined`).

**Phiếu hỗ trợ:** Mới (xanh **đặc**, `BellOutlined`) · Đang xử lý (vàng nhạt, `SyncOutlined`, không xoay) · Hoàn thành (xanh lá nhạt, `CheckCircleOutlined`) · Từ chối (trung tính viền, `CloseCircleOutlined`). Phiếu **Khẩn** thêm badge đỏ nhạt `ThunderboltOutlined` "Khẩn" đứng trước.

**Bài chợ:** Đang bán (xanh lá nhạt, `ShopOutlined`) · Hết hàng (trung tính nhạt, `InboxOutlined`) · Hết hạn (vàng viền, `FieldTimeOutlined`) · Đã gỡ (người bán tự gỡ, trung tính viền, `EyeInvisibleOutlined`) · Bị gỡ (quản lý gỡ, đỏ nhạt, `WarningOutlined`) · nhãn **Pass đồ** cho bài của người sắp chuyển đi (tím nhạt, `GiftOutlined`).

Kích thước badge: cao 22px, chữ 12px/500, padding ngang 8px, bo góc 6px, icon 12px cách chữ 4px.

---

## 2. Typography

### 2.1 Font: Inter

- **Vì sao chọn:** gọn, trung tính, cảm giác giống Notion. Có số `tabular-nums` (các chữ số rộng bằng nhau), nhờ vậy cột tiền và chỉ số điện nước thẳng hàng. Bộ ký tự tiếng Việt đầy đủ.
- **Phương án đã cân nhắc:** Be Vietnam Pro. Font này có dấu xếp chồng đẹp hơn và mang cảm giác "Việt" hơn, nhưng chữ rộng nên bảng dày chiếm nhiều chỗ.
- **Kiểm tra dấu:** các ký tự `ệ ữ ậ ẫ ỗ Ằ Ỡ` ở cỡ 12px không được dính vào dòng trên. Vì thế chiều cao dòng tối thiểu là 1,33.
- Đang tải qua Google Fonts (`index.html`). **Trước khi deploy** nên tự host font (gói `@fontsource-variable/inter`) để app không gọi bên thứ ba, đọc được khi offline (PWA) và không lộ IP người dùng cho Google.

### 2.2 Thang chữ

| Vai trò | Cỡ / dòng | Đậm | Dùng ở |
|---|---|---|---|
| `display` | 32 / 40 | 700 | Số tiền lớn (tổng hóa đơn, số dư) |
| `pageTitle` | 24 / 32 | 700 | Tiêu đề trang (`PageHeader`). Trên điện thoại giảm xuống 22 |
| `sectionTitle` | 18 / 26 | 600 | Tiêu đề thẻ, mục |
| `body` | 15 / 24 | 400 | Nội dung, ô nhập, bảng |
| `bodyStrong` | 15 / 24 | 600 | Tên người, mã phòng, số tiền trong bảng |
| `caption` | 13 / 18 | 400 | Chú thích, ngày giờ, metadata |
| `micro` | 12 / 16 | 500 | Badge. **Không có chữ nào nhỏ hơn 12px** |

Ô nhập trên điện thoại dùng cỡ chữ ≥ 16px để iOS không tự phóng to khi chạm vào.

### 2.3 Hiển thị số và ngày

| Loại | Định dạng | Ví dụ | Ghi chú |
|---|---|---|---|
| Tiền | dấu chấm ngăn nghìn + `đ` liền sau | `4.501.000đ` | Âm: `−250.000đ` (dấu trừ U+2212). Bằng 0: `0đ`. Trong bảng căn phải + `tabular-nums` |
| Tiền rút gọn (biểu đồ) | `tr`, `k` | `4,5tr`, `850k` | Chỉ dùng trên trục biểu đồ |
| Chỉ số điện | số nguyên + đơn vị | `12.345 kWh` | Khi chốt số: `12.210 → 12.345 (135 kWh)` |
| Chỉ số nước | số nguyên + `m³` | `1.024 m³` | |
| Ngày | `DD/MM/YYYY` | `15/12/2026` | |
| Ngày giờ | `DD/MM/YYYY HH:mm` | `25/11/2026 21:30` | Giờ 24h, múi `Asia/Ho_Chi_Minh` |
| Kỳ hóa đơn | `MM/YYYY` hoặc `Tháng 11/2026` | | |
| Thời gian tương đối | trong chat, thông báo | `5 phút trước`, `Hôm qua 14:20` | Quá 7 ngày thì hiện ngày |
| Số điện thoại | nhóm 4-3-3 | `0901 234 567` | Trong danh sách công khai thì che bớt: `0901 *** 567` |

Mọi số có thể thẳng cột (tiền, chỉ số, số lượng) dùng `font-variant-numeric: tabular-nums`.

---

## 3. Khoảng cách và bố cục

### 3.1 Thang khoảng cách (bội số 4)

| Token | px | Dùng |
|---|---|---|
| `xxs` | 4 | Icon cách chữ trong badge |
| `xs` | 8 | Khoảng giữa các nút cạnh nhau, icon cách chữ |
| `sm` | 12 | Khoảng giữa các thẻ thống kê, giữa nhãn và ô nhập |
| `md` | 16 | Padding thẻ trên điện thoại, lề trang trên điện thoại |
| `lg` | 24 | Padding thẻ trên máy tính, khoảng giữa các mục |
| `xl` | 32 | Khoảng giữa các khối lớn |
| `xxl` | 48 | Đệm cuối trang (chừa chỗ cho thanh điều hướng dưới) |

### 3.2 Bo góc, viền, đổ bóng

- **Bo góc:** `sm` 6 (badge, checkbox) · `md` 10 (nút, ô nhập) · `lg` 14 (thẻ, modal, bottom sheet) · `pill` (avatar, chip lọc).
- **Viền:** chỉ dùng 1px, màu `border` cho thẻ và đường chia, `borderStrong` cho ô nhập. Focus: viền 2px màu `primary` cùng vòng sáng 3px `primarySoft`.
- **Đổ bóng (3 mức):**
  - `sm`: thẻ khi hover (thẻ đứng yên **không** có bóng, chỉ có viền, theo kiểu Notion).
  - `md`: dropdown, popover, toast.
  - `lg`: modal, bottom sheet, drawer.

### 3.3 Breakpoint và bố cục

| Tên | Từ | Bố cục |
|---|---|---|
| điện thoại | 0–767 | 1 cột, lề 16, **thanh điều hướng dưới** cho người thuê, menu ☰ cho quản lý |
| tablet | 768–991 | 1–2 cột, vẫn dùng drawer ☰ |
| máy tính | ≥ 992 (`lg`) | Sidebar 248px cố định bên trái + header 64px |

- **Bề rộng nội dung chỉ có 2 mức:** `page` tối đa 1120px (trang có bảng, dashboard) và `page--narrow` tối đa 760px (form, chi tiết, đọc). Cả hai đều **căn trái theo cùng một mép** để tiêu đề không nhảy vị trí khi đổi trang.
- **Thanh điều hướng dưới (người thuê, < 992px):** cao 56px cộng `env(safe-area-inset-bottom)`. Gồm 5 mục: Trang chủ · Hóa đơn · Lấy xe · Tin nhắn · Thêm (mở sheet chứa Phòng, Hỗ trợ, Thông báo, Chợ, Tài khoản). Mỗi mục có icon 22px và nhãn 12px/500, mỗi nhãn tối đa 2 từ. Mục đang chọn tô màu `primary`. Badge chưa đọc đặt trên icon.
- **Quản lý trên điện thoại:** giữ nút ☰ + drawer vì có 11 mục menu. Thanh dưới chỉ dành cho người thuê.
- **Thao tác chính trên điện thoại:** nút chính của trang (Thanh toán, Lưu chỉ số) dính ở đáy màn hình, nằm trên thanh điều hướng.

### 3.4 Vùng bấm

- Tối thiểu **44×44px** (`touchTarget`), cách nhau ít nhất 8px.
- Nút icon (☰, chuông) dùng `size="large"` hoặc thêm padding cho đủ 44px.
- Trong bảng trên máy tính có thể dùng 32px. Ở chế độ thẻ trên điện thoại phải trở lại 44px.

---

## 4. Component dùng chung

Trạng thái chung cho mọi component điều khiển:

| Trạng thái | Quy tắc |
|---|---|
| Mặc định | Theo token |
| Hover (chỉ máy tính) | Đậm hơn một bậc (`primaryHover`) hoặc nền `bgSubtle` |
| Focus (bàn phím) | Viền `primary` 2px + vòng sáng `primarySoft`. Luôn phải nhìn thấy, không được `outline: none` |
| Disabled | Chữ `textDisabled`, nền `bgSubtle`. **Luôn kèm lý do** (tooltip hoặc chữ phụ bên dưới). Nếu thao tác có thể giải thích được thì ưu tiên để nút bật và báo lý do khi bấm |
| Loading | Nút dùng `loading` (spinner + giữ nguyên chữ), khóa nhấn đúp. Danh sách dùng Skeleton |
| Lỗi | Viền `danger`, thông báo lỗi 13px màu `danger` ngay dưới ô, có icon `CloseCircleFilled` |

### Nút (`Button`)

| Biến thể | Ant Design | Khi dùng |
|---|---|---|
| Chính | `type="primary"` | **Tối đa 1 nút chính mỗi màn**: Thanh toán, Lưu, Phát hành |
| Phụ | `default` | Hủy, Xem chi tiết, Xuất file |
| Nhạt | `type="text"` / `link` | Thao tác trong bảng, "Xem tất cả" |
| Nguy hiểm | `danger` | Xóa, Gỡ bài, Kết thúc hợp đồng. Luôn hỏi xác nhận |
| Điểm nhấn | `primary` + màu `accent` | Chỉ ở Chợ: "Đăng bán" |

Có 3 cỡ: `small` 32 · `middle` 40 · `large` 48 (nút chính trên điện thoại). Icon đặt bên trái chữ. Nút chỉ có icon thì phải có `aria-label`.

### Input, Select, Checkbox

- Nhãn luôn đặt **phía trên** ô (`Form layout="vertical"`), không dùng placeholder thay nhãn. Placeholder là ví dụ thật: `0901 234 567`.
- Trường không bắt buộc ghi "(Tùy chọn)", không đánh dấu `*` cho trường bắt buộc vì đa số trường đều bắt buộc.
- Select có từ 8 lựa chọn trở lên thì bật `showSearch`. Trên điện thoại, Select nên mở dạng bottom sheet (Drawer `placement="bottom"`) nếu có nhiều lựa chọn.
- Checkbox và Radio có vùng bấm bao trọn nhãn (≥ 44px chiều cao trên điện thoại).
- Kiểm tra lỗi khi rời ô (`validateTrigger="onBlur"`) và khi gửi form, không kiểm tra trong lúc đang gõ.

### Ô nhập số tiền / chỉ số (`MoneyInput`, `MeterInput`)

- Dùng `InputNumber` với `formatter` thêm dấu chấm ngăn nghìn, hậu tố `đ`, `kWh` hoặc `m³`, căn phải, `tabular-nums`, `inputMode="numeric"` để điện thoại mở bàn phím số.
- **Chỉ số điện nước:** hiện số cũ ngay dưới ô ("Số cũ: 12.210"). Khi gõ, tự tính và hiện "Dùng: 135 kWh". Nếu số mới nhỏ hơn số cũ thì báo lỗi. Nếu mức dùng lớn hơn 3 lần trung bình thì hiện **cảnh báo vàng** nhưng vẫn cho lưu.
- **Nhập hàng loạt (quản lý):** dạng bảng, Enter chuyển sang ô của phòng kế tiếp, mỗi hàng tự lưu nháp. Hàng có lỗi tô viền đỏ và ghi lý do.

### Date / Time picker

- `DatePicker` định dạng `DD/MM/YYYY`, locale `vi`. Kỳ hóa đơn dùng `picker="month"`.
- Giờ lấy xe dùng **lưới các nút giờ** (04:00, 04:15… mỗi 15 phút trong khung của tòa) thay cho Select/TimePicker, mỗi nút cao 44px, 4 cột. Không giới hạn số xe mỗi giờ (SPEC mục 4) nên không có trạng thái "đã đủ".

### Thẻ (`Card`)

- Nền `bgSurface`, viền `border`, bo góc 14, không có bóng. Padding 16 trên điện thoại, 24 trên máy tính.
- Thẻ bấm được: hover hiện bóng `sm` + viền `borderStrong`, có `role="link"` hoặc bọc trong `<a>`.
- **Thẻ thống kê:** nhãn `caption` ở trên, số `pageTitle` ở dưới, tùy chọn có icon 40px nền nhạt. Trên điện thoại xếp 2 cột. Từ 5 chỉ số trở lên thì gộp thành một thẻ tóm tắt.

### Bảng (`ResponsiveTable`)

- Đầu bảng nền `bgSubtle`, chữ `textSecondary` 13px/600. Hàng cao ≥ 48px. Hover hàng dùng nền `bgSubtle`.
- **Sắp xếp:** bật `sorter` cho cột ngày, tiền, mã phòng. Mặc định sắp theo thứ tự hợp lý nhất (hóa đơn: quá hạn lên đầu).
- **Cố định cột:** cột mã phòng `fixed="left"`, cột thao tác `fixed="right"` khi bảng cuộn ngang.
- Cột tiền và số căn phải, dùng `tabular-nums`.
- **Chế độ thẻ (< 768px):** mỗi hàng thành một thẻ. Dòng 1 là mã phòng (đậm) + badge trạng thái bên phải. Dòng 2 là thông tin chính. Dòng 3 là số tiền (đậm) bên trái + một nút thao tác bên phải. Các thao tác còn lại đưa vào menu `⋮`.
- Có phân trang khi nhiều hơn 20 dòng. Đang tải thì hiện Skeleton 5 dòng, không làm mờ cả bảng.

### Tabs

- Dùng `Tabs` kiểu gạch chân cho chuyển nội dung trong trang, `Segmented` cho bộ lọc nhanh (Tất cả / Đang thuê / Trống). Số đếm đặt trong ngoặc: "Mới (3)".
- Trên điện thoại tab cuộn ngang được, tab đang chọn tự cuộn vào giữa.

### Modal / Bottom sheet

- **Máy tính:** `Modal` rộng 520 (form ngắn) hoặc 720 (form dài). Nút chính đặt ở góc phải dưới.
- **Điện thoại:** dùng `Drawer placement="bottom"` (bottom sheet) bo góc trên 14, có thanh kéo 36×4 ở trên, cao tối đa 90vh. Nút chính rộng hết chiều ngang, dính đáy.
- Hộp xác nhận nguy hiểm: tiêu đề nêu việc sẽ làm ("Gỡ bài 'Bàn học gỗ'?"), mô tả hậu quả, nút đỏ ghi rõ động từ ("Gỡ bài"), không ghi "OK".

### Toast (`message` / `notification`)

- `message.success` cho kết quả ngắn ("Đã lưu chỉ số"), hiện 3 giây, ở trên giữa.
- Lỗi cần đọc kỹ thì dùng `notification.error` (không tự tắt) hoặc `Alert` trong trang.
- Không dùng toast cho thông tin cần giữ lại. Những thông tin đó đưa vào trung tâm thông báo.

### Avatar

- Tròn. Kích thước 32 (danh sách, chat), 40 (header), 64 (hồ sơ).
- Không có ảnh thì hiện **chữ cái đầu của tên gọi**, tức từ cuối cùng (ví dụ "Nguyễn Thu Hà" → "H"), nền `primarySoft`, chữ `primarySoftText`. Không dùng icon người chung chung.
- Nhóm chat dùng icon `TeamOutlined` trên nền `accentSoft`.

### Empty state (`Empty`)

- Icon hoặc minh họa nhỏ (tối đa 96px) + tiêu đề nêu nội dung sẽ có ở đây + 1 câu giải thích + nút hành động nếu người dùng có thể làm gì đó.
- Không dùng minh họa lớn kiểu trang 404 cho danh sách trống.

### Skeleton loading

- Dùng `Skeleton` mô phỏng đúng hình dạng nội dung (thẻ thống kê, 5 hàng bảng, thẻ hóa đơn). Chỉ hiện sau 300ms để tránh nháy với mạng nhanh.
- Khi tải lại dữ liệu đã có thì giữ nội dung cũ và hiện spinner nhỏ ở góc, không làm mờ cả bảng.

### Thông báo lỗi

| Mức | Component | Ví dụ |
|---|---|---|
| Lỗi một ô | chữ dưới ô | "Số mới phải lớn hơn số cũ (12.210)" |
| Lỗi cả form / thao tác | `Alert type="error"` trên form | "Không lưu được. Kiểm tra kết nối rồi thử lại." |
| Lỗi tải trang | `Result status="warning"` + nút "Thử lại" | |
| Mất mạng | Thanh vàng dính trên cùng | "Mất kết nối. Đang thử lại…" |

### Thẻ hóa đơn (có QR) — `InvoiceCard`

Thứ tự từ trên xuống, theo thứ tự người thuê cần đọc:
1. Kỳ ("Hóa đơn tháng 11/2026") + badge trạng thái.
2. **Số tiền còn phải trả** theo cỡ `display`. Nếu đã trả một phần thì thêm dòng nhỏ "Đã trả 2.000.000đ / 4.501.000đ" kèm thanh tiến độ.
3. Hạn: "Hạn 15/12/2026". Nếu còn ≤ 3 ngày thì chữ màu `warning`, quá hạn thì `danger` kèm số ngày.
4. Nút chính **"Thanh toán"** mở bottom sheet gồm: QR (tối thiểu 220×220, nền **luôn trắng** kể cả ở chế độ tối, có viền trắng 16px để app ngân hàng quét được), tên ngân hàng, số tài khoản và **nội dung chuyển khoản**, mỗi mục có nút "Sao chép". Dưới cùng là nút "Lưu ảnh QR".
5. Phần chi tiết thu gọn (`Collapse`): từng khoản (Tiền phòng, Điện 135 kWh × 3.500đ…), căn phải, `tabular-nums`.

Trạng thái: Đã thanh toán thì ẩn nút và QR, hiện ✓ cùng ngày trả. Đã hủy thì làm mờ chữ và gạch ngang số tiền.

### Thẻ bài chợ — `ListingCard`

- Ảnh tỉ lệ 1:1, bo góc trên 14, nền `bgSubtle` khi chưa có ảnh (icon `PictureOutlined` màu `textCaption`).
- Badge đặt góc trên trái ảnh: **Pass đồ** (tím) hoặc trạng thái nếu khác "Đang bán".
- Giá: `bodyStrong` 17px. Nếu miễn phí thì ghi "Miễn phí" màu `accent`.
- Tiêu đề tối đa 2 dòng. Metadata (`caption`): danh mục · còn N · phòng người bán · hạn.
- Lưới 2 cột trên điện thoại (khoảng cách 12), 3–4 cột trên máy tính.
- Hết hàng / Hết hạn / Bị gỡ: ảnh chuyển xám (grayscale) cộng badge. **Không làm mờ chữ** vì mờ sẽ làm giảm tương phản.

### Bong bóng chat — `ChatBubble`

| | Của mình | Của người khác |
|---|---|---|
| Vị trí | Phải | Trái, có avatar 32 ở tin đầu nhóm |
| Nền / chữ | `primary` / `onPrimary` | `bgSubtle` / `text` |
| Bo góc | 16, góc dưới phải 4 | 16, góc dưới trái 4 |

- Rộng tối đa min(85%, 520px). Padding 8×12. Chữ 15px.
- Tin liên tiếp trong 2 phút gộp nhóm (khoảng cách 2px, chỉ tin cuối có giờ).
- Giờ dạng `caption` dưới bong bóng. Có trạng thái gửi: đang gửi (`ClockCircleOutlined`), lỗi (`ExclamationCircleOutlined` đỏ + "Gửi lại").
- Tin của quản lý trong nhóm chung có nhãn "Quản lý" (badge xanh nhạt) cạnh tên.
- Ô soạn tin dính đáy, cao ≥ 44, nút gửi chỉ có icon (có `aria-label="Gửi"`).

---

## 5. Icon

- **Bộ icon:** `@ant-design/icons`, chỉ dùng kiểu **Outlined**. Kiểu `Filled` chỉ dùng cho trạng thái trong badge lỗi/thành công và mục menu dưới đang chọn.
- **Kích thước:** 16 trong chữ và nút, 20 trong menu, 22 ở thanh điều hướng dưới, 24 tối đa cho icon trang trí trong thẻ thống kê.
- **Màu:** icon kế thừa màu chữ. Icon trang trí dùng `textSecondary`. Không tô màu icon chỉ để làm đẹp.
- **Một nghĩa, một icon** (bắt buộc thống nhất toàn app):

| Ý nghĩa | Icon |
|---|---|
| Trang chủ | `HomeOutlined` |
| Phòng | `ApartmentOutlined` (không dùng kính lúp) |
| Hóa đơn | `FileTextOutlined` |
| Thanh toán / QR | `QrcodeOutlined` |
| Lịch lấy xe | `CarOutlined` |
| Xe máy | `CarOutlined` |
| Yêu cầu hỗ trợ | `ToolOutlined` |
| Thông báo tòa | `NotificationOutlined` |
| Thông báo cá nhân | `BellOutlined` |
| Chợ | `ShopOutlined` |
| Tin nhắn | `MessageOutlined` |
| Hợp đồng / người thuê | `TeamOutlined` |
| Bảng giá | `DollarOutlined` |
| Cài đặt | `SettingOutlined` |
| Tìm kiếm | `SearchOutlined` (chỉ dùng cho tìm kiếm) |

- Icon không có chữ đi kèm thì phải có `aria-label`. Icon có chữ đi kèm thì đặt `aria-hidden`.

---

## 6. Quy tắc nội dung

### Giọng văn

- **Xưng "bạn"** với người thuê, gọi quản lý là "quản lý" hoặc "quản lý tòa". App không xưng "tôi" hay "chúng tôi".
- Ngắn gọn, rõ ràng, thân thiện nhưng không suồng sã. Không dùng "!" hay emoji trong thông báo hệ thống, không dùng "vui lòng" ở mọi chỗ (chỉ dùng khi thật sự yêu cầu người dùng làm việc gì).
- Viết hoa chữ đầu câu, không viết hoa từng chữ ("Tạo hóa đơn", không phải "Tạo Hóa Đơn").
- Nói đúng con số và mốc thời gian: "hạn 15/12", không nói "sắp đến hạn".

### Nút

- Động từ + đối tượng, 1–3 từ: "Thanh toán", "Lưu chỉ số", "Đăng bán", "Báo chuyển đi".
- Không dùng "OK", "Đồng ý", "Submit". Nút trong hộp xác nhận lặp lại đúng hành động: "Gỡ bài", "Kết thúc hợp đồng".

### Thông báo lỗi

Nói **chuyện gì xảy ra** rồi **cần làm gì**. Không đổ lỗi cho người dùng, không hiện mã lỗi kỹ thuật.

### Màn trống

Đây là lời mời, không phải lời xin lỗi. Hãy nói nội dung gì sẽ có ở đây và việc tiếp theo cần làm.

### 5 ví dụ

| Tình huống | ❌ Tránh | ✅ Dùng |
|---|---|---|
| Lỗi đăng nhập | "Lỗi 401: Unauthorized" | "Số điện thoại hoặc mật khẩu không đúng. Sau 5 lần sai, tài khoản tạm khóa 15 phút." |
| Mất mạng khi lưu | "Đã xảy ra lỗi!" | "Chưa lưu được vì mất kết nối. Dữ liệu vẫn còn, bấm Thử lại khi có mạng." |
| Danh sách hóa đơn trống | "Không có dữ liệu" | **Chưa có hóa đơn nào** · "Hóa đơn tháng sẽ hiện ở đây sau khi quản lý chốt số và phát hành, thường trước ngày 5." |
| Lịch xe sau 21:30 | "Không thể thao tác" | "Đã qua 21:30, lịch lấy xe ngày mai đã chốt. Cần đổi giờ, bạn nhắn quản lý nhé." |
| Đăng ký giờ lấy xe thành công | "Thao tác thành công!" | "Đã đặt 06:30 sáng mai cho xe 29B1-123.45" |

---

## 7. Design tokens

**Nguồn duy nhất:** [`frontend/src/theme.ts`](../frontend/src/theme.ts)

| Export | Nội dung |
|---|---|
| `palette` | Giá trị thô. Không dùng trong component |
| `semantic.light` / `semantic.dark` | Màu theo mục đích, cùng tên ở hai chế độ |
| `space`, `radius`, `typography`, `shadow`, `motion`, `breakpoints`, `touchTarget` | Token còn lại |
| `statusStyles` | Tông màu, kiểu nền, icon của badge trạng thái (dùng qua `StatusBadge`) |
| `buildTheme(mode)`, `lightTheme`, `darkTheme` | `ThemeConfig` cho `ConfigProvider` |
| `cssVariables(mode)`, `applyCssVariables(mode)` | CSS variables `--color-*`, `--space-*`, `--radius-*`, `--shadow-*`, `--font-family`, `--touch-target` |

**Trong TSX:**

```tsx
import { theme } from 'antd'
const { token } = theme.useToken()
<div style={{ color: token.colorTextSecondary, padding: token.paddingLG }} />
```

**Trong CSS** (`styles.css`):

```css
.stat-icon { background: var(--color-primary-soft); color: var(--color-primary-soft-text); }
```

**Badge:**

```tsx
import { StatusBadge, ToneBadge, UrgentBadge } from '../components/ui'
<StatusBadge kind="invoice" status={invoice.status} />
<ToneBadge tone="primary">Quản lý</ToneBadge>
```

### Chế độ tối (cách bật, làm ở bước sau)

1. Lưu lựa chọn `'light' | 'dark' | 'system'` trong `localStorage` (khóa `theme-mode`), mặc định là `'system'`.
2. Với `'system'`: theo dõi `matchMedia('(prefers-color-scheme: dark)')`.
3. Khi chế độ đổi: truyền `buildTheme(mode)` vào `ConfigProvider` và gọi `applyCssVariables(mode)`.
4. Thêm mục "Giao diện: Sáng / Tối / Theo máy" vào menu tài khoản (`AppLayout`).
5. QR thanh toán, ảnh hóa đơn khi in và bản in luôn dùng nền trắng.

---

## 8. Việc cần làm để áp dụng (theo thứ tự)

- [x] Token mới trong `theme.ts`, font Inter, CSS variables trong `styles.css`.
- [x] Bỏ mã màu ghi cứng trong `.tsx` (chỉ còn trong `theme.ts`; CSS chỉ còn nền trắng của QR và nền đen của video, có ghi chú lý do).
- [x] Bộ component dùng chung `src/components/ui` (StatusBadge, ToneBadge, EmptyState, StatCard, PageHeader, ResponsiveTable, ResponsiveModal, ClickableCard, MoneyInput, TimeSlotGrid, CopyButton, LoadError, OfflineBar); mọi Tag trạng thái đã thay bằng StatusBadge.
- [x] Gom bề rộng trang về `page` / `page--narrow` (căn trái).
- [x] Thanh điều hướng dưới cho người thuê; trang chủ người thuê thành bảng tóm tắt.
- [x] Bật chế độ tối (mục 7): `src/themeMode.tsx`, mục "Giao diện: Sáng / Tối / Theo máy" trong menu tài khoản.
- [ ] Tự host font Inter trước khi deploy.
