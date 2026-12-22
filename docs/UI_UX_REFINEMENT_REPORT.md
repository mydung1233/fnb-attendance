# Báo cáo cải tiến UI/UX — F&B Attendance Web & Mobile

Ngày thực hiện: 22/12/2026.

Phạm vi: Tối ưu giao diện và sửa lỗi responsive cho 6 màn hình chính theo phong cách HRM tối giản, hiện đại (tham khảo iPOS HRM), giữ nguyên toàn bộ kiến trúc Clean Code, theme màu xanh teal (`#0F766E` / `#134E4A`), phân quyền RBAC, công thức tính công, API/RPC/SQL, camera/GPS/Face Verification/Liveness Detection và các kiểm thử tích hợp hiện có.

## 1. Điều tra nút bánh răng nổi trên Mobile

- Đã quét toàn bộ mã nguồn trong `src/` và `app/` tìm các từ khóa `cog`, `gear`, `wrench`, `build-outline`, `bug-outline`, `construct-outline`, `debug`, `devtools`, `overlay`, `position: 'absolute'`, `fab`, `floating`.
- Kết quả: **Không có component hoặc nút bánh răng nổi nào do ứng dụng F&B Attendance render.**
- Nút bánh răng nổi trên thiết bị Mobile (thể hiện cả ở ảnh `Screenshot_1797851881.png` ngay trên màn hình mặc định *Welcome to Expo*) là **nút Dev Tools mặc định của Expo Go / môi trường phát triển**, không xuất hiện trong bản build production độc lập. Vì vậy không cần di chuyển hay ẩn bằng code ứng dụng.

## 2. Các vấn đề đã sửa theo từng màn hình

### 2.1. Yêu cầu bổ sung chấm công (`SupplementalAttendanceScreen.tsx`, `RequestPicker.tsx`, `RequestFields.tsx`, `shiftRequest.styles.ts`)
- **Sửa lỗi iOS Time Picker tràn màn hình & khoảng trắng lớn:** Trước đây `DateTimePicker` (`display="spinner"`) được render inline bên trong cột hẹp (`flex: 1`) của `PeriodField`, khiến wheel picker bị tràn và tạo khoảng trống dọc lớn. Đã chuyển picker trên iOS sang **`Modal` bottom sheet** riêng có backdrop, `SafeAreaView edges={['bottom']}`, **nút Hủy** (bỏ thay đổi tạm `draft`) và **nút Xong** (lưu giá trị). Android giữ `display="default"` (dialog hệ thống có Hủy/OK). Web giữ `<input type="date|time">` với chiều cao đồng bộ `46px`.
- **Sửa lỗi lệch hàng Ngày vào / Giờ vào & Ngày ra / Giờ ra:** Chuẩn hóa nhãn (`lineHeight: 18`), chiều cao ô nhập (`minHeight: 46`), `alignItems: 'flex-start'`, icon đồng bộ Ionicons (`calendar-outline`, `time-outline`, `chevron-down/up`).
- **Tự chuyển 1 cột trên màn hình nhỏ:** `PeriodField` tự chuyển sang `periodStack` (`flexDirection: 'column'`) khi `width < 360` (tối ưu cho `320px`).
- **Sửa lỗi footer che nội dung:** Đặt footer chứa nút `Gửi yêu cầu` ngoài `ScrollView` trong bố cục flex column (`KeyboardAvoidingView`), bọc bằng `SafeAreaView edges={['bottom']}`, đảm bảo luôn cố định cuối màn hình mà không che nội dung khi cuộn.
- **Thiết kế gọn gàng hơn:** Header rút gọn còn **Bổ sung chấm công**; gộp ngày làm việc (`DD/MM/YYYY`), chi nhánh, tên ca và giờ ca (hiển thị `(+1 ngày)` nếu qua đêm) vào một summary card duy nhất; hiển thị **Thời lượng đề xuất** kèm ghi chú phân biệt rõ chưa phải giờ công chính thức.

### 2.2. Trung tâm yêu cầu (`RequestsScreen.tsx`, `RequestDashboard.tsx`)
- **Thu gọn phần đầu trang** và chuyển nút **Làm mới** thành icon `refresh-outline` nhỏ trên header.
- **Gộp 2 nút tạo yêu cầu thành 1 nút `Tạo yêu cầu`** (chỉ hiển thị cho `EMPLOYEE`/`MANAGER`): mở bottom sheet/modal với 2 luồng hiện có (`Tạo yêu cầu từ ca làm` → `/my-schedule` và `Yêu cầu bổ sung chấm công` → `/supplemental-attendance`).
- **Bộ lọc đúng quyền:** Ẩn ô tìm kiếm tên/mã nhân viên đối với `EMPLOYEE`; ẩn bộ lọc chi nhánh khi người dùng không có quyền duyệt và chỉ có `<= 1` chi nhánh. `ADMIN` và `MANAGER` giữ đầy đủ bộ lọc.
- **Loại bỏ thống kê trùng lặp trên Mobile:** Chỉ hiển thị hàng thẻ KPI gọn trên desktop (`>= 980px`). Trên Mobile chỉ hiển thị dải **tab cuộn ngang**: `Tất cả`, `Chờ duyệt`, `Đã duyệt`, `Từ chối`.
- **Danh sách compact:** Mỗi item chỉ hiển thị loại yêu cầu, nhân viên (nếu cần), chi nhánh, thời gian gửi (`HH:mm · DD/MM/YYYY`), thông tin ca ngắn và badge trạng thái; không hiển thị toàn bộ nội dung lý do trên danh sách. Nhấn item để mở chi tiết. Desktop giữ bảng dữ liệu `RequestTable` gọn hơn (`minHeight: 54`).

### 2.3. Chi tiết yêu cầu Web & Mobile (`RequestDetailContent.tsx`, `RequestsScreen.tsx`)
- **Header gọn:** Gồm tiêu đề `Chi tiết yêu cầu`, badge trạng thái và icon làm mới nhỏ (bỏ nút `Làm mới` kéo dài toàn chiều rộng).
- **Thông tin rõ ràng:** Tách thẻ nhân viên & chi nhánh, thẻ thông tin yêu cầu (loại yêu cầu, ngày gửi `HH:mm · DD/MM/YYYY`, ngày làm việc `DD/MM/YYYY`, ca làm việc), thẻ lý do & ảnh đính kèm, thẻ kết quả xử lý (nếu đã quyết định).
- **Đối chiếu giờ chấm công:** Bảng so sánh 3 cột (`Nội dung | Giờ vào | Giờ ra`) với `Giờ theo lịch`, `Giờ gốc`, `Giờ đề xuất`. Tự động hiển thị đầy đủ ngày (`HH:mm · DD/MM/YYYY`) khi giờ vào và giờ ra khác ngày hoặc khác ngày làm việc. Hiển thị **Thời lượng đề xuất** kèm ghi chú phân biệt với giờ công được duyệt.
- **Khu vực xử lý tách biệt:** Textarea `Ghi chú xử lý` rộng (`minHeight: 88`), nút `Xem chi tiết ca`, nút `Từ chối` (viền đỏ outline), nút `Phê duyệt` (màu teal `#0F766E`). Desktop rộng (`>= 900px` web) chia **2 cột** (thông tin bên trái, xử lý bên phải); Mobile 1 cột.
- **Giữ nguyên RBAC:** Nhân viên chỉ xem thông tin/trạng thái; người không có quyền không thấy các nút phê duyệt. Đồng nghiệp đổi ca vẫn có nút `Đồng ý`/`Từ chối` đúng luồng cũ.

### 2.4. Lịch sử chấm công (`AttendanceHistoryScreen.tsx`, `attendanceHistory.styles.ts`)
- **Bỏ card lớn chọn tháng:** Thay nút `Tháng trước`/`Tháng sau` bằng 2 icon mũi tên (`chevron-back`, `chevron-forward`) hai bên tiêu đề `Tháng MM/YYYY`, kèm dòng phụ hiển thị phạm vi và tổng số phiên chấm công.
- **Chuyển nút làm mới lên header** dạng icon `refresh-outline`.
- **Gộp 6 chỉ số thống kê vào 1 khu vực compact** (`Ca hoàn tất`, `Ca có công`, `Đang mở`, `Thiếu ra`, `Vào muộn`, `Ra sớm`; số phiên chấm công hiển thị gọn trên dòng phụ tiêu đề tháng để không mất dữ liệu): Mobile dùng lưới **3 cột × 2 hàng** (chuyển 2 cột ở `< 340px`), Web rộng (`>= 768px`) dùng **1 hàng ngang 6 cột**. Không thay đổi công thức thống kê.
- **Gộp bộ lọc vào thanh công cụ** (thu gọn mặc định trên Mobile để đẩy danh sách lịch sử chấm công lên ngay màn hình đầu tiên; giữ mở inline trên Web `>= 768px`).
- **Danh sách compact:** Hiển thị ngày (`DD/MM/YYYY`), tên ca, chi nhánh (và tên nhân viên cho quản lý), trạng thái, giờ vào → giờ ra (`HH:mm`, thêm ngày khi qua đêm) và nhãn `Vào muộn`/`Ra sớm`. Chi tiết phút công (`CreditSummary`) có thể mở rộng từng item ngay trên card. Sửa hiển thị `work_date` ở item công bổ sung từ `YYYY-MM-DD` sang `DD/MM/YYYY`.

### 2.5. Màn hình chấm công khuôn mặt (`AttendanceScreen.tsx`, `attendanceCamera.styles.ts`)
- **Tối ưu tỷ lệ camera Mobile:** `Math.round(Math.min(Math.max(240, height * 0.39), 380))` giúp cả khung camera, thông tin ca, GPS, nội dung đồng ý và nút xác nhận hiển thị cân đối hơn, giảm khoảng trắng thừa.
- **Nút đóng** nằm gọn trong `SafeAreaView edges={['top', 'bottom']}` với vùng chạm `42×42`.
- **Card ca làm việc compact:** Tên ca, giờ ca (`HH:mm – HH:mm (+1 ngày)`), ngày (`DD/MM/YYYY`) và chi nhánh gọn trong một card; chỉ hiển thị mũi tên dropdown khi có nhiều hơn 1 ca.
- **GPS & nút bản đồ:** Hiển thị rõ trạng thái trong/ngoài phạm vi, khoảng cách và độ chính xác (từ `flow.gpsStatus` hiện có), đổi màu trạng thái trực quan (xanh lá/vàng/đỏ) và nút chip **Bản đồ** nhỏ gọn bên phải.
- **Không thay đổi** `FaceCamera`, `CameraPreview`, `useAttendanceCapture`, GPS validation, Face Verification, Liveness Detection hoặc AI Service. Giữ đầy đủ nội dung đồng ý camera/khuôn mặt/GPS và nút xác nhận chấm công.

### 2.6. Dashboard nhân viên (`HomeScreen.tsx`, `DashboardAttendanceCard.tsx`, `dashboardAttendance.styles.ts`)
- **Giảm chiều cao greeting card** (Mobile `minHeight: 74`, Desktop `minHeight: 88`), giữ lời chào theo giờ, avatar thật/fallback, thông tin mã NV, chi nhánh, bộ phận.
- **Phân biệt rõ ca hôm nay / ca qua đêm / ca sắp tới ngày tiếp theo:**
  - Ca hôm nay: `Ca làm hôm nay` / `Ca của bạn hôm nay`.
  - Ca từ hôm qua qua nửa đêm vẫn đang mở hoặc kết thúc hôm nay: `Ca qua đêm · DD/MM/YYYY`.
  - Ca sắp tới ngày mai: `Ca sắp tới · Ngày mai (DD/MM/YYYY)` (hoặc `Ca sắp tới · DD/MM/YYYY`).
  - Giờ ca qua đêm hiển thị thêm ngày kết thúc: `HH:mm – HH:mm (+1 ngày · DD/MM)`.
  - Mục `Ca làm tiếp theo` gắn nhãn `Hôm nay` / `Ngày mai` rõ ràng cùng `DD/MM/YYYY`.
- **Thu gọn** card ca làm việc, cảnh báo thiếu chấm công (đưa tên ca + ngày + loại thiếu + nút bổ sung gọn trên 2 dòng) và 4 tác vụ nhanh (`Lịch làm`, `Yêu cầu`, `Giờ công`, `Bảng tin`). Giữ nguyên thống kê giờ công tháng + progress bar và bảng tin mới nhất.

## 3. Phân tích nhất quán số ca hoàn tất: Dashboard vs Lịch sử chấm công

Không thay đổi công thức tính toán trong đợt UI này. Qua rà soát mã nguồn (`HomeScreen.tsx`, `AttendanceHistoryScreen.tsx`, `historyService.ts`, `timesheet.ts`):

- Cả **Dashboard** (`Month`) và **Lịch sử chấm công** (`HistorySummary`) đều dùng chung hàm `summarizeTimesheet(rows, now).complete`, tức đếm các dòng có `row.assignment && attendanceState(row, now) === 'COMPLETED'`.
- Tuy nhiên, số hiển thị **có thể lệch** trong 4 tình huống sau:
  1. **Khi đang bật bộ lọc trên Lịch sử chấm công:** `HistorySummary` tính lại trên tập con đã lọc (`selected` + `supplemental`), trong khi Dashboard luôn tính toàn tháng cá nhân.
  2. **Ca có phiên `attendance_sessions` nhưng mất/ẩn `assignment` (do RLS hoặc trạng thái lịch thay đổi):** `HistoryCard` vẫn hiện phiên trực tiếp (`COMPLETED`), nhưng `creditBySchedule.get(item.schedule_id)` trả về `undefined` nên `totals.complete` không đếm ca đó.
  3. **Ca bổ sung ngoài lịch (`UNASSIGNED`):** Có `assignment === undefined`, vẫn xuất hiện trong danh sách Lịch sử nhưng không tăng `complete` ở cả hai màn hình (theo đúng quy tắc nghiệp vụ đã chuẩn hóa).
  4. **Độ trễ đồng hồ cục bộ:** Dashboard lấy `Date.now()` một lần khi tải `Month`, còn Lịch sử chấm công dùng `useScheduleClock()`. Trong trường hợp hiếm quanh ranh giới chuyển trạng thái, có thể lệch ngắn hạn trước khi tải lại.

## 4. Danh sách file đã thay đổi

- `src/phase5/RequestPicker.tsx`
- `src/phase5/RequestFields.tsx`
- `src/phase5/SupplementalAttendanceScreen.tsx`
- `src/phase5/RequestsScreen.tsx`
- `src/phase5/RequestDashboard.tsx`
- `src/phase5/RequestDetailContent.tsx`
- `src/styles/shiftRequest.styles.ts`
- `src/phase4/AttendanceHistoryScreen.tsx`
- `src/styles/attendanceHistory.styles.ts`
- `src/phase4/AttendanceScreen.tsx`
- `src/styles/attendanceCamera.styles.ts`
- `src/hrm/HomeScreen.tsx`
- `src/hrm/DashboardAttendanceCard.tsx`
- `src/styles/dashboardAttendance.styles.ts`
- `src/components/scheduling/ScheduleHeader.tsx`
- `tests/phase4-history-ui.test.ts` (bổ sung mock `@/src/hrm/UI` cho icon trong `AttendanceHistoryScreen`)
- `tests/phase5-shift-workflow.test.ts` (cập nhật 3 assertion nhãn nút `Duyệt` → `Phê duyệt` cho trang Chi tiết yêu cầu; giữ nguyên `Duyệt` ở `ShiftDetailsScreen`)
- `docs/UI_UX_REFINEMENT_REPORT.md` (báo cáo này)

Không sửa `supabase/migrations/`, RPC, RLS, `.env.local`, `package.json`, `package-lock.json`, `ai-service/` hay `cloudflare/`. Không thực hiện commit/push/pull Git.

## 5. Kết quả kiểm thử kỹ thuật

| Hạng mục | Lệnh | Kết quả |
| --- | --- | --- |
| TypeScript | `npm run typecheck` | **Đạt** (`EXIT=0`, 0 lỗi) |
| ESLint | `npx eslint src app tests/phase4-history-ui.test.ts tests/phase5-shift-workflow.test.ts` | **Đạt** (`EXIT=0`, 0 lỗi; lưu ý `npm run lint` qua `expo lint` bị sandbox chặn ghi telemetry `~/.expo/state.json`) |
| Jest (toàn bộ suite) | `npm test` + chạy lại 2 suite sau sửa | **Đạt** (`45/45` active suite, `453/453` test; `6` suite tích hợp/`33` test bỏ qua theo cấu hình) |
| Expo Web export | `expo export --platform web` (tạm vào `.expo/ui-check-web`) | **Đạt** (`EXIT=0`, 40 web bundles, 1135 modules) |
| Android bundle | `expo export --platform android` (tạm vào `.expo/ui-check-android`) | **Đạt** (`EXIT=0`, Hermes bytecode 5.9 MB, 1537 modules) |
| iOS bundle | `expo export --platform ios` (tạm vào `.expo/ui-check-ios`) | **Đạt** (`EXIT=0`, Hermes bytecode 5.9 MB, 1533 modules) |

## 6. Rà soát responsive theo breakpoint (kiểm tra ở mức mã & stylesheet)

| Chiều rộng | Bổ sung chấm công | Trung tâm yêu cầu | Chi tiết yêu cầu | Lịch sử chấm công | Chấm công khuôn mặt | Dashboard NV |
| --- | --- | --- | --- | --- | --- | --- |
| `320px` | `PeriodField` tự chuyển 1 cột (`< 360px`), padding 16px, không tràn ngang | Tab trạng thái cuộn ngang, header dùng `numberOfLines={1}` | 1 cột, bảng so sánh chia tỷ lệ flex | Lưới thống kê tự chuyển 2 cột (`< 340px`), bộ lọc thu gọn | Camera min 240px, panel compact, nút đóng góc trên phải trong Safe Area | Greeting gọn, `flexShrink: 1` tránh tràn, 4 tác vụ nhanh chia đều |
| `375px` | 2 cột Ngày/Giờ cân đối (`minHeight: 46`), footer sticky tách biệt | Compact list, không nhân đôi KPI, nút `Tạo yêu cầu` gọn | 1 cột, nút `Phê duyệt`/`Từ chối` rõ ràng | Lưới thống kê 3×2 gọn, item đầu tiên hiện ngay | Camera 39% chiều cao (240–380px), GPS chip `Bản đồ` gọn | Card ca hôm nay & cảnh báo thiếu công thu gọn |
| `390px` | Đạt (như `375px`) | Đạt | Đạt | Đạt | Đạt | Đạt |
| `430px` | Đạt | Đạt | Đạt | Đạt | Đạt | Đạt |
| `768px` | Căn giữa `maxWidth: 640` | Bảng dữ liệu Web (`>= 768px`), toolbar inline | 1 cột gọn (chuyển 2 cột từ `900px`) | Thống kê 1 hàng 6 cột (`>= 768px` web), toolbar inline | Bố cục mobile rộng (chuyển 2 cột từ `850px`) | 2 cột tiện ích (`useContentWidth() >= 720`) |
| `1024px` | Căn giữa `maxWidth: 640` | Desktop layout (`>= 980px`), có hàng KPI compact + bảng | 2 cột (`>= 900px` web): thông tin trái, xử lý phải | Desktop header + 1 hàng 6 chỉ số + toolbar inline | 2 cột ngang (`>= 850px` web): camera trái, panel phải | 2 cột đầy đủ + sidebar |
| `1440px` | Căn giữa `maxWidth: 640` | Căn giữa `maxWidth: 1240` | Căn giữa `maxWidth: 1140`, 2 cột thoáng | Căn giữa `maxWidth: 1180` | 2 cột căn giữa `maxWidth` | Căn giữa `maxWidth: 1080` |

## 7. Các hạng mục chưa xác minh trên thiết bị thật

- **iOS thiết bị thật / Simulator:** Tương tác cuộn thực tế của `DateTimePicker` spinner trong `Modal` bottom sheet, màu sắc/độ tương phản wheel ở Dark/Light mode hệ thống, Safe Area tai thỏ / Dynamic Island / home indicator, và hành vi `KeyboardAvoidingView`.
- **Android thiết bị thật / Emulator:** Dialog native chọn ngày/giờ (`display="default"`), nút Back phần cứng đóng modal/bottom sheet, hành vi bàn phím che ô `Lý do` trên màn hình nhỏ.
- **Chấm công khuôn mặt trực tiếp:** Xem trước camera thật, chuyển động khung mặt, cập nhật GPS trực tiếp (`Trong phạm vi` / `Ngoài phạm vi`, độ chính xác `±m`) và mở modal bản đồ chi nhánh.
- **Trực quan trên trình duyệt tại 7 viewport thực tế (`320` → `1440px`):** Cần mở ứng dụng với dữ liệu Supabase thật để nghiệm thu mắt thường độ thoáng, tương phản, hover/focus, overflow văn bản dài và luồng điều hướng End-to-End của cả 3 vai trò (`ADMIN`, `MANAGER`, `EMPLOYEE`).
