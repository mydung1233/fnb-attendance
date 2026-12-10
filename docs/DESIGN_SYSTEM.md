# F&B Attendance — Hệ thống thiết kế (Design System)

Hệ thống giao diện được chuẩn hóa theo phương pháp **UI/UX Pro Max** cho sản phẩm **Chấm công & Giao ca F&B** trên **Web, Android và iOS** (React Native + Expo Router).

## 1. Định hướng phong cách

- **Operational Minimalism & Flat Hierarchy:** Giao diện ưu tiên độ rõ nét, khả năng quét thông tin nhanh trong môi trường vận hành quán ăn / quán cà phê bận rộn, hạn chế trang trí thừa và hiệu ứng gây nhiễu.
- **Nhất quán đa nền tảng:** Toàn bộ màu sắc, bo góc, khoảng cách và đổ bóng được quản lý tập trung tại [theme.ts](../src/styles/theme.ts) (`theme` và `workspaceColors`), áp dụng đồng bộ cho StyleSheet trên Mobile và CSS/WebView trên Web.
- **Trợ năng & Tương tác chạm:** Tuân thủ tương phản WCAG AA/AAA (`>= 4.5:1` cho văn bản thường), kích thước vùng chạm tối thiểu `>= 44–48px`, trạng thái `pressed`/`hover`/`focus` rõ ràng, kết hợp icon Ionicons đồng nhất với nhãn văn bản (không dùng màu sắc đơn lẻ để truyền đạt trạng thái).

## 2. Bảng màu chuẩn (Color Tokens)

### Màu thương hiệu & hành động
| Token | Mã Hex | Vai trò & Ngữ cảnh sử dụng |
| --- | --- | --- |
| `navy` | `#0F4C46` | Deep Pine Teal — thanh điều hướng trên cùng (Web), tiêu đề chính, icon thương hiệu, hero ca sáng |
| `action` | `#0F766E` | Operational Teal — nút hành động chính (Primary CTA), tab đang chọn, thẻ **Check-in**, switch/checkbox kích hoạt |
| `actionHover` | `#0D645D` | Trạng thái hover/nhấn của nút chính |
| `lightBlue` | `#E6F4F1` | Soft Mint-Teal — nền tab đang chọn, icon tile, bảng tiêu đề, ô ngày hôm nay |
| `primaryBorder` | `#B7DFD8` | Viền nhấn nhẹ cho card/thẻ ca đang chọn |
| `accent` | `#C24E1A` | Warm Terracotta — thẻ **Check-out** (phân biệt trực quan với Check-in), badge thông báo chưa đọc |
| `accentSoft` | `#FFF1E6` | Nền nhẹ cho cảnh báo điểm danh bất thường, bài ghim quan trọng, danh mục sự kiện |
| `accentText` | `#8C360E` | Văn bản tương phản cao trên `accentSoft` |

### Màu trung tính (Warm-Neutral Slate)
| Token | Mã Hex | Vai trò |
| --- | --- | --- |
| `ink` | `#152422` | Văn bản chính (độ tương phản ~15.6:1 trên nền trắng) |
| `muted` | `#526663` | Văn bản phụ, nhãn mô tả (~5.9:1 trên nền trắng) |
| `placeholder` | `#6F827F` | Placeholder ô nhập liệu |
| `background` | `#F5F7F6` | Nền tổng thể ấm dịu, giảm chói mắt khi dùng lâu |
| `surfaceSubtle` | `#EDF2F0` | Nền ô tiêu đề bảng, khu vực read-only, trạng thái chưa đến giờ |
| `white` | `#FFFFFF` | Nền thẻ (card), ô nhập liệu, thanh tab |
| `border` | `#D7E2DF` | Đường viền card, bảng, thanh phân cách |
| `borderStrong` | `#B7C8C4` | Viền input, nút phụ, khung thêm mới nét đứt |

### Màu trạng thái vận hành (Traffic-Light Statuses)
| Nhóm | Token nền | Token chữ / chính | Ngữ nghĩa F&B |
| --- | --- | --- | --- |
| **Đúng giờ / Hoàn thành / Đã duyệt** | `successSoft` (`#DFF5E8`) | `success` (`#157A4A`) / `successText` (`#115836`) | Check-in đúng giờ, kỳ công đã chốt, chi nhánh hoạt động |
| **Cảnh báo / Xin nghỉ / Chờ chốt** | `warningSoft` (`#FEF3C7`) | `warning` (`#9A4D08`) / `warningText` (`#7C3B06`) | Ca thiếu chấm công, đã xin nghỉ, kỳ công chưa chốt |
| **Lỗi / Thiếu công** | `dangerSoft` (`#FEE2E2`) | `danger` (`#B91C1C`) / `dangerText` (`#991B1B`) | Quên chấm công, lỗi xác thực, hành động hủy |
| **Chờ duyệt / Thông tin** | `infoSoft` (`#DFF2F7`) | `info` (`#0E5A6D`) | Yêu cầu bổ sung chờ phê duyệt |
| **Hero theo khung giờ** | `heroMorning` (`#0F4C46`), `heroAfternoon` (`#8E4419`), `heroNight` (`#172A3A`) | `white` / `headerSubtleText` (`#CFEAE5`) | Phản ánh nhịp ca sáng / chiều / tối trên Trang chủ |

## 3. Khoảng cách, Bo góc & Đổ bóng

- **Spacing (`theme.spacing`):** `xs: 6`, `sm: 10`, `md: 16`, `lg: 22`, `xl: 30` (bám theo nhịp 4/8dp).
- **Radius (`theme.radius`):** `small: 10`, `medium: 14`, `large: 20`, `pill: 999`.
- **Shadow (`theme.shadow`):** `card` (đổ bóng nhẹ `rgba(15, 76, 70, 0.06)` cho card thường) và `elevated` (đổ bóng sâu hơn cho Auth card, Hero, thẻ CTA Check-in/Check-out).

## 4. Quy ước khi thêm màn hình mới

1. Luôn import token từ `@/src/styles/theme` (`theme`, `workspaceColors`); **không hardcode mã hex** trực tiếp trong component hoặc file `.styles.ts` mới.
2. Mọi nút bấm (`Pressable`) đều dùng style theo trạng thái `({ pressed }) => [...]` và đặt `minHeight >= 44`.
3. Mọi `TextInput` đều có `accessibilityLabel`, nhãn hiển thị rõ ràng và `placeholderTextColor={theme.colors.placeholder}`.
4. Tách style ra thư mục `src/styles/`, giữ `app/` chỉ chứa route mỏng.
