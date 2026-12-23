# Rà soát nghiệp vụ FNB Attendance

Ngày 23/12/2026 · Đọc mã tại thư mục làm việc, kể cả thay đổi chưa commit và migration đến `202612220008_attendance_settings.sql`. Đã đối chiếu `FUNCTIONAL_INVENTORY.md` và `docs/BUSINESS_RULES_AUDIT.md`. Đây là kết quả phân tích tĩnh. Chưa chạy ứng dụng, test, SQL hay kiểm tra Cloud. Các kết quả dưới đây giả định áp dụng đủ migration theo thứ tự.

**Hai tình huống cần xử lý trước khi demo** là duyệt cho vào sau khi cửa chấm công đã đóng và xếp ca trước ngày nhân viên bắt đầu làm. Ngoài ra, cùng giờ vào 08:05 có thể bị đánh dấu muộn sau khi bổ sung giờ ra.

✅ Đã hợp lý · ⚠️ Có thể cải thiện hoặc cần thống nhất quy định · ❌ Sai logic hoặc thiếu xử lý giữa các luồng hiện có · ❓ Chưa đủ dữ liệu xác minh. Ưu tiên với mục ✅ là mức quan trọng khi kiểm thử lại.

Trong cột nguồn, sáu chữ số cuối của mã migration chỉ tệp tương ứng trong `supabase/migrations/` (ví dụ 220008 là `202612220008_attendance_settings.sql`). Đường dẫn TS/TSX tính từ `src/`. **T** là `phase5/timesheet.ts` với các hàm `buildTimesheet`, `attendanceState`, `effectiveAttendanceTiming`, `summarizeTimesheet`. **G** là 220008 `private.attendance_submit` và `phase4/checkIn.ts` với `checkInWindow`, `attendanceAvailability`. **C** là 220003 `attendance_credit_parts`, `timesheet_live_credit`, `timesheet_inputs`.

## 1. Ca 08:00–13:00 theo mặc định

Giờ Việt Nam, đúng giây 00, không nghỉ giữa ca, không có đơn hay điều chỉnh, nhân viên đủ điều kiện và xác minh thành công. Mỗi dòng là một ca độc lập. Mốc tính là lúc máy chủ xử lý thành công, không phải lúc mở camera. Nguồn G, C, T và `phase4/attendanceSettings.ts` (`defaults`).

|Vào, ra cố định 13:00|Kết quả vào|Phút công|
|---|---|---:|
|07:00|Từ chối, chưa mở cửa|0 nếu không vào lại|
|07:45|EARLY_IN, đúng biên mở|300|
|08:00|ON_TIME|300|
|08:05|ON_TIME, hết dung sai|295|
|08:06|LATE_IN, thống kê muộn 6 phút|294|
|09:00|LATE_IN, đúng hạn cuối|240|
|09:01|Từ chối, quá hạn|0 nếu không có bổ sung|

|Ra, đã vào 08:00|Kết quả ra|Phút công|
|---|---|---:|
|12:00|EARLY_OUT, sớm 60 phút|240|
|12:55|EARLY_OUT, sớm 5 phút|295|
|13:00|ON_TIME|300|
|14:00|LATE_OUT, không tự cộng làm thêm|300|
|15:00|LATE_OUT, đúng hạn cuối|300|
|15:01|Từ chối nếu phiên vẫn mở, thiếu giờ ra|0 chờ xử lý|

**Điểm thay đổi so với audit cũ.** Với phiên gốc, 220003 lấy giao giữa thời gian hiện diện và lịch. Vì vậy không dùng lại kết luận G02, G07, G15 của audit cũ về tự cộng giờ ngoài ca. Hệ thống loại thời gian ra ngoài và phần làm thêm đã tách riêng, lấy phần nguyên số phút, trừ nghỉ cố định và chặn dưới ở 0. Cặp giờ được duyệt có thể tính phần ngoài lịch. Làm thêm được duyệt được cộng riêng, không cộng hai lần cùng khoảng trên một ca.

|Chức năng · ưu tiên|Logic hiện tại|Ví dụ → kết quả hiện tại|Đề xuất|Nguồn|
|---|---|---|---|---|
|✅ Giờ bù · Cao|Dung sai chỉ đổi nhãn. Phiên gốc không tự bù ngoài lịch|09:00–14:00 → 240 phút, muộn 60. 08:06–12:55 → 289 phút, muộn 6 và sớm 5, không trừ phạt thêm|Giữ, hiển thị riêng phút hiện diện và phút tính công|G, C, T|
|⚠️ Biên thời gian · Trung bình|So sánh đến phần lẻ giây, phút công lấy sàn|08:05:01–13:00 → muộn, 294 phút. Bắt đầu xác minh 09:00 nhưng nộp sau đó có thể bị từ chối|Hiện thời gian còn lại và nói rõ phải hoàn tất trước hạn|G, C, T|
|⚠️ Nghỉ giữa ca · Trung bình|Trừ toàn bộ nghỉ theo mẫu dù làm một phần ca|Nghỉ 30 phút, vào 08:00 ra 10:00 → 90 phút dù có thể chưa nghỉ|Xác nhận quy ước trừ cố định, hiển thị khoản trừ khi duyệt|C, T.splitCredit|
|✅ Thiếu giờ · Cao|Phải có phiên vào mới được ra. Thiếu cặp không tự sinh giờ|Chỉ vào 08:00 → 13:01 còn được ra, sau 15:00 thiếu ra. Không vào mà bấm ra → NO_OPEN_SESSION. Không có cả hai từ 13:00 → MISSING_BOTH, đếm vắng. Dữ liệu chỉ có giờ ra → MISSING_IN. Các ca này 0 phút nếu chưa bổ sung|Giữ tách trạng thái, rà soát trước khi xác nhận 0 công. Thiếu cả hai chưa chứng minh nhân viên thực sự vắng|G, T, 220003 timesheet_issues|
|✅ Ngày hiệu lực · Cao|Admin chỉ lưu từ ngày mai. Máy chủ chọn theo thời điểm sớm nhất giữa đầu ca, giờ vào và hiện tại, ghim phiên bản và hạn ra khi vào|Ca 22:00–06:00 vào tối nay, ngày mai giảm hạn ra xuống 30 phút → vẫn được ra đến 08:00 theo cấu hình cũ. Ca 00:00 vào 23:50 cũng lấy quy định ngày trước|Giữ phiên bản, giải thích trường hợp vào trước nửa đêm|220008 attendance_settings_save, attendance_limits_at, G, phase4/attendanceSettings.ts limitsFor|
|❌ Dung sai sau bổ sung · Cao|T dùng dung sai 0 khi có điều chỉnh và phiên bản 1 hoặc thiếu cấu hình. Phiên gốc dùng nhãn máy chủ|Vào 08:05 đúng giờ, quên ra, bổ sung đến 13:00 giữ nguyên giờ vào → 295 phút nhưng bị tính đi muộn 5 phút. Phiên bản mới cùng thông số 5 phút lại không muộn|Giữ nhãn gốc cho đầu giờ không đổi. Nếu cần bảo toàn dữ liệu lịch sử, phân biệt bằng mốc chuyển đổi thực tế thay vì áp cho mọi dòng phiên bản 1|T dòng 234–248, G, phase5/service.ts loadTimesheetRange|

## 2. Tài khoản, nhân sự và phân ca

|Chức năng · ưu tiên|Logic hiện tại|Ví dụ → kết quả hiện tại|Đề xuất|Nguồn|
|---|---|---|---|---|
|✅ Đăng nhập · Cao|SessionProvider tải hồ sơ theo UID, kiểm tra ID và vai trò, loại phản hồi cũ. Điều hướng đợi phiên và hồ sơ|Đổi tài khoản khi đang tải hồ sơ hoặc thiếu profile → luồng tải không chấp nhận hồ sơ sai UID. Admin không thuộc nhóm tự chấm công, Manager và Employee cần ca của mình|Giữ kiểm tra khi khôi phục phiên. Duy trì kiểm tra ID ở nơi tải vì isAuthenticated chỉ kiểm tra sự hiện diện và lỗi|auth/SessionProvider.tsx loadProfile, auth/authState.ts getAuthRoute, G|
|✅ Phạm vi quản lý · Cao|Admin quản lý chung. Quyền lập lịch Manager phụ thuộc nhân viên, phân công hiện hành và chi nhánh hoạt động. RLS lịch và RPC kiểm tra phạm vi|Manager chỉ quản lý A chọn B → RPC tạo ca B từ chối. Quyền xem lịch cá nhân khác quyền quản lý|Giữ kiểm tra phía SQL cả sau khi lấy khóa|020002 phase3_can_manage_branch, chính sách work_schedules, 110001 phase3_work_schedule_create_checked|
|❓ Quyền khi nghỉ việc · Cao|Hồ sơ đăng nhập và trạng thái employees tách biệt. G chặn nhân viên ngừng hoạt động|Nhân viên còn phiên khi bị ngừng hoạt động → không thể chấm công. Chưa chứng minh phiên Auth bị thu hồi hay mọi màn hình cũ mất quyền ngay|Kiểm tra riêng đọc danh bạ, lịch, báo cáo, bài viết và Export bằng phiên cũ, kể cả Manager chuyển A sang B. Chưa kết luận rò dữ liệu|auth/SessionProvider.tsx, 010004 danh bạ, 020002, 090007, G|
|❌ Ngày nhận việc · Cao|RPC tạo ca kiểm tra phân công hiện tại nhưng hàm kiểm tra đối tượng chưa so ngày nhận việc với ngày ca. G so ngày nhận việc với ngày thực tế|Đã phân công A, bắt đầu ngày 10, lập ca tương lai ngày 9 → có thể lưu qua RPC nhưng vào ca bị EMPLOYEE_NOT_STARTED, cuối ca có thể bị thống kê vắng|Kiểm tra start_date ở hàm chung cho tạo, đổi và phân hàng loạt. Tách quy tắc vào sớm qua nửa đêm|020002 phase3_validate_schedule_target, 110001 phase3_work_schedule_create_checked, G|
|⚠️ Điều chuyển, ngừng hoạt động · Cao|Điều chuyển kết thúc phân công cũ. Vào cần phân công hiện tại, ra dùng phân công gốc nhưng vẫn kiểm tra nhân viên và chi nhánh hoạt động|Ca A chưa vào sau khi chuyển B → không đủ phân công A. Đã vào A rồi khóa nhân viên hoặc A → không thể tự ra. Chỉ chuyển đơn vị thì riêng bước kiểm tra phân công khi ra không chặn|Trước khi lưu, liệt kê phiên mở và ca tương lai cần bàn giao. Giữ lịch sử theo chi nhánh gốc|020002 branch_assignments, 080002 departments, G, phase4/checkInService.ts readCheckInScreen|
|✅ Mẫu ca và trùng lịch · Cao|Lưu bản sao thông tin mẫu, kiểm tra phiên bản, chống giao khoảng theo nhân viên với đầu đóng cuối mở|22:00–06:00 → 480 phút trước nghỉ, thuộc work_date ngày bắt đầu kể cả qua tháng. 08–13 và 12–16 bị chặn kể cả khác cơ sở. 08–13 và 13–17 hoặc 14–18 được phép nếu đủ điều kiện|Giữ, cộng từng ca. Với ca liền nhau phải ra ca trước rồi mới vào ca sau vì chỉ một phiên mở|020002 phase3_schedule_times, work_schedules, 110001, G, C|
|✅ Sửa lịch · Cao|Trigger bảo vệ lịch đã có phiên. Mẫu thay đổi không tự ghi lại giờ trong lịch cũ|Vào sớm 07:50, quản lý sửa hoặc hủy 07:55 → bị chặn dù chưa 08:00|Giữ, xử lý sai giờ qua điều chỉnh có lịch sử|040001 attendance_protect_schedule, 080001 weekly_cell_assignments, 090005 attendance_correction_apply|
|✅ Lịch rảnh · Trung bình|Tuần bắt đầu thứ Hai, chỉ lưu tuần sau, mặc định khóa Chủ nhật 12:00 giờ Việt Nam. Kiểm tra lại kỳ trước khi ghi. Cấu hình mới từ tuần đăng ký tiếp theo|Đăng ký tuần này hoặc đúng 12:00 Chủ nhật → từ chối. 11:59 còn trong hạn nếu hoàn tất kịp và ca hợp lệ|Giữ thời gian máy chủ, tải lại nếu để màn hình mở qua hạn|220004, 220005 phase3_availability_period, phase3_save_shift_availability, phase3/availability.ts|
|⚠️ Lịch rảnh và lịch chính thức · Trung bình|Ma trận hiển thị đăng ký theo ngày và mẫu. RPC tạo ca không bắt buộc có đăng ký|Chưa đánh dấu rảnh thứ Hai → vẫn có thể được xếp nếu đủ điều kiện khác. Không đăng ký chưa chắc là bận|Coi là thông tin tham khảo, cảnh báo nhẹ khi xếp ngoài đăng ký nếu cửa hàng cần|components/scheduling/WeeklyShiftMatrix.tsx, 110001, 220004|

## 3. Khuôn mặt, GPS và giao dịch

|Chức năng · ưu tiên|Logic hiện tại|Ví dụ → kết quả hiện tại|Đề xuất|Nguồn|
|---|---|---|---|---|
|✅ Chống trùng, xét duyệt · Cao|AI so mẫu với tài khoản khác gồm cả mẫu đang chờ, kiểm tra lại khi duyệt. Một yêu cầu chờ mỗi nhân viên. Admin quyết định|A đang chờ, B dùng cùng mặt → nếu đạt ngưỡng trùng thì trả duplicate_face. Chưa có mẫu được duyệt không thể hoàn tất xác minh 1:1|Giữ cả hai lần kiểm tra, không cam kết phát hiện tuyệt đối|220006, 220007 active_enrollment_templates, submit_face_enrollment, ai-service/app/enrollment.py dòng 247–343, liveness_context|
|⚠️ Reset · Trung bình|RPC tự xóa theo UID, tăng revision, chặn khi đang chờ. Admin xét duyệt là luồng riêng|Nhân viên tự xóa mẫu đã duyệt → phải đăng ký và được duyệt lại. Đang chờ → không thể tự reset. Chưa thấy RPC Admin reset hộ trong 220007|Hiện rõ hậu quả trước khi xóa, nhất là khi còn phiên mở. Chỉ thêm reset hộ nếu có yêu cầu|220007 delete_my_face_enrollment, phase4/FaceEnrollmentScreen.tsx|
|✅ GPS, khuôn mặt và chuyển động · Cao|Luồng MVP yêu cầu thử thách đã xác minh gắn người, ca, hành động và phiên bản. SQL cần đủ GPS, FACE_1_TO_1, LIVENESS còn hạn. Sai số GPS ≤200 m và khoảng cách ≤ bán kính|Cách 51 m, bán kính 50 m → từ chối dù sai số 10 m. Chỉ so khớp một ảnh trả liveness_verified=false, chưa đủ chấm công|Giữ kiểm tra máy chủ. Phân biệt /attendance-mvp với /attendance-finalize đang trả 503 ở luồng xem trước|phase4/useAttendanceCapture.ts, phase4/enrollmentService.ts, ai-service/app/enrollment.py complete_liveness, submit_mvp_attendance, G dòng 236–258|
|❓ Web và Mobile · Cao|Dùng chung điều kiện và dịch vụ nhưng quyền camera, lấy vị trí và tải ảnh khác theo nền tảng. GPS do thiết bị cung cấp|Hai máy cùng cửa hàng có thể trả sai số khác nhau. Chưa đo tỷ lệ nhận sai, từ chối nhầm, độ trễ sát hạn hay hành vi khi gửi đồng thời cùng mặt|Thử cùng ca, cùng tài khoản trên web và điện thoại, hai tài khoản gửi đồng thời, kiểm tra số mẫu thực sự được duyệt|phase4/FaceCamera.tsx, phase4/useAttendanceCapture.ts, ai-service/app/face_service.py, ai-service/app/enrollment.py|
|✅ Gửi chấm công lặp · Cao|SQL lưu khóa yêu cầu, kiểm tra trạng thái phiên, thử thách chỉ dùng một lần|Bấm vào lần hai với yêu cầu mới → ALREADY_CHECKED_IN nếu lần trước đã thành công. Ra lần hai → ALREADY_CHECKED_OUT. Gửi lại qua AI có thể bị chặn trước SQL|Giữ, khi mất phản hồi tải lại phiên trước khi cho thao tác tiếp|G, ai-service/app/enrollment.py submit_mvp_attendance|

## 4. Đơn từ và điều chỉnh

|Chức năng · ưu tiên|Logic hiện tại|Ví dụ → kết quả hiện tại|Đề xuất|Nguồn|
|---|---|---|---|---|
|❌ Đi muộn được duyệt · Cao|Đơn LATE cho chọn giờ trong ca, khi gửi phải trước ca, khi duyệt phải trước cuối ca. G không đọc giờ đã duyệt|Xin vào 09:15, được duyệt trước 08:00 → 09:15 vẫn bị CHECK_IN_WINDOW. Xin 08:30 rồi vào 08:30 → có nhãn đã duyệt nhưng vẫn tính muộn 30 phút và 270 phút công nếu ra 13:00|Trước mắt giới hạn giờ xin theo cửa vào và báo rõ đơn chỉ giải trình. Nếu cho phép vượt hạn, áp dụng ngoại lệ cho chính ca ở cả G và giao diện|070004 employee_request_validate_window, 100001 employee_request_decide, G, T|
|⚠️ Về sớm, ra ngoài · Trung bình|EARLY thêm nhãn, không tự cộng thời gian. TEMPORARY_LEAVE loại khoảng đã duyệt giao với giờ làm|Về 12:30 có phép → 270 phút, vẫn ghi sớm 30. Làm đủ ca, ra ngoài 10:00–10:30 → 270 phút nếu không nghỉ khác|Tách số lần có phép khi đánh giá, giữ thời gian thực. Xác nhận quy tắc nếu ra ngoài trùng nghỉ cố định|070004, 100001, C, T|
|⚠️ Nghỉ ca · Trung bình|LEAVE duyệt hủy ca gốc, báo cáo giữ dòng nghỉ, không tính vắng hay phút làm. Đơn gắn ID lịch|Nghỉ ca sáng được duyệt → 0 phút, vẫn có thể được xếp ca mới nếu thỏa điều kiện, không mặc nhiên nghỉ cả ngày|Giữ nghỉ theo ca, cảnh báo khi xếp lại cùng khoảng đã duyệt|100001 employee_request_decide, phase5/service.ts creditedLeave, C, T|
|✅ Đổi, thay, đổi mẫu · Cao|EXCHANGE cần ca đối ứng, REPLACEMENT cần người thay, kiểm tra cùng chi nhánh và bộ phận theo luồng đối tác. RESCHEDULE đổi mẫu của mình. Kiểm tra phiên bản lịch|B đồng ý đổi với A → đơn vẫn chờ quản lý. Từ chối → kết thúc. Lịch thay đổi trước quyết định → kiểm tra lại, không tự áp đơn cũ|Giữ hai bước và kiểm tra trùng giờ khi tạo lịch thay thế|100001 employee_shift_request_create, employee_request_decide, 070004, phase5/requestPolicy.ts|
|✅ Bổ sung và sửa công · Cao|Ưu tiên điều chỉnh quản lý còn hiệu lực, tiếp đến ADJUSTMENT duyệt, rồi phiên gốc. Có luồng thiếu vào, thiếu ra, thiếu cả hai, sửa cặp, ngoài lịch và làm thêm|Quên ra, bổ sung 08–13 được duyệt → 300 phút, giữ chứng cứ gốc. Làm không có lịch 14–16 được duyệt riêng → 120 phút. OT 13–14 duyệt thêm cho ca đủ → 360 phút tổng|Giữ nguồn và lý do. Phân biệt giờ ngoài lịch được duyệt với OT khi tính lương|090001, 090002 employee_supplemental_request_create, 090005 attendance_correction_apply/revoke, C, T|
|✅ Gửi, duyệt lặp · Cao|Chỉ mục duy nhất theo ca và loại cho đơn chờ hoặc đã duyệt, ngoại lệ OT. Quyết định yêu cầu PENDING, có kiểm tra giao thời gian bổ sung|Gửi hai LATE cùng ca → không có hai đơn hoạt động. Hai người duyệt lần lượt → lần sau bị REQUEST_ALREADY_DECIDED|Giữ. Không suy rộng chỉ mục này cho ca NULL hoặc OT, cần thử riêng hai giao dịch đồng thời|090001 employee_requests_one_active_per_kind, 090002 guard_supplemental_overlap, 100001 employee_request_decide|

## 5. Bảng công, hiệu quả, Dashboard, Excel và truyền thông

Luồng chung trên Web và Mobile đi từ `phase5/service.ts#loadTimesheetRange` qua T. Hàm tải ca theo phạm vi, đọc phiên, đơn, sửa công, dữ liệu đã chốt và RPC theo lô 80 ca. RPC dùng quyền người gọi nên kết quả phụ thuộc RLS. So sánh phải cùng nhân viên, chi nhánh, khoảng ngày làm, thời điểm đánh giá và phiên bản chốt.

|Chức năng · ưu tiên|Logic hiện tại|Ví dụ → kết quả hiện tại|Đề xuất|Nguồn|
|---|---|---|---|---|
|✅ Tổng phút và hiệu quả · Cao|Lịch sử, tổng tháng, màn hình hiệu quả và Excel dùng chung hàm tổng. Excel đổi phút sang giờ bằng chia 60|08:05–13:00 → 295 phút, tương đương 4,9167 giờ xấp xỉ, hiển thị giờ phút là 4 giờ 55. Ca hoàn tất, ca có công và số phiên là các chỉ số khác nhau|Đối soát phút nguyên trước định dạng. Không cộng OT lần nữa vào credited|phase4/AttendanceHistoryScreen.tsx, hrm/HomeScreen.tsx, phase5/TimesheetScreen.tsx, TimesheetDashboard.tsx, attendanceWorkbook.ts dòng 121–133, T|
|⚠️ Vắng và thiếu · Trung bình|Dashboard cảnh báo theo ca, bảng tuần gộp nhóm thiếu, tháng đếm riêng, Excel cộng absent + missing + missingIn|Một ca trống và một ca thiếu ra → Excel 2 ca thiếu, tháng 1 vắng và 1 thiếu ra. Không chứng minh lệch tiền công|Thêm diễn giải cột tổng hoặc tách ba cột, giữ nhãn nghỉ được duyệt|phase4/dashboardAttendance.ts resolveDashboardAttendance, hrm/attendanceWeek.ts attendanceBlock, T, phase5/attendanceWorkbook.ts|
|⚠️ Công tạm tính · Cao|Khi RPC thiếu với PGRST202 hoặc có khoảng xung đột, T tính cục bộ. Phần đã dùng được giữ theo nhân viên trong tập đang xem. SQL chặn giao giờ khi chốt|Nếu tồn tại hai dòng công giao nhau, xem riêng một dòng có thể khác xem cả hai. Không xác nhận đã có dữ liệu như vậy|Đánh dấu tạm tính, hiển thị ca xung đột và không dùng bản xem trước làm căn cứ trả lương|phase5/service.ts, T dòng 129–155, 220003 timesheet_issues|
|✅ Chốt và mở khóa · Cao|Theo chi nhánh, tháng và phiên bản. Kiểm tra phiên mở, ca chưa xong, thiếu chưa xác nhận 0, đơn chờ, giao giờ và tổng kỳ vọng. Trigger bảo vệ các bảng nguồn|Đã khóa tháng 12 ở A → sửa giờ hoặc dời lịch ảnh hưởng kỳ khóa bị chặn. Admin mở khóa cần lý do, chốt lại lưu phiên bản. T lấy phút và cặp giờ từ bản chốt|Giữ. Khi đối soát dùng đúng phiên bản. Không mặc định mọi nhãn thống kê đều lưu cứng vì T còn tính lại cờ thời gian|090006 timesheet_guard_write, timesheet_confirm_zero, 220003 timesheet_set_closed, T dòng 200–206|
|⚠️ Nhắc ra ca · Trung bình|Ứng viên nhắc theo cuối ca, trước hạn 15 phút và sau hạn. Truy vấn có cửa sổ lấy sự kiện vừa đến hạn 2 phút|Hạn 15:00 → nhắc 14:45. Nếu tác vụ ngừng nhiều phút có thể bỏ lỡ lượt lấy sự kiện. Chưa xác minh lịch chạy thực tế|Dùng thêm cảnh báo trong ứng dụng, thử khi tắt push hoặc tác vụ trễ|090003 shift_push_claim, 090004 checkout_reminder_candidates, notifications/inbox.ts, phase4/dashboardAttendance.ts|
|✅ Bảng tin và thông báo · Trung bình|Bài SYSTEM, BRANCH, DEPARTMENT. RLS phân biệt người quản lý và người nhận bài đã xuất bản. Quyết định khuôn mặt sinh thông báo riêng|Nhân viên A không thuộc nhóm nhận bài riêng B → không đọc qua chính sách người nhận. Bài toàn hệ thống có thể hiện ở cả hai|Giữ kiểm tra khi mở từ thông báo cũ sau điều chuyển. Chưa xác minh việc giao push trên thiết bị|090007 internal_announcements_view, news_recipient, 220007 notify_face_enrollment_decision, notifications/inbox.ts|

### Đối soát nhỏ nên chạy khi được phép

❓ **Ưu tiên Cao.** Chưa chứng minh dữ liệu chạy thực tế đồng nhất toàn tuyến. Dùng cùng bộ bốn ca độc lập dưới đây để so Web, Mobile, RPC, bảng chốt và Excel. Đối chiếu Dashboard tháng và lịch sử với cùng bộ lọc. Dashboard tác vụ trong ngày chỉ dùng để so trạng thái. Nguồn G, C, T và các màn hình ở bảng trên.

|Ca không nghỉ|Phút kỳ vọng|Điểm cần so|
|---|---:|---|
|07:45–14:00|300|Không OT|
|08:05–13:00|295|Không muộn với phiên gốc|
|09:00–14:00|240|Muộn 60, không bù|
|08:00–13:00 và OT duyệt 13–14|360|60 phút OT đã nằm trong tổng|
|**Tổng**|**1.195**|**19 giờ 55 phút**|

Sau đó thử thay riêng giờ ra ca thứ hai bằng đơn bổ sung, so cờ muộn trước và sau. Thử bằng Manager A và tài khoản ngoài A để tách lỗi phạm vi với lỗi công thức. Đây là kịch bản đề nghị, chưa phải kết quả chạy.

## 6. Mức sẵn sàng cho lương giờ

|Chức năng · ưu tiên|Logic hiện tại|Ví dụ → kết quả hiện tại|Đề xuất|Nguồn|
|---|---|---|---|---|
|⚠️ Lương riêng từng người · Trung bình, trước khi làm lương|Có ID nhân viên, chi nhánh, ngày làm, phút được ghi nhận, OT, nguồn và phiên bản chốt. Chưa tìm thấy đơn giá giờ theo nhân viên và ngày hiệu lực trong mô hình đã rà|A và B cùng 300 phút, giả sử 25.000 và 30.000 đồng/giờ → cần lần lượt 125.000 và 150.000 đồng. Dữ liệu công chưa tự xác định hai mức tiền|Bổ sung đơn giá theo nhân viên và ngày áp dụng khi triển khai. Dùng phút đã chốt theo ngày, lưu đơn giá đã dùng, thống nhất làm tròn và cách tính OT|010002 employees, 090006 timesheet_finalized_rows và dữ liệu chốt, 220003 timesheet_set_closed, T|

**Kết luận** — đủ nền tảng tính thời lượng, chưa đủ để tự tính lương riêng. Nếu mọi phút cùng giá, tính tổng theo từng mức giá bằng phút nhân đơn giá chia 60. Nếu OT có giá riêng, tách OT khỏi tổng trước khi nhân. Chưa có căn cứ để mặc định hệ số, trả lương nghỉ phép hay phạt đi trễ. Không coi phần lương chưa triển khai là lỗi MVP.

## 7. Thứ tự hoàn thiện cho đồ án

1. **Sửa ngay** ba điểm có tình huống tái hiện rõ. Đồng bộ hạn đơn LATE với cửa vào, kiểm tra ngày nhận việc khi xếp lịch, giữ dung sai cho giờ vào không đổi sau bổ sung.
2. **Hoàn thiện xử lý còn thiếu** bằng cảnh báo khi điều chuyển hoặc khóa người đang làm, phân biệt có phép trong thống kê và ghi rõ số liệu tạm tính. Thống nhất cách trừ nghỉ khi chỉ làm một phần ca.
3. **Kiểm chứng trước demo** bằng bốn ca đối soát, ca qua đêm đổi cấu hình, hai lần gửi hoặc duyệt đồng thời, Manager khác chi nhánh và hai tài khoản cùng khuôn mặt. Ưu tiên kiểm tra quyền thực tế và tổng phút trước khi cải thiện cách trình bày.
4. **Giữ nguyên** cơ chế phiên kèm hồ sơ, chống trùng lịch, khóa lịch có chấm công, hạn lịch rảnh theo máy chủ, xét duyệt mặt, không tự cộng giờ ngoài ca và chốt có phiên bản.
5. **Để sau** phần lương giờ. Chỉ cần thống nhất đơn giá theo ngày, OT và quy tắc làm tròn khi số phút đã đối soát ổn định.
