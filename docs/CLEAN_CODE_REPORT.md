# F&B Attendance · Báo cáo refactor ngày 21/12/2026

## Kết quả

Đã tách trách nhiệm truy vấn Dashboard, RPC xóa mẫu khuôn mặt, điều hướng yêu cầu và tổng hợp bảng công. Đã gom phần định dạng ngày, điều kiện desktop và nút công cụ. Thêm 6 test hồi quy. Không thay đổi route, schema, migration, quyền, hợp đồng API, dependency hay cấu hình môi trường.

Đánh giá dựa trên kiểm kê mã hiện có và đối chiếu theo luồng trong app, src, Supabase, AI, Cloudflare, tests và tài liệu. Phạm vi sửa tập trung vào các vị trí có thể giữ nguyên hành vi. Chưa kiểm toán từng dòng hoặc xác nhận cấu hình dịch vụ đang chạy. Trước khi sửa có 72 mục Git chưa commit, gồm 53 mục đã sửa và 19 mục chưa theo dõi. Danh sách bên dưới chỉ ghi phần công việc đợt này. Một số số dòng và liên kết hàm trong FUNCTIONAL_INVENTORY.md có thể đã dịch chuyển.

| Ưu tiên | Trước | Sau |
|---|---|---|
| P0 | SessionProvider, kiểm tra profile, RLS, RPC, tính công và sinh trắc học liên quan nhiều tầng | Giữ nguyên các điều kiện và trình tự. Chỉ chuyển vị trí gọi RPC xóa mẫu |
| P1 | Hai component Dashboard tự truy vấn shift_tasks | dashboardTasks.ts giữ riêng truy vấn cá nhân và quản lý vì bộ lọc, giới hạn và phân trang khác nhau |
| P1 | BusinessScreen.tsx khoảng 640 dòng, chứa cả hai màn hình và phép cộng dồn | Còn 20 dòng điều phối. RequestsScreen 458 dòng, TimesheetScreen 157 dòng. summarizeTimesheet nhận danh sách đã lọc và thời điểm từ useScheduleClock |
| P2 | 25 biểu thức đảo định dạng ngày hoặc tháng | Một formatCalendarDate, giữ số 0 đầu và không chuyển múi giờ |
| P2 | Điều kiện desktop Web lặp lại | 9 tệp dùng isDesktopWeb với ngưỡng 980px cũ. Các ngưỡng phụ thuộc bảng vẫn riêng |
| P2 | Thông báo và Dashboard cần import giao diện bảng công để dùng nút icon | ToolIcon dùng lại Icon, theme và StyleSheet, giữ nguyên kích thước, hover, trạng thái disabled và nhãn trợ năng |

## Tệp trong phạm vi thay đổi

Đường dẫn tương đối từ gốc. Mỗi tên trong cột tệp ghép với thư mục cùng hàng.

| Thư mục | Tệp | Thay đổi |
|---|---|---|
| src/hrm | dashboardTasks.ts | Mới. loadPersonalTasks, loadTasksBySchedule và kiểu PendingTask dựa trên ShiftTask |
| src/hrm | HomeScreen.tsx, ManagementScheduleSummary.tsx | Gọi service mới, dùng helper hiển thị và nút dùng chung khi phù hợp |
| src/phase4 | FaceEnrollmentScreen.tsx, enrollmentService.ts | Tách deleteMyEnrollment, giữ xử lý lỗi ở nơi gọi |
| src/phase5 | BusinessScreen.tsx, timesheet.ts | Bảo toàn ProtectedScreen, khóa theo tài khoản, tham số route và export Timesheet. Tách tổng hợp, giữ công thức Excel riêng |
| src/phase5 | RequestsScreen.tsx, TimesheetScreen.tsx | Mới. Giữ state, bộ lọc, modal, useFocusedScheduleData, useSchedulingMutation và luồng xuất báo cáo |
| src/components/scheduling | ToolIcon.tsx | Mới. Tách nút khỏi TimesheetDashboard |
| src/components/scheduling | WeekPicker.tsx | Dùng định dạng ngày chung cho nhãn |
| src/phase3 | dates.ts | Thêm formatCalendarDate |
| src/styles | workspace.styles.ts | Dùng lại desktopMinWidth trong isDesktopWeb |
| src/hrm | AppShell.tsx, DashboardUI.tsx, TaskCenter.tsx | Điều kiện desktop |
| src/hrm | AssignmentScreen.tsx, DashboardAttendanceCard.tsx, EmployeeDetailScreen.tsx | Định dạng ngày, giữ giá trị thiếu ngày bắt đầu |
| src/hrm | PersonalProfile.tsx, AttendanceOverview.tsx | Ngày và desktop |
| src/newsfeed | NewsFeedScreen.tsx | Ngày đăng và header desktop |
| src/notifications | NotificationCenter.tsx | Ngày và ToolIcon |
| src/phase4 | AttendanceHistoryScreen.tsx, AttendanceScreen.tsx | Chỉ đổi cách gọi hàm hiển thị ngày |
| src/phase5 | RequestDetailContent.tsx, RequestFields.tsx, ShiftDetailsScreen.tsx, TimesheetClosingToolbar.tsx, TimesheetDashboard.tsx, attendanceWorkbook.ts | Dùng helper ngày, giữ export displayRequestDate. ShiftDetails dùng helper desktop. TimesheetDashboard dùng ToolIcon mới |
| tests | dashboard-tasks.test.ts, timesheet-summary.test.ts | Mới. Phân trang, chia lô, danh sách rỗng, lỗi truy vấn, ngày và tháng, mốc kết thúc ca qua đêm |
| docs | CLEAN_CODE_REPORT.md | Báo cáo mới |

Không di chuyển hoặc xóa tệp nguồn. Đã dọn thư mục tạm do đợt kiểm tra này tạo. Không sửa test cũ.

## Rà soát kiến trúc và phần giữ nguyên

- Expo Router có 34 tệp route và _layout, đều có default export. Giữ lớp route mỏng. app/requests.tsx, app/request-details/[id].tsx, app/timesheet.tsx và app/notifications.tsx vẫn gọi BusinessScreen. AttendanceOverview tiếp tục dùng Timesheet nhúng.
- src/auth/SessionProvider.tsx hủy subscription. src/phase3/hooks.ts có dọn timer, listener và kiểm soát phản hồi cũ theo sequence. Giữ loading, empty, error và refresh hiện có. Service công việc chuyển lỗi cho hook. Không gộp hai truy vấn khác nghĩa, không thêm cache. Không còn lệnh supabase.from hoặc supabase.rpc trực tiếp trong TSX của src theo tìm kiếm tĩnh.
- Nhân sự, chi nhánh, bộ phận, mẫu ca và lịch phụ thuộc quyền và phạm vi chi nhánh. Giữ kiểm tra UI, Edge Functions và SQL riêng. Không hợp nhất validation giữa client và server. Bổ sung, điều chỉnh, chốt công và Excel có nguồn giờ khác nhau nên chỉ dùng chung phần trình bày.
- Đối chiếu 29 migration và 6 Edge Functions gồm admin-create-employee, admin-reset-password, admin-map-tiles, admin-places-proxy, attendance-verify và shift-reminder-dispatch. Không xóa các định nghĩa SQL cũ lặp tên qua nhiều phiên bản. Giữ private.attendance_submit và biometric_private.attendance_mvp_finish trong 202612150002_phase4_practical_gps_policy.sql cùng luồng GPS, camera, đối chiếu 1:1 và liveness.
- Không thấy console.log, @ts-ignore, mẫu khóa riêng PEM, sb_secret_ hoặc chuỗi JWT dài theo mẫu quét tĩnh trong app, src và supabase/functions. Đây là kiểm tra giới hạn. Không đọc giá trị bí mật. TypeScript ứng dụng không bao phủ Deno Edge Functions.
- npm ls --depth=0 --omit=optional đạt. Không có thư mục assets ở gốc. Không thấy tham chiếu trực tiếp tới @types/leaflet, expo-font, expo-linking, expo-status-bar, react-native-reanimated, react-native-screens và react-native-worklets trong tập app, src, scripts, tests, app.json. Cần kiểm tra peer dependency, plugin, kiểu và autolinking trước khi cân nhắc bỏ. Giữ các tệp nền tảng, route động, demo và script chưa chứng minh được là thừa.

## Kiểm tra

| Kiểm tra | Kết quả |
|---|---|
| Trước sửa | npm run typecheck và npm run lint đạt. Jest 420 đạt, 33 bỏ qua |
| Nhóm service | TypeScript, lint và 65 test đạt |
| Nhóm màn hình | Lần đầu thiếu đối tượng gọi reduce và thừa hai import. Đã sửa, chạy lại TypeScript, lint và 76 test đạt |
| Nhóm hiển thị | tsc --noEmit --noUnusedLocals --noUnusedParameters, lint và 420 test cũ đạt |
| Cuối đợt | npm run typecheck và npm run lint đạt. npm test -- --silent đạt 426 test trong 44 suite. 33 test thuộc 6 suite tích hợp Supabase bỏ qua theo cấu hình |
| Cloudflare | node --test cloudflare/attendance-ingress/worker.test.mjs đạt 4/4 |
| AI | pytest ban đầu 107 đạt, 10 lỗi thiết lập thư mục tạm. Chạy lại với TMPDIR riêng đạt 117/117 |
| Expo | expo export --platform all --max-workers 2 thành công. Có index.html, bundle Web và Hermes cho iOS, Android. Không tạo APK, AAB hoặc IPA |
| Git | git diff --check -- src đạt trên tệp đã theo dõi, có cảnh báo LF/CRLF |

## Rủi ro và việc tiếp theo

Chưa xác nhận lỗi nghiệp vụ hay lỗ hổng mới qua kiểm tra cục bộ. Các điểm dưới đây cần xác minh trước khi thay đổi.

1. **P0 · NOT VERIFIED** — Supabase thật, SQL integration, RLS, Edge Functions và điều hướng tương tác với ba tài khoản. Trên môi trường thử riêng, kiểm tra Admin quản lý và chốt kỳ, Manager xem đúng chi nhánh và lịch sử sau điều chuyển, Employee chỉ thao tác trên dữ liệu được phép. Đối chiếu work_schedules và attendance_session_read khi Manager đổi chi nhánh. Kiểm tra phạm vi đọc bucket avatars và ảnh cũ nếu xóa Storage thất bại.
2. **P0 · NOT VERIFIED** — Trình duyệt thực, Android và iOS thật. So sánh giao diện desktop hai phía mốc 980px, mở chi tiết yêu cầu bằng liên kết, quay lại, đổi tài khoản, xem bảng công nhúng và xuất Excel. Kiểm tra camera, GPS, đăng ký và xóa mẫu, chấm công, thông báo khi đóng ứng dụng. Bundle thành công chưa xác nhận các luồng này.
3. **P1** — loadPersonalTasks vẫn giới hạn 100 việc mỗi lô 80 lịch. Kiểm tra trường hợp vượt giới hạn. Đối chiếu listShiftNotifications trong src/notifications/service.ts khi mất mạng hoặc có hơn 100 bản ghi. src/notifications/inbox.ts lưu trạng thái đọc bằng AsyncStorage theo uid nên cần thử trên hai thiết bị. Chưa thay đổi phân trang, đồng bộ hoặc push.
4. **P2** — AttendanceOverview, RequestsScreen và AssignmentScreen còn lớn. Bổ sung kiểm thử tương tác modal, phân quyền, trạng thái đang gửi và lỗi trước khi tách tiếp. Cập nhật liên kết kiểm kê sau khi ổn định cấu trúc.
