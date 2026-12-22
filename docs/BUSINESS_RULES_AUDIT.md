# Kiểm toán quy tắc nghiệp vụ F&B Attendance

Ngày 22/12/2026 · Mã nguồn tại thư mục làm việc sau refactor, gồm cả tệp mới và thay đổi chưa commit.

## Kết luận cần quyết định trước khi dùng số liệu tính lương

1. **08:00–13:00 được 300 phút, trong đó OT bằng 0 nếu không có duyệt riêng.** 07:00 không được phép vào trực tiếp. Không có trần bằng độ dài ca. Cần xác nhận có trả phần vượt lịch chưa duyệt hay chỉ lưu thời gian thực tế.
2. **Một đơn OT có thể làm bảng công xem trước hợp lý nhưng không chốt được.** Phiên 08:00–13:00 kèm OT 12:00–13:00 cùng ca cho 240 phút thường + 60 OT trên ứng dụng. SQL chốt phát hiện hai khoảng giao nhau. Xem B07.
3. **Thiếu giờ ra có thể hiện ngay trên tuần nhưng tổng tháng vẫn bằng 0 ca thiếu.** Đã tái hiện bằng hàm TypeScript với phiên OPEN quá hạn. Phiên này cũng chặn chốt cho tới khi được xử lý.
4. **Chấm công MVP dùng ảnh đơn, GPS và đối chiếu mẫu cá nhân.** Không bắt buộc đúng Wi-Fi/IP. Không có thử thách chuyển động trong cấu hình hiện tại.
5. **Manager chỉ có một phân công chi nhánh đang mở.** Nghỉ được duyệt theo mã ca. Không có khóa nghỉ cả ngày. Trạng thái đã đọc của hộp thông báo lưu theo thiết bị.

### Cách đọc và giới hạn

- Đọc luồng đang được gọi, đối chiếu migration theo thứ tự, kể cả hàm chuyển sang schema private và các hàm bọc. Không coi tài liệu roadmap là bằng chứng triển khai. Không kết nối cloud, chạy migration, thử RLS trực tiếp, gửi push hay chạy mô hình. Chưa xác nhận cấu hình thật, lịch chạy nền, độ chính xác sinh trắc hoặc dữ liệu đang lưu.
- Đã chạy trực tiếp trong bộ nhớ bằng Node và TypeScript transpile hai tệp src/phase5/timesheet.ts và src/phase4/checkout.ts với dữ liệu giả ngày 01/12/2026 cho G01–G10 và B04. Đây là phép thử hàm tính, không đi qua cổng thời gian. Những ca kiểm thử còn lại là kết quả truy vết mã và kịch bản đề nghị, chưa chạy tích hợp.
- **Có** = đã triển khai. **Thiếu** = chưa tìm thấy xử lý trong luồng khảo sát. **Chưa rõ** = chưa đủ bằng chứng hoặc chưa có chính sách thống nhất. **Mâu thuẫn** = các tầng áp dụng điều kiện khác nhau. **Lỗi** = sai lệch xác minh được bằng mã hoặc phép chạy ghi rõ. P1 ảnh hưởng công, quyền hoặc chốt kỳ, P2 ảnh hưởng vận hành, P3 ảnh hưởng diễn giải. Mọi đề xuất là phương án cần chủ nghiệp vụ xác nhận.
- Mỗi dòng là một quy tắc. Module theo tiêu đề, mã kiểm thử là TC- cộng mã dòng. Dùng đầu vào ở dòng đó, thực hiện thao tác nêu trong cột kiểm thử và so với **hiện trạng**. Cột đề xuất không phải tiêu chí đang áp dụng.
- Trong cột nguồn, sáu chữ số là phần sau 202612 của tên tệp trong `supabase/migrations/202612NNNNNN_*.sql`, sau dấu chấm là số dòng bắt đầu hoặc tên hàm. P3, P4, P5 trong đường dẫn lần lượt là src/phase3, src/phase4, src/phase5. H là src/hrm, N là src/notifications, AI là ai-service/app. Các tên viết tắt sau đây chỉ tới đúng phần xử lý.

|Nguồn|Điểm kiểm tra|
|---|---|
|IN|P4/checkIn.ts checkInWindow, attendanceAvailability · 040001.11–27 chính sách v1 · 150002.6–209 private.attendance_submit|
|T|P5/timesheet.ts availablePeriods, periodCreditMinutes, buildTimesheet, effectiveAttendanceTiming, summarizeTimesheet|
|D|P5/service.ts loadTimesheet, loadTimesheetRange · P5/TimesheetScreen.tsx · H/HomeScreen.tsx Month|
|W|H/AttendanceOverview.tsx Week, H/attendanceWeek.ts attendanceBlock · P4/dashboardAttendance.ts resolveDashboardAttendance|
|X|P5/attendanceWorkbook.ts dòng 18, 121–133, 165–166 và buildAttendanceWorkbook|
|S|020002.96–101, 143–165, 299–349 · 110001.92 phase3_work_schedule_create_checked · 080002.117–146|
|R|P5/requestPolicy.ts canRequest, validateRequestTimes · 070004.45–79 · 100001.117,194,241 employee_shift_request_create, employee_request_respond, private.employee_request_decide|
|B|090001.19–46,66–195 và 090002.26–183 employee_supplemental_request_create, guard_supplemental_overlap, employee_request_decide|
|C|090005.69–120,158–319 correction_regular, correction_credit_minutes, attendance_correction_apply/revoke|
|K|090006.82–159 timesheet_guard_write, 168–249 timesheet_inputs/issues, 265–374 timesheet_confirm_zero/set_closed|
|V|P4/useAttendanceCapture.ts, P4/enrollmentService.ts mvpAttendanceEndpoint · AI/enrollment.py 375–449 · 150002.220 attendance_mvp_finish và IN|
|N1|N/reminders.ts 35–88, N/service.ts 139–226 · 090003.96–165 shift_notification_eligible/shift_push_claim · 090004.14–71 · 090005.367|
|N2|N/inbox.ts loadInbox, useInbox · H/notificationRules.ts notificationRows/version · N/service.ts listShiftNotifications, markShiftNotificationsRead|

## 1. Chấm công và tính giờ

Giờ Việt Nam, ca 08:00–12:00, giây 00, nhân viên đủ điều kiện, xác minh thành công đúng thời điểm, không nghỉ, không đơn, không phiên khác trừ khi nêu riêng. **Trực tiếp** giả định chỉ thử đúng những mốc đã cho, không thử lại. **Có cặp** là số tính nếu dữ liệu đã có hiệu lực, kể cả qua bổ sung. 0 khi bị chặn nghĩa là không có công phát sinh, không có bản ghi vào thành công. Giờ vào và ra thực tế do DB lấy khi quyết định, không lấy giờ bấm nút.

|Mã · trạng thái · ưu tiên|Đầu vào|Trực tiếp|Có cặp hoặc kết quả sau xử lý|Điều kiện · nguồn|Điểm cần chốt → đề xuất|Kiểm thử|
|---|---|---|---|---|---|---|
|G01 Có P1|07:00–12:00|0h00 (0 phút)|5h00 (300 phút)|07:00 trước 07:45, ra không có phiên · IN,T,B|Ngoài cửa vào → cần duyệt bù|Thử vào rồi ra, nạp cặp đã duyệt|
|G02 Có P1|08:00–13:00|5h00 (300 phút)|5h00 (300 phút)|LATE_OUT, OT 0 · IN,T|Dư 60 phút thường → xác nhận trần|Đối chiếu OT và tổng|
|G03 Có P1|07:00–13:00|0h00 (0 phút)|6h00 (360 phút)|Chặn vào, cặp bù nằm trong ±2h · IN,T,B|Dư hai đầu → duyệt rõ phần vượt|So trước và sau bổ sung|
|G04 Có P2|08:30–12:00|3h30 (210 phút)|3h30 (210 phút)|LATE_IN · IN,T|Dung sai không cộng bù → giữ|Đối chiếu muộn 30 phút|
|G05 Có P2|08:00–11:30|3h30 (210 phút)|3h30 (210 phút)|EARLY_OUT · IN,T|Không dung sai ra → xác nhận|Đối chiếu sớm 30 phút|
|G06 Có P2|08:30–11:30|3h00 (180 phút)|3h00 (180 phút)|Cả hai cờ · IN,T|Không trừ phạt lần hai → giữ|Kiểm tra 2 cờ, tổng 180|
|G07 Có P1|08:30–13:00|4h30 (270 phút)|4h30 (270 phút)|Muộn vào và ra, OT 0 · IN,T|Tự bù về lượng, vẫn muộn → chốt cách bù|Kiểm tra 270 và muộn 30|
|G08 Có P1|07:00–11:00|0h00 (0 phút)|4h00 (240 phút)|Chặn 07:00 · IN,T|Bù đủ giờ vẫn về sớm theo lịch → tách đánh giá|Thử trực tiếp và cặp bù|
|G09 Có P1|08:00–trống|0h00 (0 phút)|0h00 (0 phút) tới khi bổ sung|Không tự điền 12:00 · IN,T|Phiên mở tồn đọng → theo dõi hạn|So 13:59 và 14:01|
|G10 Có P2|Trống cả hai|0h00 (0 phút)|0h00 (0 phút)|Từ 12:00 tính vắng nếu không nghỉ · T,W|Khác nhãn thiếu → chuẩn hóa|So 11:59 với 12:00|
|G11 Có P2|08–12 và 14–18, đủ hai phiên|8h00 (480 phút)|8h00 (480 phút)|240 + 240 · S,IN,T|Không thấy trần ngày → chốt giới hạn|Ra ca 1 rồi vào ca 2|
|G12 Có P1|31/12 22:00–01/01 06:00, lịch tương ứng|8h00 (480 phút)|8h00 (480 phút)|Ngày kết thúc +1, work_date 31/12 · S,D,K|Không tách tháng → xác nhận|So hai tháng|
|G13 Có P2|08–12, nghỉ ca 30 phút|3h30 (210 phút)|3h30 (210 phút)|240 − 30 · T,C|Không có mốc nghỉ → xác nhận trừ cố định|So công gốc 240 và thực tính 210|
|G14 Có P1|14–16 không có lịch, không giao ca khác|0h00 (0 phút)|2h00 (120 phút) nếu UNASSIGNED được duyệt|Cần schedule khi chấm, ngoài lịch qua đơn · IN,B,T|Không tự là OT → chọn loại rõ|So chờ và đã duyệt|
|G15 Có P1|07:45–12:00|4h15 (255 phút)|4h15 (255 phút)|Cho vào đúng biên, tính cả 15 phút · IN,T|Đến sớm được công → xác nhận|So 07:44:59|
|G16 Có P2|08:05–11:59:59|3h54 (234 phút)|3h54 (234 phút)|234 phút 59 giây lấy sàn · IN,T|Đúng giờ vào, về sớm 1 giây nhưng 0 phút sớm → ghi rõ|So 08:05:01|

### Công thức và trách nhiệm từng tầng

- UI so giờ thiết bị với [đầu ca − 15 phút, đầu ca + 60 phút] và bắt buộc trước cuối ca. SQL lấy phiên bản chính sách mới nhất đã hiệu lực, kiểm tra lúc bắt đầu và khi hoàn tất. Vào trước đầu ca là EARLY_IN, sau đầu ca **hơn** 5 phút là LATE_IN. Ra phải sau giờ vào và không quá cuối ca + 120 phút, sớm hoặc trễ dù chỉ một giây đều gắn cờ. Dung sai chỉ đổi nhãn. UI cố định hằng số nên có thể lệch khi DB thay chính sách.
- Service D đọc lịch, phiên theo lô 80 mã ca, đơn đã duyệt và bổ sung chờ, điều chỉnh hiệu lực, công rời và bản chốt. T chọn nghỉ duyệt trước, sau đó điều chỉnh quản lý có hiệu lực, đơn bổ sung đã duyệt không phải OT, cuối cùng phiên gốc. Đơn chờ chỉ gắn trạng thái. Công gốc là sàn số phút giữa hai mốc phiên, chưa trừ nghỉ. Công lịch là max(0, sàn phút ca − nghỉ).
- Với mỗi nhân viên trong tập dữ liệu tải về, T xử lý theo thứ tự đầu vào trước khi sắp xếp hiển thị. OT gắn ca được xét trước công thường của ca đó. Từ mỗi khoảng OT loại phần đã dùng, phần làm thực của các ca khác và phần ra ngoài duyệt của ca này, đánh dấu phần còn lại đã dùng. **OT = sàn(tổng mili giây OT còn lại / 60.000)**. Nghỉ duyệt bỏ OT gắn ca.
- **Thường = max(0, sàn(mili giây của [vào, ra) sau khi loại hợp các khoảng đã dùng và ra ngoài duyệt / 60.000) − phút nghỉ snapshot)**. Thiếu mốc thì thường bằng 0. Đánh dấu toàn khoảng làm đã dùng. **Tổng = thường + OT**. Công rời xét sau cùng, loại phần đã dùng rồi lấy sàn từng dòng, không trừ nghỉ. Không thấy làm tròn 5/15/30 phút, hệ số lương hay tự chuyển phần vượt ca thành OT.
- SQL C và K tính độc lập khi chốt, dùng giây, trừ giao ra ngoài và nghỉ, cộng OT, chặn giao khoảng thay vì tự cắt. T ghi đè mốc và các cột phút bằng snapshot cùng row_id khi có. Thời gian gốc, cờ phiên và một số nhãn vẫn lấy từ dữ liệu hiện tại. Không cộng các cột gốc, bổ sung và điều chỉnh vào tổng lần nữa.

## 2. Phân ca

|Mã · trạng thái · ưu tiên|Tình huống và đầu vào|Hiện trạng và điều kiện|Nguồn|Điểm cần chốt → đề xuất|Kiểm thử|
|---|---|---|---|---|---|
|S01 Có P1|Cùng người có 08–12, thêm 11–13 hoặc 12–14|GiST loại giao [đầu, cuối) trên employee_id với SCHEDULED, cả khác chi nhánh. Liền nhau được|S|Không có khoảng đệm → xác nhận thời gian di chuyển|Thử cả hai và hai người khác nhau|
|S02 Có P2|22–06 nghỉ 30, 08–08 hoặc nghỉ đủ ca|Qua đêm +1 ngày, bằng giờ bị cấm, 0 ≤ nghỉ < độ dài. Sao chép tên, mã, nghỉ, phòng ban vào lịch|020002.21–38, S|Mẫu đổi không tự cập nhật → giữ lịch sử|Đổi mẫu sau phân, so snapshot|
|S03 Có P1|Gán người A sang B chưa phân công hoặc người đã nghỉ|Cần quyền quản lý B, chi nhánh và nhân viên hoạt động, phân công hiện hành, ca đúng B đang hoạt động, hợp phòng ban nếu giới hạn|S|Không tự hủy lịch cũ → cảnh báo lịch mất hiệu lực|Gán từng trường hợp, kiểm tra phase3_list_schedule_validity|
|S04 Mâu thuẫn P1|Đã có phân công hôm nay, bắt đầu làm ngày 10, tạo ca ngày 9 còn ở tương lai|RPC checked kiểm tra phân công hiện tại và thời điểm ca, không kiểm start_date nhân viên. IN từ chối nếu ngày chấm trước ngày bắt đầu|S, IN|Xếp được ca không thể vào → kiểm tra cả ngày làm|Tạo ca qua RPC rồi kiểm tra điều kiện ngày 9|
|S05 Có P1|Đã vào sớm 07:50, sửa hoặc hủy 07:55|Trigger chặn UPDATE/DELETE khi có phiên. Hủy thông thường chỉ trước ca SCHEDULED, lý do 1–500, lưu CANCELLED và người hủy|040001.523–535,553–652|Không sửa lịch sử → dùng điều chỉnh|Thử đổi giờ, hủy, so phiên|
|S06 Có P2|Hai người sửa cùng ô tuần hoặc gỡ ca có nhiệm vụ|So phiên bản mẫu và tập id, người, updated_at. Chặn gỡ nếu có nguồn đơn, phiên, nhiệm vụ hoặc đơn chờ/duyệt liên quan|080001.30–71, P3/service.ts 217–235|Bảo vệ riêng ở ô tuần → kiểm tra các đường sửa khác|Gửi lại ô cũ và ô có task|
|S07 Thiếu P1|Đã duyệt nghỉ 08–12, tạo ca mới 08–12 hoặc 14–18 cùng ngày|Ca cũ bị hủy, bảo vệ nghỉ theo schedule_id. Không thấy khóa người/ngày hoặc khoảng nghỉ trên ca mới|R, S, 070004.335–347|Có thể xếp lại đúng giờ nghỉ → xác nhận nghỉ theo ca, khoảng hay ngày|Tạo mã ca mới trước giờ, so hai khoảng|
|S08 Có P1|Chuyển lịch từ kỳ khóa sang kỳ mở|Trigger kiểm tra cả dòng cũ/mới. Bỏ qua thay đổi không đổi nhóm cột nhân viên, chi nhánh, ngày, mẫu, giờ, nghỉ, trạng thái, phòng ban|K.102–151|Khóa công không bao phủ mọi metadata → giữ nhật ký|Đổi ngày và thử chỉ đổi ghi chú ở tầng trigger|

## 3. Đơn từ và điều chỉnh

|Mã · trạng thái · ưu tiên|Tình huống và đầu vào|Hiện trạng và điều kiện|Nguồn|Điểm cần chốt → đề xuất|Kiểm thử|
|---|---|---|---|---|---|
|R01 Có P1|Nghỉ ca 08–12, gửi 07:00|Gửi và duyệt trước 08:00, ca còn hợp lệ. Duyệt hủy ca, nếu có người nhận đã đồng ý thì tạo ca cho họ. Người nghỉ 0 phút, vẫn có dòng lịch|R, D, T|Chưa thấy phép năm, hạn mức hay công nghỉ hưởng lương → định nghĩa riêng|Duyệt 07:59 và 08:00, so hai lịch|
|R02 Có P1|A đổi với B hoặc nhờ B thay|EXCHANGE cần ca đối ứng, REPLACEMENT cần người. Cùng chi nhánh, cùng phòng ban không rỗng, đủ điều kiện mẫu, không bận sau loại ca đi. Kiểm tra lại khi nhận và duyệt|100001.4–63, R|LEAVE có người thay chỉ kiểm phù hợp mẫu và tư cách ở đường riêng → xác nhận có cần cùng phòng|Thử khác phòng với mẫu mở cho cả hai|
|R03 Có P1|B đồng ý hoặc từ chối|Đồng ý vẫn PENDING, từ chối thành REJECTED. Duyệt đổi hủy hai ca, tạo hai ca mới, chuyển nhiệm vụ. Thay chỉ chuyển một phía|100001.194–316|Không giữ ID cũ → liên kết lịch qua assignment_request_id|So ID, người, task trước/sau|
|R04 Có P2|Đổi mẫu ca của chính mình|RESCHEDULE cần mẫu, trước giờ bắt đầu, so updated_at của ca và mẫu, cập nhật cùng ngày rồi gắn nguồn đơn|R|Đổi mẫu trong khi chờ làm duyệt thất bại → yêu cầu tải lại|Đổi tên mẫu trước duyệt|
|R05 Mâu thuẫn P1|Xin vào 09:15 cho ca 08–12|Gửi trước 08, duyệt trước 12, giờ đề nghị nằm trong ca. Duyệt chỉ gắn nhãn. IN vẫn khóa sau 09:00, không miễn cờ muộn|R, IN, T|Cho phép đơn vượt cửa vào → giới hạn đơn hoặc cho ngoại lệ đã duyệt|Duyệt rồi thử 09:15|
|R06 Có P2|Xin ra 11:30, hoặc ra ngoài 10–10:30|EARLY cần giờ ra sau hiện tại và trong ca khi gửi/duyệt, vẫn tính sớm. TEMPORARY_LEAVE gửi trước khi đi, nằm trong ca, duyệt trước cuối ca, trừ phần giao|R, T, C|08–12 nghỉ 30 và ra ngoài 30 còn 180 dù hai loại nghỉ có thể trùng → định nghĩa cách tránh trừ hai lần|So chỉ EARLY với ra ngoài cộng nghỉ|
|R07 Có P1|Thiếu vào, ra, cả hai hoặc sửa cặp|MISSING_OUT lấy vào gốc và cần chưa có ra. MISSING_IN cần chưa có vào, MISSING_BOTH cần trống. Ca đã kết thúc, trong [đầu−2h, cuối+2h], ra ≤ hiện tại, dài dương ≤24h, lý do 1–500|B, R|Đơn thiếu ra có thể gửi khi vẫn còn hạn trực tiếp, khác C → thống nhất thời điểm|08–12 vào 08, gửi 12:10 xin ra 12, rồi ra thật trước duyệt|
|R08 Có P1|Làm ngoài lịch 14–16 hoặc OT 12–13|UNASSIGNED theo ngày vào địa phương và phân công hợp lệ. OT gắn ca phải sau khi ca kết thúc mới khai, khoảng nằm ngoài ca, không xa quá 24h mỗi đầu, dài ≤24h, đã làm xong|B, T|Thiếu luồng xin làm trước giờ → quyết định có cần duyệt trước|Gửi trước và sau 16:00|
|R09 Có P1|Không chọn mã ca, có 0/1/nhiều ứng viên|Một thì tự gắn, nhiều lưu danh sách cần người duyệt chọn và kiểm lại, không có thì thử tạo công rời và giữ loại, riêng MISSING_OUT báo thiếu gốc|090002.44–183|Tự đổi sang công rời dễ nhầm → hiển thị kết quả ghép|Thử cả ba, sửa ca trước quyết định|
|R10 Có P1|Gửi trùng đơn hoặc hai OT|Một PENDING/APPROVED mỗi ca và kind trừ OT. Khoảng bổ sung kiểm giao đơn đang chờ/duyệt, lịch và phiên khác. Đơn có danh sách ứng viên hoãn kiểm giao, có kiểm trùng chính xác khi tạo|B|Khác kind có thể cùng tồn tại → lập danh sách tổ hợp cấm|Gửi LATE hai lần, hai OT rời và giao nhau|
|R11 Có P1|Hai người cùng duyệt/từ chối|Khóa dòng, đọc lại PENDING, quyết định sau gặp REQUEST_ALREADY_DECIDED. Duyệt kiểm phiên bản, bổ sung kiểm cả giờ gốc. Từ chối không áp dụng thay đổi công|B, R|Trạng thái màn hình cũ → tải lại khi xung đột|Hai giao dịch đối nghịch, xác minh một quyết định|
|R12 Có P1|Manager tự duyệt, là người đổi hoặc duyệt đơn Manager khác|Cấm chủ đơn và đối tác, cần quyền chi nhánh. Bổ sung của Manager chỉ Admin. Đơn thường không có điều kiện bổ sung này. UI dùng requester_role, RPC kiểm role hiện tại|090001.151–194, 100001.241–262, P5/RequestsScreen.tsx 135–141|Vai trò đổi có thể lệch nút → ưu tiên RPC và tải lại|Thử ba vai trò và thay role sau gửi|
|R13 Thiếu P2|Chủ đơn muốn rút khi chờ|Chỉ thấy PENDING, APPROVED, REJECTED, không có trạng thái rút hoặc RPC rút riêng. Người đối ứng từ chối là quyết định khác|070002.12, R, P5/requestPolicy.ts 70–76|Đơn sai có thể chặn chốt → bổ sung rút có nhật ký|Kiểm tra thao tác chủ đơn và trạng thái lưu|
|R14 Có P1|Đơn liên quan tháng đã chốt kể cả ca đối ứng|K kiểm ngày và hai mã lịch, bỏ qua từng ảnh dòng REJECTED nhưng vẫn kiểm ảnh cũ PENDING. Đơn chờ liên quan chặn chốt|K.102–159,219–249|Không thể sửa công trực tiếp → mở đúng kỳ trước|Thử đơn giao hai tháng|
|R15 Có P1|Quản lý sửa 08:30 thành 08:00|Cấm tự sửa, Manager chỉ sửa Employee thuộc phạm vi ngày đó, Admin có thể sửa Manager. Có lý do, so phiên bản, ca đã hết, chặn khi còn hạn ra của phiên thiếu ra, xét giao và đơn chờ. Khoảng ≤24h và biên ±24h quanh ca|C, 090005.320–355|Biên rộng hơn đơn cá nhân → yêu cầu giải trình phần vượt|Thử cùng id, phiên bản cũ, giờ lệch 3h|
|R16 Có P1|Thu hồi điều chỉnh|Chỉ Admin, lý do 1–500, phải EFFECTIVE, kiểm dữ liệu trước khi khôi phục và xung đột. T chỉ lấy bản hiệu lực|090005.276–319, T|Không phải hủy đơn đã duyệt → tách quyền|Thu hồi hai lần rồi so phút|

## 4. Bảng công và đối chiếu

|Mã · trạng thái · ưu tiên|Đầu vào|Hiện trạng và điều kiện|Nguồn|Điểm cần chốt → đề xuất|Kiểm thử|
|---|---|---|---|---|---|
|B01 Có P2|Hai ca cùng ngày 210 và 240 phút|Cộng dòng cùng work_date được 450 phút. Tuần tải thứ Hai–Chủ nhật, tháng từ ngày 1 đến trước tháng kế. Tuần hiển thị chi tiết từng khối, không thấy công thức lương tuần riêng|D,W,T|Phải cùng người, chi nhánh và ngày → dùng chung bộ lọc|So tổng các khối với tháng chỉ có ngày đó|
|B02 Có P2|300 phút trên lịch 240|Dashboard tháng cộng minutes, scheduledMinutes, đếm đủ cặp, tỷ lệ làm tròn 125%, thanh giới hạn 100%. Excel xuất 5 giờ số thực từ phút/60|D,H/HomeScreen.tsx 113–137,X|Tỷ lệ không phải tỷ lệ có mặt → ghi rõ mẫu số|So số với thanh và ô Excel|
|B03 Mâu thuẫn P2|Nghỉ duyệt 1 ca và công rời đủ cặp 1 dòng|Excel “Số ca làm việc” cộng 1 mỗi dòng = 2, hoàn thành = 1. Tháng và Dashboard đếm đủ cặp = 1. Nghỉ vẫn cộng phút lịch, công rời lịch 0|X,D,T|Lẫn ca phân, nghỉ và công rời → tách ba chỉ tiêu|Xuất đúng hai dòng|
|B04 Lỗi P1|08:00 vào, OPEN, hạn 14:00, hiện tại sau hạn|Đã chạy T, status “Thiếu giờ ra” nhưng summarizeTimesheet.missing = 0 vì chỉ xét MISSING_CHECKOUT. Tuần và lịch sử xét cả hạn. K vẫn báo OPEN|T,W,P4/historyService.ts 59–60,K|Thiếu đồng nhất trong lúc chờ DB → dùng cùng điều kiện thời gian và trạng thái|Chuyển state sang MISSING_CHECKOUT, so bộ đếm|
|B05 Mâu thuẫn P2|12:01 chưa ra còn hạn hoặc không có cả hai mốc|Excel đếm thiếu nếu đã hết ca, có lịch, không nghỉ và thiếu cặp. Phiên còn hạn tuần đang làm, tháng chưa thiếu. Không phiên thì tháng vắng, tuần thiếu vào, Dashboard MISSING_BOTH|X,T,W|Khác thời điểm và tên → tách vắng, còn hạn, quá hạn|So 12:01 và 14:01 cho hai người|
|B06 Mâu thuẫn P1|Phiên 08:30–12 sửa bằng đơn thành 08–12|Khi nạp lại, 210 thành 240 nhưng cờ và số phút muộn theo phiên gốc vẫn 30. Nếu quản lý sửa thì tính lại theo giờ mới, muộn ngay sau 08:00, bỏ cờ ra trễ|T.effectiveAttendanceTiming, T.summarizeTimesheet, X|Cùng mốc 08:03 có thể khác cờ → thống nhất dung sai và nguồn giờ|So trực tiếp, đơn và sửa quản lý|
|B07 Mâu thuẫn P1|Phiên 08–13, OT được duyệt 12–13 cùng mã|B bỏ qua phiên cùng ca khi xét giao, T ưu tiên OT được 240 + 60. K so dòng SCHEDULE với OVERTIME khác nguồn, báo OVERLAP, không chốt. C chặn giao phiên khi thêm OT quản lý|090001.25–46, C.84–110, T, K.219–249|Không thể chốt dữ liệu loại này → tách phần OT khỏi khoảng thường ở mọi tầng hoặc cấm duyệt giao ngay từ đầu|Duyệt OT rồi review kỳ, đối chứng phiên kết thúc 12|
|B08 Chưa rõ P1|Hai khoảng giao trong dữ liệu tải khác tuần hoặc chi nhánh|T chỉ loại trùng trong tập đã tải, K xét cùng người cả ngoài chi nhánh và biên ±3 ngày. Tổng xem trước có thể phụ thuộc bộ lọc nếu tồn tại giao|T.availablePeriods, D, K|Không khẳng định đã có dữ liệu lỗi → cảnh báo giao trước xuất|Dùng fixture giao biên và đổi phạm vi|
|B09 Có P1|Ca thiếu công đã kết thúc|Admin xác nhận 0 kèm lý do 1–500 khi kỳ mở, không OPEN, không nghỉ, không đủ cặp, không đơn chờ liên quan. Xác nhận gắn trạng thái nguồn|K.160–168,265–296|Không tự biến thành đủ công → giữ lý do trên bản chốt|Xác nhận rồi đổi nguồn và review lại|
|B10 Có P1|Chốt tháng theo chi nhánh|Chỉ Admin sau hết tháng Việt Nam. Khóa giao dịch, so version/trạng thái, chặn OPEN, UNFINISHED, MISSING chưa xử lý, PENDING, OVERLAP. So số người, phút công, lịch, bổ sung, OT với dự kiến, lệch rollback|K.297–374, P5/TimesheetClosingToolbar.tsx 47|So tổng không phát hiện mọi hoán đổi cùng tổng → đối soát theo dòng|Đổi 1 phút giữa review và chốt|
|B11 Có P1|Mở lại phiên bản 1, chỉnh rồi chốt lại|Admin phải nêu lý do, ghi UNLOCK, giữ version khi mở, lần chốt kế tăng thành 2. Snapshot lưu khoảng, phút và giờ hiệu lực|K, D, T|T chỉ phủ snapshot lên dòng còn tải được → kiểm tra khi quyền thay đổi|So 2 phiên bản và lịch sử|
|B12 Mâu thuẫn P2|OT gắn ca có 60 phút nhưng thiếu phiên thường|T vẫn có OT, không đủ cặp. Tuần chỉ có nhánh overtimeOnly riêng cho correction quản lý, OT qua đơn có thể vẫn báo thiếu. K cần xử lý phần ca thiếu|T,W.attendanceBlock,K|Có công và thiếu ca đồng thời → hiện cả hai trạng thái|So OT quản lý và OT qua đơn|

## 5. GPS, khuôn mặt, liveness và mạng

Luồng V đi từ ứng dụng tới ba bước của /attendance-mvp trên AI Service. Bước đầu tạo thử thách và yêu cầu DB ở trạng thái PENDING. AI kiểm ảnh và phiên bản mẫu, sau đó nhận GPS ở bước submit. SQL kiểm lại mẫu ACTIVE, ghi ba kết quả PASS cho GPS, FACE_1_TO_1, LIVENESS trong giao dịch hoàn tất rồi kiểm tra thời hạn, ngữ cảnh và quyền. DB dựa vào kết quả của AI cho hai yếu tố sinh trắc, không tự chạy mô hình.

|Mã · trạng thái · ưu tiên|Đầu vào|Hiện trạng và điều kiện|Nguồn|Điểm cần chốt → đề xuất|Kiểm thử|
|---|---|---|---|---|---|
|V01 Có P1|Bán kính 100 m, cách 100 hoặc 101 m|Haversine với R=6.371.000 m, bằng biên qua, lớn hơn GPS_OUTSIDE_RADIUS. Thiếu tọa độ chi nhánh GPS_BRANCH_INVALID|V,150002.250–279|Không cộng sai số → xác nhận mức rủi ro tại biên|Thử trong, bằng, ngoài với GPS mới|
|V02 Mâu thuẫn P1|Cách 90 m, sai số 50 m, bán kính 100 m|MVP nhận 0 < accuracy ≤ 200 m và xét khoảng cách riêng. Preview khác dùng 30 m và khoảng cách + sai số ≤ bán kính. Policy v1 lưu 30 nhưng SQL cuối dùng 200 cố định|P4/useAttendanceCapture.ts 32–43, P4/AttendanceVerification.tsx 94, supabase/functions/_shared/attendanceGps.ts 12–52, V|Không suy ra preview cũ đang chặn MVP → thống nhất cấu hình|So hai hàm với 50, 200 và 201 m|
|V03 Có P1|Mẫu cũ 31 giây, tương lai 6 giây, mocked=true|SQL nhận khoảng [−30s,+5s], ngoài khoảng GPS_STALE, mocked báo GPS_MOCKED. App lấy lại nếu mẫu quá 20s, AI kiểm số hữu hạn|P4/useAttendanceCapture.ts 188–204, AI/enrollment.py 192–215, V|Cờ mocked do client cung cấp → không coi là bảo đảm thiết bị|Thử −30, −31, +5, +6 giây|
|V04 Có P2|Không cấp vị trí, chỉ cấp gần đúng hoặc từ chối camera|Location kiểm quyền foreground, reduced/coarse, trả lỗi khi không đạt. Không có mẫu thì dừng submit. Camera không sẵn sàng không chụp, web yêu cầu môi trường hỗ trợ|P4/location.ts 207–235, P4/FaceCamera.tsx 124–143, V|Thiếu luồng thay thế tức thời → hướng dẫn cấp quyền hoặc bổ sung công|Từ chối riêng từng quyền và cấp lại|
|V05 Có P1|Ảnh không khớp hoặc mẫu đổi giữa chừng|Kiểm một mặt, so cosine với embedding đã đăng ký, khoảng cách ≤0,30 mới khớp. face_mismatch trả 422, đổi revision bị từ chối|AI/face_service.py 22–23,237–274, AI/enrollment.py 396–421, V|Chưa kiểm chứng tỷ lệ sai thực tế → đánh giá trên tập có đồng ý|So khoảng cách giả lập 0,30 và 0,31, đổi revision|
|V06 Có P1|Ảnh bị phân loại giả hoặc thử thách hết hạn|FRAME_COUNT=1, STRAIGHT, TTL AI 90s, bỏ check_pose khi một ảnh thẳng. is_real sai trả spoof_detected, không xác nhận. Có kiểm khung lặp trong bộ nhớ. SQL TTL thử thách 180s, kết quả MVP tối đa 10s|AI/liveness.py 13–14,48–107, AI/face_service.py 251–274, V|Chỉ chống giả ảnh đơn, không chứng minh chuyển động → chốt mức bảo đảm|Mô phỏng is_real=false, thử sau 91s|
|V07 Có P1|AI không chạy, thiếu model hoặc lỗi suy luận|Không hoàn tất xác minh. Model/inference lỗi trả 503, mất kết nối không có HTTP. Không thấy đường ghi trực tiếp dự phòng|AI/enrollment.py 375–449, V|Có thể quá cửa vào khi phục hồi → cho đối soát ngoại lệ|Ngắt kết nối trước challenge, kiểm tra không có phiên mới|
|V08 Có P1|Mất mạng sau submit hoặc đưa app xuống nền|Hook hủy khi nền, có timeout, refresh khi lỗi lúc gửi. Không thấy hàng đợi offline. Mất phản hồi có thể đã ghi ở DB|P4/useAttendanceCapture.ts 65–124,184–224|Không thể kết luận thất bại chỉ từ timeout → đọc lại phiên trước thử mới|Mô phỏng mất phản hồi sau ghi|
|V09 Có P1|Bấm hai lần, gửi lại cùng khóa hoặc vào ca khác|Hook chặn khi đang xử lý. AI cấp attempt riêng. SQL khóa theo người, cùng khóa khác ý định trả IDEMPOTENCY_CONFLICT, kết quả cuối có thể đọc lại tại DB. Chặn phiên trùng, phiên khác OPEN và ra lần hai|AI/liveness.py 48–90, 150002.35–117, 040001.29, V|Không bảo đảm HTTP phát lại nguyên phản hồi → đối chiếu lịch sử|Gửi song song rồi đếm phiên và audit|
|V10 Có P1|IP khác cấu hình, mạng di động|AI truyền None cho reported_ipv4, trả NOT_REQUIRED. SQL cuối đếm đúng 3 yếu tố, không đối chiếu IP. Các hàm ở verificationService có kết quả IP riêng|AI/enrollment.py 199–215,442, 150002.145–168, P4/verificationService.ts|Có cấu hình không đồng nghĩa bắt buộc → công bố IP tùy chọn hoặc quyết định bắt buộc|Giữ cùng GPS/ảnh hợp lệ, đổi mạng giữa hai lượt độc lập|
|V11 Có P1|09:00 bắt đầu xác minh, 09:00:03 hoàn tất|Mốc kiểm tra sau nằm ngoài cửa nên không được ghi. Ra đúng 14:00 còn hợp lệ, sau đó không. Đổi ngữ cảnh hoặc policy trong thử thách bị từ chối|IN, V|Độ trễ ảnh hưởng quyền vào → hiển thị hạn và thời điểm quyết định|So hoàn tất đúng biên với sau biên|

## 6. Nhân sự, vai trò và quyền dữ liệu

Quyền dưới đây mô tả đường ứng dụng và các grant, policy, RPC trong kho. Chưa đo quyền thực trên cloud. Quyền xóa vật lý không suy ra từ quyền cập nhật hoặc ẩn nút trên giao diện.

|Mã · trạng thái · ưu tiên|Tình huống và đầu vào|Hiện trạng và điều kiện|Nguồn|Điểm cần chốt → đề xuất|Kiểm thử|
|---|---|---|---|---|---|
|H01 Có P1|Session A nhưng hồ sơ B hoặc role lạ|SessionProvider đọc id, họ tên, role và loại hồ sơ sai ID hoặc role. Không xét employees.is_active tại bước này|src/auth/SessionProvider.tsx 30–79, src/auth/rbac.ts|Vô hiệu nhân sự không đồng nghĩa khóa đăng nhập → quy định riêng|Giả lập sai hồ sơ và hồ sơ hợp lệ nhưng inactive|
|H02 Có P1|Admin quản lý nhân sự, chi nhánh, phòng ban|Đọc, tạo, cập nhật theo policy. Edge admin-create-employee kiểm Admin và chỉ tạo Employee/Manager. Admin gán chi nhánh qua RPC. Không thấy đường xóa cứng nhân viên trên luồng này|010002.124–167,252–284,010005.17–48,080002.17–19, supabase/functions/admin-create-employee/index.ts 42–107|Giữ lịch sử → ưu tiên vô hiệu hóa|Thử tạo bằng ba role, kiểm tra danh mục|
|H03 Có P1|Manager A xem người B và sửa ca A|Quản lý cần role Manager, nhân viên và chi nhánh active, phân công hiện hành. Đọc nhân sự theo has_manager_scope, quản lý mẫu và lịch trong phạm vi, sửa chuyển chi nhánh cần quyền cả hai. Employee chỉ xem lịch mình khi active|010004.86,020002.143–165,217–237,561–569,040001.580–602|Không có quyền sửa hồ sơ nhân sự như Admin → giữ|Thử đọc và đổi lịch A sang B|
|H04 Thiếu P1|Muốn Manager phụ trách A và B cùng lúc|Unique user_id khi ended_at null. RPC gán mới kết thúc mọi phân công đang mở. Danh sách UI nhiều phần tử không tạo được hai phân công hiện hành|010002.49–51,020002.190–215|Chưa hỗ trợ đa chi nhánh đồng thời → tách phạm vi quản lý khỏi nơi làm|Gán A rồi B, đếm dòng mở và quyền A|
|H05 Có P1|Employee chuyển A sang B sau khi đã chấm|Phiên giữ original_assignment_id và branch_id cũ. Employee active đọc lịch của mình, đọc phiên theo role Employee, quản lý xem theo chi nhánh của bản ghi. Lịch A tương lai không đủ điều kiện vào sau chuyển|040001.29–35,187–190,020002.564–569, IN|Tên chi nhánh cũ có thể bị giới hạn khi tra cứu → bảo toàn nhãn lịch sử|So lịch và phiên A trước/sau chuyển|
|H06 Mâu thuẫn P1|Manager chuyển nơi hoặc nhân viên chuyển khi đang OPEN|SQL ra dùng phân công gốc, vẫn cần active. RLS đọc phiên/lịch cá nhân có nhánh riêng cho Employee, Manager dựa vào quyền chi nhánh. UI cần thấy lịch và chi nhánh active|IN,040001.187,020002.564,010002.133–142|Có thể không thấy ca cũ để ra dù RPC còn điều kiện → xử lý phiên trước chuyển|So hai vai trò với phiên mở ở A|
|H07 Mâu thuẫn P1|Vô hiệu sau khi vào|IN chặn cả hai hành động. Policy phiên cá nhân Employee không kiểm active, lịch cá nhân có kiểm. Đơn của mình và snapshot cá nhân có điều kiện ID riêng|IN,040001.187,020002.564,070004.43,090006.64–76|Quyền xem sau nghỉ không đồng nhất → quyết định quyền truy cập lịch sử và cách đóng phiên|Vô hiệu giữa ca, so đọc từng nguồn và ra|
|H08 Thiếu P2|Đổi Employee thành Manager sau tuyển|RPC sửa nhân sự cập nhật tên, điện thoại, loại, ngày bắt đầu, active, phòng ban. Không thấy luồng đổi role riêng. Grant update profile được nêu cho tên và updated_at, role đặt lúc tạo|202611300001_phase1_auth.sql 41–62,010002.284,010005,080002.67–77|Chưa rõ chuyển quyền và đơn tồn → quy trình có nhật ký và nạp lại hồ sơ|Đối chiếu tham số cập nhật và profile sau sửa|
|H09 Có P1|Xem, tạo, duyệt đơn và chấm trực tiếp|Chủ đơn, đối tác, người quản lý chi nhánh có quyền đọc. Employee/Manager đủ điều kiện tạo đơn cá nhân và chấm. Admin quản lý nhưng không thuộc role chấm trực tiếp. Quyền quyết định theo R12|070004.43–56,R,B, IN|Không suy quyền duyệt từ quyền xem → giữ kiểm tra server|Đối tác đọc và thử duyệt, Admin thử vào|
|H10 Có P1|Xuất và chốt|Màn tháng có nút Excel cho Admin/Manager, Manager chuyển cá nhân/phạm vi. Employee xem cá nhân. RLS snapshot cho chủ dòng hoặc quản lý, lịch sử chốt cho quản lý, chốt/mở/xác nhận 0 chỉ Admin|P5/TimesheetScreen.tsx 38–50,82–128,090006.64–76,K|Ẩn nút không bảo mật dữ liệu đã đọc → dựa RLS|So dữ liệu được tải và thao tác ba role|

## 7. Thông báo

|Mã · trạng thái · ưu tiên|Tình huống và đầu vào|Hiện trạng và điều kiện|Nguồn|Điểm cần chốt → đề xuất|Kiểm thử|
|---|---|---|---|---|---|
|N01 Có P2|Phân mới hoặc sửa ca tương lai|Cùng SHIFT_CHANGE theo updated_at, cần changes, SCHEDULED, chưa bắt đầu, không nghỉ duyệt. SQL quét thời điểm trong 2 phút vừa qua. changes kiểm riêng với enabled|N1|Không phân biệt mới/sửa, tắt nhắc chung vẫn có thể nhận thay đổi → làm rõ tùy chọn|Tạo và sửa, đặt enabled=false, changes=true|
|N02 Thiếu P1|Hủy ca hoặc đổi người|Kế hoạch local và view SQL loại lịch không SCHEDULED. Không thấy sự kiện hủy riêng cho người cũ. Việc bỏ nhắc cũ khi đồng bộ khác thông báo hủy|N1,040001.633–652|Người cũ có thể không biết → gửi sự kiện hủy/thu hồi riêng|Hủy sau khi đã lên lịch nhắc, kiểm tra cả hai máy|
|N03 Có P2|Ca 08:00 mặc định|Nhắc 07:30, lặp 07:55 nếu bật và chưa vào. Lead 15/30/60/120, mặc định 30. Server kiểm phiên và phiên bản lịch khi gửi|N/reminders.ts 4–6,65–88,N1|Nhắc có thể trước lúc được vào → hiển thị 07:45|Thử vào 07:50 và kiểm tra nhắc 07:55|
|N04 Thiếu P2|Qua 09:00 chưa vào|Không thấy push riêng sau khi lỡ cửa vào. Dashboard khi trống hai mốc cảnh báo từ cuối ca, không phải ngay 09:00|N1,W|Có khoảng trống 09–12 → cân nhắc nhắc trước khi đóng cửa|So 09:01 và 12:00|
|N05 Có P1|Có vào, thiếu ra, hết ca 12:00|Ba mốc server 12:00, 13:45, 14:00:00.001 khi đủ điều kiện. Claim xử lý tối đa 100 nhân viên có OPEN quá hạn mỗi lượt, chuyển MISSING_CHECKOUT, không tự cộng công|090004.14–53,040001.248–262, N1|Không tự chạy chỉ vì tới hạn → giám sát lịch gọi|So trạng thái trước/sau claim và sau khi ra|
|N06 Mâu thuẫn P2|Đã bù giờ ra bằng quản lý|View nhắc ra loại một số ADJUSTMENT đã duyệt có giờ ra, không thấy loại attendance_corrections hiệu lực tại view. Bảng công có thể đã đủ giờ|090004.27–33,C,T|Có thể còn nhắc thiếu → dùng chung giờ hiệu lực|So bù quản lý và đơn MISSING_OUT ở cùng mốc nhắc|
|N07 Có P2|Gửi đơn thường hoặc có đối tác|Hộp thư dựng từ danh sách đơn. Chủ không thấy PENDING đơn thường tại đây, có đối tác thì chủ và đối tác thấy. Người duyệt thấy đơn chờ khi không cần đối tác hoặc đã đồng ý|N2,P5/service.ts 32–46|Không thấy push đơn riêng → xác nhận có cần báo ngay|So ba hộp thư trước/sau nhận lời|
|N08 Có P2|Duyệt hoặc từ chối|Hộp thư lấy trạng thái mới khi tải lại. Version theo id, status, counterpart_accepted, decided_at. Không tạo lịch sử từng bước riêng từ hàm này|N2|Không bảo đảm thông báo tức thời khi đóng → quyết định SLA|Đánh dấu đọc rồi đổi quyết định từ chờ sang từ chối|
|N09 Thiếu P2|Một tài khoản trên hai máy|Đơn lưu phiên bản đã xem bằng AsyncStorage theo uid. Sự kiện ca, tin và nhắc hợp nhất theo id, lấy 100 mới nhất, lưu tối đa 500 id đã đọc cục bộ. Chưa thấy đồng bộ cờ đọc hộp thư qua DB|N2,N/service.ts 203–229|Đọc máy A có thể vẫn mới ở B → lưu trạng thái theo user/event trên server|Đọc A rồi tải lại B|
|N10 Chưa rõ P1|Đóng app trước giờ nhắc|Native có lịch local. Expo Go trả null khi xin remote token. Push từ xa cần quyền, project ID, token đăng ký, phiên hợp lệ và dispatcher được gọi. Có xử lý ticket, receipt, retry. Chưa xác nhận môi trường chạy|N/platform.native.ts remoteToken, schedule, 090003.68–205, supabase/functions/shift-reminder-dispatch/index.ts 31–85|Có mã gửi chưa chứng minh nhận khi đóng → kiểm tra bản build thật và lịch gọi|Đối chiếu event, ticket, receipt và thiết bị đóng app|
|N11 Có P2|Quản lý bổ sung hoặc Admin thu hồi|SQL tạo thông báo điều chỉnh, đường claim riêng xét enabled và changes, sự kiện mới trong 4 phút, thiết bị và session hợp lệ, dưới 3 lần thử|090005.135–157,276–319,367–390,N/inbox.ts reminderNotice|Phân biệt với duyệt đơn → nêu rõ nguồn điều chỉnh|So áp dụng và thu hồi với tùy chọn bật/tắt|

## 8. Thứ tự xác nhận và nghiệm thu đề nghị

1. Chọn chính sách phần ngoài lịch cho G02, G07, G15 và B07. Ví dụ 08–13, nếu giới hạn công thường theo ca thì 240 phút thường và 60 phút chờ xét. Nếu giữ cách tính hiện tại thì 300 phút thường khi chưa có OT, và phải thống nhất cách phân loại lại khi duyệt.
2. Chốt định nghĩa vắng, thiếu, trễ có phép và ca hoàn thành. Dùng cùng thời điểm quan sát cho B03–B06, so cả bản Excel và các màn hình sau tải lại.
3. Kiểm tra tích hợp ưu tiên B07, R05, S07, H06–H07 và K khi mở/chốt lại. Đối chiếu ID dòng và tổng phút từng người, tránh chỉ so tổng chi nhánh.
4. Xác nhận ngưỡng GPS, mức liveness, yêu cầu IP và cam kết nhận thông báo. Đo trên thiết bị thật ở môi trường kiểm thử riêng. Không có thao tác nào thay đổi dữ liệu thật trong đợt rà soát này.
