# Chuẩn hóa tính công F&B Attendance

Ngày 22/12/2026. Đã sửa ứng dụng và thử migration trên PostgreSQL trong bộ nhớ. Chưa áp dụng migration lên Supabase Cloud.

## Phạm vi và nguồn dữ liệu

Đối chiếu [kiểm toán nghiệp vụ](BUSINESS_RULES_AUDIT.md), [kiểm kê chức năng](../FUNCTIONAL_INVENTORY.md), mã sau rollback và các migration. Đã xác nhận không còn lựa chọn Ca phát sinh, hai RPC của tính năng này hoặc hai migration 202612220001 và 202612220002. UNASSIGNED, OVERTIME, bổ sung thiếu mốc, điều chỉnh và quyền duyệt cũ vẫn tồn tại.

1. Kỳ đã chốt lấy mốc hiệu lực, số phút và phiên bản từ timesheet_finalized_rows qua readFinalizedRows. Không tính lại các cột đã chốt. Không suy diễn phần trong và ngoài lịch nếu snapshot cũ không tách hai số này.
2. Kỳ mở dùng work_schedules và attendance_sessions làm bằng chứng. Ưu tiên điều chỉnh quản trị EFFECTIVE, tiếp đến đơn ADJUSTMENT đã duyệt mới nhất theo decided_at, sau đó mới dùng phiên gốc. LEAVE đã duyệt cho công bằng 0. Đơn chờ, từ chối và điều chỉnh thu hồi không tăng công. Các dòng ngoài lịch do loadTimesheetRange lọc APPROVED hoặc EFFECTIVE.
3. Sau khi cài migration, timesheet_live_credit tính trực tiếp từ dữ liệu mà người gọi được phép đọc. Ứng dụng lấy theo lô 80 mã ca, ưu tiên số phút SQL. Nếu mốc khác nhau giữa các truy vấn thì báo tải lại. Khi PostgREST trả PGRST202 vì thiếu RPC, ứng dụng tạm tính bằng TypeScript. Đối với dòng ngoài lịch và xung đột giữa nhiều dòng, ứng dụng khử trùng trong phạm vi tải. SQL kiểm tra xung đột trước khi chốt và so sánh tổng kỳ vọng trong giao dịch.
4. Ngày tính công là work_date của ca theo Asia/Ho_Chi_Minh. Đơn không gắn ca dùng work_date đã duyệt. Lịch sử mở rộng cửa sổ truy vấn một ngày mỗi phía, sau đó lọc đúng tháng làm việc. Nếu RLS ẩn lịch thì giữ phiên theo ngày vào tại Việt Nam.

## Công thức và các chỉ số

Trước đây buildTimesheet và correction_credit_minutes dùng toàn bộ cặp giờ hiệu lực trừ ra ngoài, nghỉ và các phần bị loại. Ví dụ ca 08:00–13:00, chấm 07:00–14:00 từng được tính 420 phút nếu cặp mốc hợp lệ. Kết quả mới là 300 phút thường, có mặt 420 phút, trước ca 60 phút, sau ca 60 phút và OT 0.

- Giờ lịch bằng thời lượng lịch trừ nghỉ, tối thiểu 0. Giờ vào và ra gốc giữ nguyên trong session. originalMinutes là thời lượng có mặt trước mọi khoản trừ. beforeMs và afterMs giữ phần thực tế ngoài lịch theo mili giây.
- Công thường lấy từ max(vào hiệu lực, bắt đầu lịch) đến min(ra hiệu lực, kết thúc lịch). Khoảng rỗng, đảo thứ tự hoặc thiếu mốc có công thường bằng 0. Tất cả phép giao dùng timestamp đầy đủ và khoảng nửa mở [đầu, cuối).
- Loại phần giao với TEMPORARY_LEAVE đã duyệt, OT đã duyệt và thời gian đã tính của cùng nhân viên. Giữ chính sách trừ break_minutes_snapshot theo xác nhận của chủ dự án. Trừ một lần, tối đa bằng công khả dụng. Không có mốc bắt đầu và kết thúc nghỉ để tính giao chính xác.
- Phần ngoài lịch của phiên trực tiếp chỉ để đối chiếu. Theo lựa chọn của chủ dự án, phần vượt của cặp đã duyệt được giữ ở outsideApprovedMinutes, tính bằng công hợp lệ của cả cặp trừ công trong lịch sau các khoản loại trừ. Điều chỉnh quản trị CORRECTION tách phần trong lịch vào adjustedMinutes và phần vượt vào supplementalMinutes. Đơn bổ sung giữ số phút được duyệt ở supplementalMinutes. Các cột nguồn có thể mô tả cùng số phút, không cộng chúng lần nữa.
- Tổng bằng công trong lịch cộng phần vượt được duyệt và OT hợp lệ. UNASSIGNED độc lập lấy phần chưa tính. OT trùng cùng phiên được ưu tiên, không tự chuyển giờ dư thành OT. B07 được kiểm tra ở cả bước rà soát và chốt. Các xung đột khác giữa nguồn công còn giao nhau tiếp tục chặn chốt.
- Giữ timestamp và tính giao trước khi quy đổi. Không làm tròn mốc hay làm tròn theo bội 5, 15, 30 phút. Cột công và snapshot hiện lưu phút nguyên, chỉ lấy phút trọn sau khi cộng khoảng hợp lệ từng dòng. 299 phút 59,999 giây vẫn là 299 phút. Excel lưu giá trị phút chia 60 và hiển thị hai chữ số thập phân.
- Đi muộn và về sớm dùng cờ phiên với bằng chứng trực tiếp, dùng mốc hiệu lực khi điều chỉnh. Số phút là chênh lệch không âm với lịch khi có cờ tương ứng. Giữ nguyên cơ chế miễn trễ khi phân loại phiên trực tiếp.

## Cửa sổ chấm công và trạng thái

Theo checkInWindow, attendanceAvailability, private.attendance_policy_versions v1 và private.attendance_submit trong 202612150002.

| Điều kiện | Giới hạn giữ nguyên |
|---|---|
| Vào sớm | Tối đa 15 phút trước ca |
| Vào muộn | Tối đa 60 phút sau bắt đầu và phải trước lúc kết thúc ca. Sau 5 phút mới gắn LATE_IN |
| Ra muộn | Tối đa 120 phút sau kết thúc theo chính sách v1. Dùng checkout_deadline_at của từng phiên. Đúng hạn vẫn cho ra |

Chưa chấm công khi chưa có mốc và ca chưa hết. Có vào, chưa ra và còn hạn là đang làm việc. Đủ cặp tăng dần là hoàn tất. Chỉ có ra là thiếu vào. Quá hạn phiên hoặc có MISSING_CHECKOUT sau khi ca kết thúc là thiếu ra. Hết ca không có cả hai mốc là thiếu cả hai. Nghỉ đã duyệt và mốc đảo thứ tự được phân biệt. B04 đã dùng đồng hồ của màn hình cho phiên OPEN quá hạn, không cần chờ tác vụ DB.

Số phiên đếm session. Ca hoàn tất đếm ca có lịch có cặp hiệu lực hợp lệ. Ca có công đếm ca có lịch có tổng dương. Công rời không làm tăng số ca được phân lịch. Một cặp hợp lệ nằm hẳn ngoài lịch có thể hoàn tất với 0 phút thường.

## Mã đã thay đổi và công thức đã hợp nhất

| Tệp | Hàm hoặc thành phần |
|---|---|
| src/phase5/timesheet.ts | intersect, availablePeriods, splitCredit, periodCreditMinutes, buildTimesheet, previewCorrection, attendanceState, effectiveAttendanceTiming, summarizeTimesheet |
| src/phase5/service.ts | loadTimesheetRange lấy kết quả SQL và xử lý máy chủ chưa có RPC |
| src/hrm/HomeScreen.tsx, ManagementScheduleSummary.tsx | Month và tổng quan quản lý dùng summarizeTimesheet thay cho các bộ đếm riêng |
| src/hrm/attendanceWeek.ts, AttendanceOverview.tsx | attendanceBlock dùng trạng thái chung, lịch sử cặp gốc giới hạn theo lịch |
| src/phase4/history.ts, historyService.ts, AttendanceHistoryScreen.tsx | AttendanceRow, listAttendanceHistory, History, HistorySummary và HistoryCard phân biệt bằng chứng, ngày công và kết quả hiệu lực |
| src/phase5/ShiftDetailsScreen.tsx, AttendanceCorrectionPanel.tsx | Chi tiết và AttendanceCorrectionForm dùng hàm chung cho khoản trừ và xem trước |
| src/phase5/TimesheetScreen.tsx, TimesheetDashboard.tsx | TimesheetEntry nhận đồng hồ của kỳ, hiển thị thời lượng theo nguồn trong bố cục hiện có |
| src/phase5/TimesheetClosingToolbar.tsx, attendanceWorkbook.ts | Tổng xem trước khi chốt và summarize của Excel dùng summarizeTimesheet, bỏ phép cộng và đếm thiếu độc lập |
| supabase/migrations/202612220003_attendance_credit.sql | Migration mới, chỉ thử cục bộ |
| tests/attendance-credit.test.ts, tests/sql/attendance-credit.local.sql | Ca biên, đối chiếu SQL và Excel, phân quyền, chốt |
| tests/attendance-week.test.ts, phase3c-ui.test.ts, phase4-history.test.ts, phase4c.contract.test.ts, phase5-timesheet.test.ts | Cập nhật nhãn thiếu cả hai, dữ liệu Dashboard, giao năm, danh sách migration và tách công điều chỉnh |

Các hàm liên quan đã rà soát. resolveDashboardAttendance kiểm tra cửa sổ và cảnh báo. summarizeAttendance thống kê phiên. SupplementalAttendanceScreen hiển thị thời lượng đề nghị. readFinalizedRows, readClosingReview và setTimesheetClosed đọc hoặc chuyển kết quả. AI Service xác minh, Cloudflare Worker chuyển tiếp yêu cầu, không tìm thấy công thức tính công tại hai dịch vụ này.

### SQL và RPC

- Migration 202612090001 và 202612090002 quản lý employee_supplemental_request_create, guard_supplemental_overlap và chọn lịch. employee_request_decide giữ luồng duyệt.
- Migration 202612090005 có private.correction_regular, correction_period_conflicts, correction_credit_minutes, correction_total, public.attendance_correction_apply và attendance_correction_revoke. Giữ công thức riêng cho dòng không gắn ca và OT độc lập. correction_total dùng phép tách mới cho ca có lịch.
- Migration 202612090006 có private.timesheet_inputs, timesheet_issues, timesheet_zero_state, public.timesheet_review, timesheet_confirm_zero và timesheet_set_closed. Việc chốt ghi snapshot mới theo phiên bản, giữ khóa và so tổng trước khi hoàn tất.
- Migration mới thêm public.attendance_credit_parts và public.timesheet_live_credit chạy với quyền người gọi, cùng private.timesheet_ranges nội bộ. Thay thân private.correction_total, private.timesheet_inputs, private.timesheet_issues và public.timesheet_set_closed. Dùng multirange loại phần OT khỏi công thường, kiểm tra giao và lưu phạm vi tính công. Không sửa migration cũ, policy, quyền trên bảng hoặc bằng chứng. Không chạy chuyển đổi dữ liệu.

## Kết quả kiểm thử

Ca 08:00–13:00 không nghỉ. Các cặp sau là dữ liệu thử công thức, không đi qua kiểm tra cửa sổ. SQL dùng cùng độ lệch trên ca 5 giờ qua đêm.

| Vào | Ra | Phút mong đợi và thực tế | TypeScript / SQL |
|---|---|---:|---|
|07:00|13:00|300|Đạt / Đạt|
|07:00|14:00|300|Đạt / Đạt|
|07:00|12:00|240|Đạt / Đạt|
|07:30|13:00|300|Đạt / Đạt|
|08:00|13:00|300|Đạt / Đạt|
|08:00|14:00|300|Đạt / Đạt|
|08:30|13:00|270|Đạt / Đạt|
|08:30|14:00|270|Đạt / Đạt|
|08:30|12:30|240|Đạt / Đạt|
|09:00|12:00|180|Đạt / Đạt|

| Tình huống | Kết quả đạt |
|---|---|
| 22:00–03:00 ngày 31/12 sang 01/01 | 300 phút, thuộc 31/12. Lọc lịch sử đúng khi vào lệch qua mốc năm |
| Nghỉ 30 hoặc 350 phút trong ca 300 phút | 270 hoặc 0 phút |
| Hai ca giao nhau và hai đơn rời lặp | 600 phút cho hợp 08:00–18:00, 2 phiên, 2 ca hoàn tất, 2 ca có công |
| Ra trước vào hoặc hoàn toàn ngoài khung | 0 phút |
| Thiếu vào, thiếu ra, thiếu cả hai | Mỗi trường hợp 0 phút thường, trạng thái riêng |
| Đang làm, đúng hạn, quá hạn 1 ms | Chưa thiếu, chưa thiếu, thiếu ra đúng 1 lần |
| Chờ duyệt hoặc từ chối | Giữ 180 phút gốc |
| Hai đơn cùng cặp đã duyệt 07:00–14:00 | 420 phút, gồm 120 phút ngoài lịch, OT 0 |
| Điều chỉnh quản trị vượt 15 phút | 330 phút trong lịch và 15 phút bổ sung, tổng 345 |
| OT 12:00–14:00 trùng ca kết thúc 13:00 | 240 phút thường và 120 phút OT, tổng 360 |
| Điều chỉnh và OT giao nhau | Xem trước 210 phút ngoài OT, tổng 330. Trễ 30, sớm 30 |
| Nguồn ưu tiên | RPC 260 thay tạm tính 300, snapshot 200 thay RPC |
| Chốt SQL qua tháng | 300 phút thường và 60 OT, snapshot 360, giữ nguyên giờ ra. Manager không đọc được ca chi nhánh khác |
| Mở và chốt lại | Phiên bản đầu 330, phiên bản sau 300, lịch sử và bằng chứng gốc còn nguyên |
| Dashboard, bảng tháng, tuần, Excel | Cặp 07:00–14:00 cho 300 phút. Đọc lại XLSX tuần và tháng, P6 và R5 đều bằng 5 giờ |

TypeScript và ESLint đạt. Jest 453 đạt trong 45 suite, 33 test tích hợp thuộc 6 suite bỏ qua theo cấu hình. AI Service 117 đạt. Cloudflare Worker 4 đạt. PGlite 0.6.4 chạy 31 migration, auth và storage giả lập. Ba kịch bản timesheet-closing.local.sql, attendance-corrections.local.sql và attendance-credit.local.sql đều đạt.

## Đối chiếu và giới hạn còn lại

- Dashboard Employee, bảng tháng và hiệu quả làm việc dùng cùng loadTimesheet và summarizeTimesheet. Manager tổng hợp theo chi nhánh, ngày và bộ phận. Lịch sử chỉ liệt kê các phiên và dòng công có bằng chứng hoặc quyết định, không tự tạo phiên cho ca vắng. Tuần, chi tiết và Excel lấy cùng dòng công. Đối chiếu bằng mã, test hàm, test UI giả lập và đọc lại XLSX. Chưa thao tác thủ công trên thiết bị hoặc PostgREST thật.
- Không tự động ghi lại lịch sử. Kỳ chưa chốt, kể cả kỳ cũ đang mở, có thể hiện số phút khác sau khi tải lại. Nếu quản trị viên chủ động mở và chốt lại, phiên bản mới sẽ dùng công thức mới. Snapshot đã lưu không đổi.
- Chờ xác nhận riêng trước mọi bước áp dụng migration lên môi trường dùng chung. Cloud vẫn dùng SQL cũ. Trước khi cài đồng bộ, có thể bị chặn chốt do lệch tổng hoặc B07. Không bỏ qua đối soát và không chốt kỳ có chênh lệch.
- Cần kiểm tra staging với tài khoản thật theo quyền, hiệu năng kỳ lớn, phiên đồng thời và xung đột ngoài phạm vi tải. TypeScript chỉ khử trùng dữ liệu đã được trả về. SQL kiểm tra thêm ba ngày quanh kỳ và các chi nhánh khi chốt. Khi dữ liệu ẩn do RLS, không cố suy diễn dữ liệu ngoài quyền.
- Không có thời điểm nghỉ thực tế hoặc cột lưu công lẻ dưới phút trong snapshot hiện tại. Muốn trả công chính xác tới giây cần xác nhận thay đổi hợp đồng dữ liệu riêng.
