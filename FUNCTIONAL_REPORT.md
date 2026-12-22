# FNB Attendance – Báo cáo chức năng và luồng nghiệp vụ

**Môn Phát triển ứng dụng đa nền tảng** · Phiên bản mã nguồn `1a9ccb6` · 20/12/2026

## 1. Tổng quan ứng dụng

FNB Attendance hỗ trợ doanh nghiệp dịch vụ ăn uống quản lý nhân sự làm việc theo ca tại nhiều chi nhánh. Hệ thống liên kết ba loại dữ liệu để trả lời ba câu hỏi thực tế.

- **Kế hoạch** – Ai được xếp làm tại đâu, vào ngày nào, theo mẫu ca nào?
- **Thực tế** – Người được phân ca đã vào và ra lúc nào, kết quả xác minh ra sao?
- **Công được ghi nhận** – Sau khi xét nghỉ, bổ sung, điều chỉnh và làm thêm, mỗi người được tính bao nhiêu phút trong tháng?

Ví dụ, một nhân viên có lịch 08:00–16:00 nhưng quên chấm ra. Lịch vẫn tồn tại, phiên chấm công thiếu giờ ra và người lao động có thể gửi yêu cầu bổ sung. Khi duyệt, hệ thống dùng giờ hiệu lực để tính công và vẫn có thể đối chiếu với dữ liệu gốc.

### 1.1. Người dùng và phạm vi quyền

| Vai trò | Đối tượng | Quyền chính và giới hạn |
|---|---|---|
| ADMIN (A) | Quản trị viên hệ thống | Quản lý danh mục, tài khoản và phân công chi nhánh. Điều hành lịch, duyệt yêu cầu, quản lý tin, kiểm tra công trên các chi nhánh. Có quyền thu hồi điều chỉnh hành chính và chốt/mở kỳ. Không thuộc nhóm tự chấm công. |
| MANAGER (M) | Quản lý chi nhánh | Tra cứu nhân sự, quản lý mẫu ca, lịch, công việc, đơn, công và tin trong phạm vi phụ trách. Đồng thời có lịch cá nhân, tự chấm công và gửi đơn khi đủ điều kiện. Không cấp tài khoản, không tự duyệt đơn. |
| EMPLOYEE (E) | Nhân viên toàn thời gian hoặc bán thời gian | Xem lịch và công việc của mình, chấm công, gửi đơn, phản hồi đề nghị liên quan, xem kết quả công, nhận tin và thông báo. Không tự phân lịch. |

Vai trò lấy từ `profiles.role`. Hình thức làm việc và bộ phận là thuộc tính nhân sự. Quyền quản lý còn phụ thuộc chi nhánh. Giao diện xếp lịch tự chọn phạm vi cho M khi có đúng một chi nhánh hợp lệ. Xem `src/auth/rbac.ts`, `src/phase2/access.ts`, `src/hrm/taskNavigation.ts`, `src/phase3/validation.ts` và hàm SQL `phase3_can_manage_branch`.

### 1.2. Kiến trúc và phạm vi rà soát

Ứng dụng Expo/React Native dùng Expo Router cho web và thiết bị di động. `app/_layout.tsx` gắn các thành phần dùng chung. Các tệp trong `app/` thường chỉ mở màn hình thuộc `src/`. `src/lib/supabase.ts` kết nối Supabase Auth, PostgreSQL, Storage và các hàm phía máy chủ. RPC là lời gọi hàm SQL từ ứng dụng. Dịch vụ Python trong `ai-service/app/` xử lý khuôn mặt.

| Giai đoạn | Phần hiện diện trong mã | Nơi đối chiếu |
|---|---|---|
| 1 | Phiên đăng nhập, hồ sơ, vai trò | `src/auth/`, `app/login.tsx` |
| 2 | Chi nhánh, nhân sự, bộ phận, vị trí, IP | `src/phase2/`, `src/components/branches/`, `src/hrm/` |
| 3 | Mẫu ca, lịch tuần, phân công, lịch cá nhân | `src/phase3/`, `src/components/scheduling/` |
| 4 | Chấm vào/ra, GPS, sinh trắc học, lịch sử, demo | `src/phase4/`, `ai-service/app/enrollment.py` |
| 5 | Yêu cầu, nhiệm vụ, bổ sung, điều chỉnh, chốt công, Excel | `src/phase5/`, `src/hrm/AttendanceOverview.tsx` |
| 6 | Nhắc ca, sự kiện, thông báo đẩy và truyền thông nội bộ | `src/notifications/`, `src/newsfeed/`, `supabase/functions/shift-reminder-dispatch/index.ts` |

Đánh giá tĩnh theo đường đi từ màn hình đến dịch vụ và các migration trong `supabase/migrations/`, kể cả định nghĩa cập nhật sau. Không chạy thử trên thiết bị, không truy vấn dữ liệu thật, không xác nhận cấu hình triển khai. Các script khởi tạo quản trị viên và hỗ trợ vận hành trong `scripts/` không phải màn hình dành cho người dùng.

## 2. Danh mục chức năng theo vai trò

Mã số dưới đây dùng chung với mục 3 và bảng ở mục 4. **Đã hoàn thành** nghĩa là có đường xử lý cho phạm vi mô tả trong mã. **Hoàn thành một phần** chỉ giới hạn cụ thể của bản hiện tại. **Chưa triển khai** nghĩa là chưa tìm thấy luồng cho người dùng thực hiện. Mục 3 ghi màn hình, tệp chính, thao tác và ngoại lệ của từng chức năng.

- **Cả ba vai trò** – 01–04 quản lý phiên và tài khoản, 17 theo dõi đơn theo quyền, 19 tra cứu lịch sử, 22 xem công tháng, 25 xem thông báo, 27 đọc hoặc tra cứu tin theo phạm vi.
- **Riêng ADMIN** – 06–07 cấu hình chi nhánh và bộ phận, 09–10 cấp và quản lý tài khoản, 23 quyết định chốt/mở kỳ. A còn có quyền thu hồi ở 21 và đăng toàn hệ thống ở 28.
- **ADMIN và MANAGER** – 05, 08 tra cứu tổ chức, 11–12 lập lịch, 14 giao và nhận xét việc, 17–18 xét đơn, 20–21 kiểm tra và xử lý công, 23 rà soát kỳ, 24 xuất báo cáo, 28 quản lý tin.
- **MANAGER và EMPLOYEE trong tư cách người làm ca** – 13–14 xem lịch và hoàn thành việc, 15–18 gửi hoặc phản hồi đơn, 26 cài nhắc ca, 29–33 đăng ký mẫu, xác minh và chấm công. Mục 34 chỉ mô phỏng.
- **Các giới hạn dễ nhầm** – 35–37 phân biệt cấu hình IP, đăng ký ca trống và lưu ảnh minh chứng với các nghiệp vụ đã có.

## 3. Luồng nghiệp vụ chi tiết

Mỗi mục ghi tác nhân và điều kiện trước khi thao tác. Đọc chuỗi mũi tên từ trái sang phải theo thứ tự **người dùng → giao diện → xử lý nghiệp vụ → dữ liệu → kết quả trên giao diện**. Các thao tác chỉ đọc hoặc chạy cục bộ được ghi rõ.

### 01. Đăng nhập và khôi phục phiên

**A, M, E ·** Đã được cấp tài khoản hoặc còn phiên được lưu.

Người dùng → mở `app/index.tsx` hoặc nhập email, mật khẩu ở `app/login.tsx` → `src/auth/SessionProvider.tsx` khôi phục phiên hoặc gọi `signInWithPassword` → Supabase Auth trả định danh, ứng dụng đọc `profiles` theo ID → `src/auth/authState.ts` cho phép vào `app/dashboard.tsx` khi hồ sơ hợp lệ và khớp phiên.

Sai thông tin thì báo lỗi xác thực. Trong lúc tải phải chờ. Thiếu hồ sơ, sai ID hoặc vai trò không hợp lệ thì chưa được vào trang chủ. Không có luồng tự đăng ký tài khoản công khai.

### 02. Trang chủ và trung tâm tác vụ

**A, M, E ·** Đã qua bước 01.

Người dùng → `app/dashboard.tsx` → `src/hrm/HomeScreen.tsx` chọn nội dung theo vai trò → tổng hợp hồ sơ, lịch và phiên từ `profiles`, `work_schedules`, `attendance_sessions` → M/E thấy thông tin ca cá nhân, A/M có tổng quan lịch quản lý. M có thể thấy cả hai nhóm.

Mở `app/task-center.tsx` → `src/hrm/TaskCenter.tsx` lọc danh sách từ `src/hrm/taskNavigation.ts` theo quyền và từ khóa → chọn liên kết tới màn hình tương ứng. Tìm tác vụ chạy cục bộ. Màn hình đích vẫn kiểm tra quyền nếu mở trực tiếp.

### 03. Xem hồ sơ, đổi ảnh và mật khẩu

**A, M, E ·** Có phiên hợp lệ.

Người dùng → `app/account.tsx` hoặc `app/personal-profile.tsx` → `src/hrm/AccountScreen.tsx` hiển thị thông tin và chuyển thao tác cho `src/auth/accountService.ts` → Supabase Auth/Storage → hiển thị ảnh mới hoặc thông báo kết quả.

- Chọn ảnh JPG, PNG hoặc WebP tối đa 2 MB → tải vào kho `avatars` → lưu `avatar_url` trong metadata tài khoản. Khi gỡ ảnh, xóa liên kết và thử dọn tệp cũ thuộc người dùng.
- Nhập mật khẩu hiện tại, mật khẩu mới và xác nhận → kiểm tra 8–128 ký tự, có chữ và số, khác mật khẩu cũ, trùng xác nhận → xác thực lại rồi cập nhật. Nếu sai mật khẩu hiện tại, dừng trước bước ghi.

### 04. Đăng xuất

**A, M, E ·** Đang đăng nhập.

Người dùng → `app/account.tsx` → `src/hrm/AccountScreen.tsx` gọi `signOut` của `src/auth/SessionProvider.tsx` → Supabase Auth kết thúc phiên cục bộ → trạng thái đăng nhập được cập nhật, màn hình được bảo vệ chuyển về đăng nhập. Nếu Auth báo lỗi, giao diện báo thất bại. Hồ sơ nhân sự vẫn còn.

### 05–06. Tra cứu và cấu hình chi nhánh

**A/M xem, A ghi ·** Có quyền trên chi nhánh cần xem hoặc quyền tạo mới.

1. Người dùng → `app/branches/index.tsx` → `src/components/branches/BranchListScreen.tsx` gọi `listBranches` trong `src/phase2/service.ts` → đọc `branches` → mở `app/branches/[id].tsx` để xem chi tiết. M chỉ xem dù danh sách có nút mang nhãn “Sửa chi nhánh”.
2. A → `app/branches/new.tsx` hoặc trang chi tiết → `src/components/branches/NewBranchScreen.tsx` và `src/components/branches/BranchDetailScreen.tsx` nhận mã khi tạo, tên, địa chỉ, tọa độ, bán kính và cấu hình IPv4 → kiểm tra dữ liệu qua `src/phase2/validation.ts` → thêm/cập nhật `branches` → tải lại danh sách.
3. A có thể ngừng hoạt động hoặc kích hoạt lại. Chi nhánh ngừng hoạt động ảnh hưởng đến việc xếp lịch và chấm công. Dữ liệu cũ vẫn còn.

Gợi ý địa chỉ và bản đồ dùng `src/services/geoapify.service.ts`, `src/components/branches/BranchMap.web.tsx`, `src/components/branches/BranchMap.native.tsx` và các hàm `supabase/functions/admin-places-proxy/index.ts`, `supabase/functions/admin-map-tiles/index.ts`. Xem mục 35 về IP.

### 07. Quản lý bộ phận

**A ·** Đăng nhập với quyền quản trị.

A → `app/departments.tsx` → `src/hrm/DepartmentsScreen.tsx` nhận mã, tên, mô tả và trạng thái → `src/phase2/departments.ts` đọc hoặc lưu `departments` → danh mục cập nhật. Nếu lưu lỗi, người dùng sửa dữ liệu trước khi thử lại. `employees.department_id` và `shift_departments` liên kết bộ phận với người và mẫu ca, phục vụ lọc nhân sự và xét điều kiện phân ca.

### 08. Tra cứu nhân viên

**A/M ·** Có phạm vi tra cứu hợp lệ.

Người quản lý → `app/employees/index.tsx` → `src/hrm/EmployeeListScreen.tsx` nhận từ khóa và bộ lọc như vai trò, chi nhánh, loại lao động, trạng thái, bộ phận → `src/phase2/service.ts` gọi `list_employee_directory_departments` trên `profiles`, `employees`, `branch_assignments`, `departments` → chọn một dòng để mở `app/employees/[id].tsx`.

Trang chi tiết `src/hrm/EmployeeDetailScreen.tsx` cũng nhận vai trò E, nhưng chỉ hiển thị bản ghi truy vấn được. E không có mục danh bạ quản lý. Không tìm thấy bản ghi hoặc không có quyền thì không thể sửa.

### 09. Cấp tài khoản nhân viên hoặc quản lý

**A ·** Có thông tin định danh và việc làm của người mới.

A → `app/employees/new.tsx` → `src/hrm/NewEmployeeScreen.tsx` nhận email, mật khẩu, mã nhân viên, họ tên, điện thoại, M/E, loại lao động, ngày bắt đầu, chi nhánh và bộ phận nếu chọn → `createEmployee` trong `src/phase2/service.ts` gọi `supabase/functions/admin-create-employee/index.ts` → tạo người dùng Auth rồi gọi `admin_create_employee_record` ghi `profiles`, `employees` và phân công nếu có → trả kết quả tạo hồ sơ.

Thiếu quyền, dữ liệu không hợp lệ hoặc trùng định danh có thể làm thao tác thất bại. Nếu đã tạo tài khoản Auth nhưng ghi hồ sơ lỗi, hàm có bước hoàn tác tài khoản vừa tạo. Biểu mẫu không cấp vai trò A.

### 10. Cập nhật nhân sự, phân chi nhánh và đặt lại mật khẩu

**A ·** Đã chọn hồ sơ ở mục 08.

A → `app/employees/[id].tsx` → `src/hrm/EmployeeDetailScreen.tsx` chọn thao tác → `src/phase2/service.ts` chuyển tới một trong ba nhánh → tải lại hồ sơ hoặc báo lỗi.

- Sửa họ tên, điện thoại, loại lao động, ngày bắt đầu, bộ phận, trạng thái → `admin_update_employee_record` cập nhật `profiles`, `employees`. Ngừng hoạt động ảnh hưởng điều kiện làm ca.
- Chọn chi nhánh → `admin_assign_user_to_branch` cập nhật `branch_assignments`. Phân chi nhánh xác định nơi làm việc. Muốn có ca cụ thể cần bước 12.
- Đặt mật khẩu mới → `supabase/functions/admin-reset-password/index.ts` kiểm tra người gọi, đối tượng M/E và độ phức tạp → cập nhật Auth. Không dùng chức năng này để tự đặt lại mật khẩu hoặc thay mật khẩu A khác.

### 11. Quản lý mẫu ca

**A/M ·** Có quyền quản lý chi nhánh.

Người quản lý → `app/shifts.tsx` → `src/components/scheduling/ShiftScreen.tsx` nhập mã, tên, giờ bắt đầu/kết thúc, phút nghỉ và bộ phận áp dụng → `src/phase3/validation.ts` kiểm tra trước khi `src/phase3/service.ts` gọi RPC lưu `shifts`, `shift_departments` → hiển thị thời lượng làm và trạng thái ca.

Hai mốc giờ phải khác nhau. Có hỗ trợ ca qua đêm. Phút nghỉ là số nguyên không âm, nhỏ hơn thời lượng ca. Có thể lọc, sửa, ngừng hoặc kích hoạt lại mẫu. Lịch đã lập giữ bản sao thông tin ca tại thời điểm phân.

### 12. Phân công, sửa và hủy lịch tuần

**A/M ·** Có chi nhánh hoạt động, mẫu ca phù hợp và người đủ điều kiện làm việc.

1. Người quản lý → `app/schedules.tsx` → `src/components/scheduling/ScheduleScreen.tsx` tải tuần, chi nhánh, mẫu và nhân sự qua `src/phase3/service.ts` → đọc `branches`, `branch_assignments`, `employees`, `shifts`, `shift_departments`, `work_schedules` → hiển thị lưới tuần.
2. Chọn ngày và ca → `src/components/scheduling/ScheduleForm.tsx` cho phép lập lịch đơn hoặc hàng loạt theo tổ hợp nhân viên × ngày, tối đa 200 lịch/lần. Tại ô ca, `src/components/scheduling/WeeklyShiftMatrix.tsx` và `src/hrm/AssignmentScreen.tsx` (cũng có `app/assign-employees.tsx`) cho phép thêm/bớt người.
3. Dịch vụ gọi `createSchedule`, `bulkCreateSchedules` hoặc `saveScheduleCell` → SQL kiểm tra quyền, hiệu lực phân công, bộ phận, thời gian, trùng lịch, phiên bản ca hoặc danh sách hiện tại → lưu giờ cụ thể và thông tin mẫu vào `work_schedules` → hiển thị kết quả trên tuần tương ứng.
4. Chọn lịch chưa bắt đầu và còn `SCHEDULED` → sửa bằng `updateSchedule` hoặc nhập lý do hủy 1–500 ký tự và gọi `cancelSchedule` → tải lại lịch. Giao diện kiểm tra các lịch liên quan đến công, nhiệm vụ và đơn để hạn chế gỡ khỏi ô. Nếu dữ liệu đã thay đổi, cần tải lại trước khi phân tiếp.

Đối chiếu `supabase/migrations/202612080001_weekly_cell_assignments.sql` và `supabase/migrations/202612110001_group2_account_and_scheduling_hardening.sql`.

### 13. Tra cứu lịch cá nhân và chi tiết ca

**M/E ·** Có hồ sơ cá nhân. A/M có thể mở chi tiết từ lịch quản lý.

Người dùng → `app/my-schedule.tsx` → `src/components/scheduling/PersonalScheduleScreen.tsx` gọi `listPersonalWeek` trong `src/phase3/service.ts` → đọc lịch của tài khoản và kiểm tra hiệu lực → hiển thị ca theo tuần. Chọn ca → `app/shift-details/[id].tsx` → `src/phase5/ShiftDetailsScreen.tsx` gọi `readShiftDetails` trong `src/phase5/service.ts` → ghép `work_schedules`, `shift_tasks`, `employee_requests` và dữ liệu công → hiển thị giờ, việc, đơn và thao tác được phép.

Tuần trống không phát sinh lịch mới. Người xem không phải chủ ca không được gửi đơn cá nhân cho ca đó. Ca đã nghỉ được duyệt hoặc kỳ đã chốt làm hạn chế thao tác.

### 14. Giao việc, báo hoàn thành và nhận xét

**A/M giao và đánh giá, M/E thực hiện ·** Đã có lịch.

Người quản lý → chi tiết ca ở mục 13 → nhập nhiệm vụ trước khi hết ca → `saveShiftTask` trong `src/phase5/service.ts` gọi `shift_task_save` với `ASSIGN` → thêm `shift_tasks` theo `schedule_id` → người làm thấy việc tại `app/my-tasks.tsx` do `src/hrm/HomeScreen.tsx` hiển thị.

Người được phân → mở nhiệm vụ khi ca đã bắt đầu → `COMPLETE` ghi thời điểm hoàn thành → quản lý chọn `REVIEW` và nhập nhận xét → lưu người, thời điểm duyệt và nhận xét → cập nhật trạng thái. Không thể hoàn thành thay người khác, đánh giá trước khi xong hoặc đánh giá lại cùng bản ghi. Xem `supabase/migrations/202612070004_phase5_shift_workflow.sql`.

### 15. Gửi yêu cầu từ lịch đã phân

**M/E ·** Là chủ lịch `SCHEDULED`, còn trong thời hạn tương ứng.

Người làm ca → chi tiết ca → `app/shift-request/[id]/[kind].tsx` → `src/phase5/ShiftRequestScreen.tsx` tải lựa chọn qua `shiftRequestOptions`, kiểm tra bằng `src/phase5/requestPolicy.ts` → `submitRequest` trong `src/phase5/service.ts` gọi `employee_shift_request_create` → lưu `employee_requests` liên kết `work_schedules` → hiển thị trạng thái chờ.

| Loại yêu cầu | Thao tác và điều kiện | Tác động khi được duyệt |
|---|---|---|
| Xin nghỉ ca | Trước giờ bắt đầu, có thể đề xuất người thay | Ghi nhận nghỉ, xử lý lịch người thay nếu có |
| Đổi ca | Trước ca, chọn ca đối ứng của người khác | Hủy các phân công cũ và tạo phân công hoán đổi |
| Nhờ làm thay | Trước ca, chọn người nhận | Chuyển ca sang người nhận bằng lịch thay thế |
| Xoay ca trong ngày | Trước ca, chọn mẫu ca khác | Cập nhật lịch cùng ngày theo mẫu được duyệt |
| Xin đi muộn | Gửi trước ca, giờ vào đề xuất nằm trong ca | Ghi nhận đi muộn có phép |
| Xin về sớm | Trước khi kết thúc, giờ ra sau hiện tại và nằm trong ca | Ghi nhận về sớm có phép |
| Xin ra ngoài | Khoảng ra và quay lại theo đúng thứ tự, trong ca, bắt đầu sau hiện tại | Khoảng được duyệt tham gia tính thời gian vắng |
| Điều chỉnh chấm công | Từ chi tiết ca sau giờ kết thúc, giao diện chuyển sang mục 18 | Giờ được duyệt tham gia tính công |

Nghỉ, muộn, sớm và ra ngoài có thể kèm ảnh. `src/phase5/RequestImageField.tsx` và `src/phase5/requestAttachments.ts` tải tệp lên kho `request-attachments`, lưu đường dẫn để xem qua `src/phase5/RequestImagePreview.tsx`. Kiểm tra thời gian và đơn đang tồn tại có thể ngăn gửi trùng.

### 16. Phản hồi đề nghị liên quan đến đồng nghiệp

**M/E ·** Là người được chỉ định trong đơn đang chờ và chưa phản hồi.

Người nhận → `app/requests.tsx` hoặc `app/request-details/[id].tsx` → `src/phase5/BusinessScreen.tsx` gọi `respondToRequest` trong `src/phase5/service.ts` → `employee_request_respond` kiểm tra `employee_requests`, `work_schedules` và điều kiện của hai người → cập nhật trạng thái.

Từ chối kết thúc đề nghị. Đồng ý chuyển sang chờ quản lý, lịch chưa đổi ngay. Với đổi ca và nhờ làm thay, hai người phải được phân cùng bộ phận. Lịch đã thay đổi hoặc người nhận không còn hợp lệ có thể làm phản hồi thất bại. Xem `supabase/migrations/202612100001_same_department_shift_requests.sql`.

### 17. Theo dõi, duyệt hoặc từ chối yêu cầu

**M/E xem đơn liên quan, A/M xét duyệt ·** Đơn còn chờ để ra quyết định.

Người dùng → `app/requests.tsx` → `src/phase5/BusinessScreen.tsx` gọi `listRequests` → đọc `employee_requests` theo quyền → lọc và mở `app/request-details/[id].tsx`. Người duyệt kiểm tra lý do, thời gian, ảnh nếu có, phản hồi đồng nghiệp và ca liên quan → `decideRequest` trong `src/phase5/service.ts` gọi `employee_request_decide` → lưu quyết định, cập nhật lịch nếu nghiệp vụ yêu cầu → giao diện trả `APPROVED` hoặc `REJECTED`.

Người gửi và người được đề nghị không tự quyết định đơn mà mình tham gia. Khi duyệt, máy chủ kiểm tra phạm vi, sự đồng ý cần thiết và phiên bản lịch. Nếu đơn đã xử lý hoặc lịch đã đổi thì không áp dụng lại. Từ chối không tạo lịch thay thế. Đơn bổ sung của M cần A duyệt.

### 18. Bổ sung công và giải quyết trường hợp thiếu lịch

**M/E gửi, A/M xét theo mục 17 ·** Có giờ thực tế cần đối chiếu, có thể thiếu cả lịch.

1. Người làm → `app/supplemental-attendance.tsx` → `src/phase5/SupplementalAttendanceScreen.tsx` nhận ca có sẵn hoặc ngày và chi nhánh đủ điều kiện → chọn bổ sung giờ vào, giờ ra, cả hai, điều chỉnh giờ, làm thêm hoặc bổ sung ca chưa phân. Danh sách nằm ở `src/phase5/supplementalAttendance.ts`.
2. Nhập giờ, lý do và ảnh tùy chọn → kiểm tra thứ tự thời gian, dữ liệu gốc và chi nhánh. Khi thiếu giờ ra mà chưa biết ca, `supplementalCheckoutOptions` tra cứu các phương án phù hợp.
3. `submitSupplementalRequest` trong `src/phase5/service.ts` gọi `employee_supplemental_request_create` → lưu loại bổ sung, giờ đề xuất và thông tin ghép ca trong `employee_requests` → người duyệt xem và xác định lịch phù hợp khi cần.
4. Duyệt → bảng công sử dụng phần bổ sung có hiệu lực, có thể có dòng công ngoài lịch. Chờ hoặc từ chối thì chưa cộng phần đề xuất. Không tự tạo lần quét khuôn mặt cho giờ bổ sung.

Xem `supabase/migrations/202612090001_supplemental_attendance.sql` và `supabase/migrations/202612090002_supplemental_schedule_resolution.sql`.

### 19. Xem kết quả và lịch sử chấm công

**A/M/E ·** Có phiên hợp lệ. E xem cá nhân, A/M có thêm bộ lọc người trong phạm vi.

Người dùng → `app/attendance-history.tsx` → `src/phase4/AttendanceHistoryScreen.tsx` gọi `src/phase4/historyService.ts` và `src/phase5/service.ts` → đọc `attendance_sessions`, `work_schedules`, `branches`, các đơn và `attendance_corrections` → hiển thị giờ vào/ra, trạng thái, phần công bổ sung và điều chỉnh theo tháng.

Dùng bộ lọc để thu hẹp kết quả, mở chi tiết ca, đơn hoặc lịch sử thu hồi. Phiên thiếu giờ ra cần được phân biệt với phiên hoàn tất. Không suy ra giờ ra thực tế từ giờ kết thúc theo kế hoạch.

### 20–21. Bảng công tuần và điều chỉnh hành chính

**A/M ·** Có quyền với chi nhánh. M chỉ điều chỉnh cho E, A có thể xử lý cả M. Không tự điều chỉnh.

Người quản lý → `app/attendance-overview.tsx` → `src/hrm/AttendanceOverview.tsx` và `src/hrm/attendanceWeek.ts` dựng bảng theo người và ngày → `loadTimesheetRange` trong `src/phase5/service.ts` ghép lịch, phiên và quyết định → chọn ô để đối chiếu công hoặc phân ca khi được phép.

Chọn bổ sung/điều chỉnh → `src/phase5/AttendanceCorrectionPanel.tsx` nhận loại, mốc giờ và lý do → `src/phase5/attendanceCorrections.ts` gọi `attendance_correction_apply` → lưu `attendance_corrections` → hiển thị công trước và sau. Đây là thao tác quản lý trực tiếp, tách khỏi đơn do nhân viên lập.

Khi cần thu hồi, A chọn bản ghi hiệu lực, nhập lý do và xác nhận → `attendance_correction_revoke` ghi lịch sử thu hồi → tính lại công. Kỳ đã khóa, sai đối tượng hoặc dữ liệu đã thay đổi có thể ngăn thao tác. Xem `supabase/migrations/202612090005_administrative_attendance.sql`.

### 22. Tính công và xem hiệu quả làm việc theo tháng

**A/M/E ·** Chọn tháng và phạm vi hợp lệ. E xem mình, M chuyển giữa cá nhân và quản lý, A xem theo phạm vi quản trị.

Người dùng → `app/timesheet.tsx` → `src/phase5/BusinessScreen.tsx` gọi `loadTimesheet` trong `src/phase5/service.ts` → đọc lịch, phiên, đơn, điều chỉnh và `timesheet_snapshot_rows` → `src/phase5/timesheet.ts` tổng hợp kết quả và trả các dòng chi tiết.

1. Xác định ca nghỉ đã duyệt và giờ hiệu lực từ dữ liệu chấm công hoặc điều chỉnh được áp dụng.
2. Với khoảng giờ hợp lệ, loại thời gian ra ngoài được duyệt và trừ phút nghỉ của ca. Không ghi số phút âm.
3. Cộng phần làm thêm hoặc ngoài lịch được chấp nhận, loại khoảng trùng khi tổng hợp. Gắn nhãn muộn, sớm, thiếu công hoặc có phép theo dữ liệu.
4. Với dòng đã chốt, dùng số liệu lưu tại phiên bản chốt. Báo cáo tổng hợp thời gian công, chưa có nghiệp vụ tính tiền lương.

### 23. Rà soát, chốt và mở khóa bảng công

**A/M rà soát, A quyết định ·** Chọn chi nhánh và tháng cụ thể tại `app/timesheet.tsx`.

Người quản lý → `src/phase5/TimesheetClosingToolbar.tsx` → `src/phase5/timesheetClosing.ts` gọi `timesheet_review` → đọc tình trạng kỳ và các vấn đề → giao diện liệt kê phiên mở, ca chưa kết thúc, thiếu công, đơn chờ hoặc trùng khoảng giờ.

- Mở bản ghi cần giải quyết. Với thiếu công, A có thể nhập lý do xác nhận không tính công qua `timesheet_confirm_zero`.
- Khi tháng đã qua và hết vướng mắc, A xác nhận tổng hợp → `timesheet_set_closed` kiểm tra phiên bản → ghi `timesheet_periods`, `timesheet_snapshot_rows`, `timesheet_closing_history` → hiển thị kỳ khóa và phiên bản.
- A muốn mở lại phải nhập lý do. Hệ thống ghi sự kiện mở khóa để có thể đối chiếu khi chốt lại. Xem `supabase/migrations/202612090006_monthly_timesheet_closing.sql`.

### 24. Xuất Excel

**A/M ·** Đã tải dữ liệu tháng ở mục 22 hoặc có kỳ chốt rỗng được giao diện cho phép xuất.

Người quản lý → chọn “Xuất Excel” tại `app/timesheet.tsx` → `src/phase5/BusinessScreen.tsx` chuyển dữ liệu đã lọc và lịch sử chốt sang `src/phase5/attendanceWorkbook.ts` → tạo tệp XLSX gồm **Tổng hợp công**, **Chi tiết chấm công**, **Lịch sử điều chỉnh** → `src/phase5/export.ts` tải trên web, `src/phase5/export.native.ts` ghi tệp và mở chia sẻ trên thiết bị.

Không ghi lại giờ công khi xuất. Nút xuất bị khóa lúc tải/đang xuất. Thiết bị cần hỗ trợ chia sẻ để hoàn tất bước chuyển tệp.

### 25. Xem và xử lý thông báo trong ứng dụng

**A/M/E ·** Đã đăng nhập. Nội dung phụ thuộc vai trò và người nhận.

Người dùng → biểu tượng thông báo trong `src/hrm/AppShell.tsx` → `app/notifications.tsx` dùng `src/phase5/BusinessScreen.tsx`, `src/hrm/notificationRules.ts` và `src/notifications/service.ts` → kết hợp đơn liên quan từ `employee_requests`, sự kiện `shift_notification_events`, `announcement_notifications` và lịch sử trên máy → hiển thị mục mới, đã đọc và đường dẫn tới nội dung.

Chọn thông báo để xem chi tiết hoặc đánh dấu đã đọc. Danh sách mã nhắc đã đọc lưu theo tài khoản trong AsyncStorage. Trạng thái đọc bài viết ở mục 27 được ghi riêng trên máy chủ. Nếu đối tượng không còn truy cập được, liên kết không cấp thêm quyền.

### 26. Cài đặt và gửi nhắc ca

**M/E ·** Có lịch, thiết bị hỗ trợ và cho phép nhận thông báo để hiện nhắc ngoài ứng dụng.

1. Người dùng → `app/notification-settings.tsx` → `src/notifications/NotificationSettingsScreen.tsx` chọn bật/tắt, nhắc trước 15, 30, 60 hoặc 120 phút, lặp và thay đổi lịch → `src/notifications/service.ts` lưu `shift_notification_preferences` → hiển thị cấu hình và cho phép thử nhắc.
2. `src/notifications/ReminderRuntime.tsx` đồng bộ theo phiên → `src/notifications/reminders.ts` đối chiếu `work_schedules`, đơn nghỉ và `attendance_sessions` → lên lịch nhắc vào ca, cuối ca, trước hạn chấm ra 15 phút hoặc khi thiếu giờ ra.
3. Với thiết bị hỗ trợ, `src/notifications/platform.native.ts` đăng ký token → `private.shift_push_devices` và `private.shift_push_deliveries` hỗ trợ gửi từ xa qua `supabase/shift-reminder-cron.sql` và `supabase/functions/shift-reminder-dispatch/index.ts` → người dùng nhận và mở nội dung liên quan.

Expo Go dùng nhắc cục bộ. Gửi từ xa cần bản dựng, cấu hình push và tác vụ máy chủ phù hợp. Web có cách xử lý riêng tại `src/notifications/platform.ts`. Chưa xác nhận việc gửi khi đóng ứng dụng trên thiết bị thật.

### 27–28. Đọc và quản lý bảng tin nội bộ

**M/E nhận tin phù hợp, A/M quản lý ·** Có bài đã đăng đúng đối tượng hoặc có quyền biên tập.

- Người đọc → `app/newsfeed/index.tsx` → `src/newsfeed/NewsFeedScreen.tsx` tìm theo từ khóa, danh mục và chế độ xem → `src/newsfeed/service.ts` gọi `news_feed` đọc `internal_announcements` → mở `app/newsfeed/[id].tsx` qua `src/newsfeed/NewsDetailsScreen.tsx`. Với người nhận hợp lệ, `news_mark_read` cập nhật `announcement_reads` và số chưa đọc.
- Người quản lý → `app/newsfeed/compose.tsx` → `src/newsfeed/NewsComposeScreen.tsx` nhập tiêu đề, danh mục, nội dung, ảnh nếu có, đối tượng và tùy chọn ghim/quan trọng/gửi thông báo → `news_save` lưu nháp hoặc đăng sau xác nhận → ghi bài, `announcement_history` và thông báo nếu chọn → hiện bài đúng phạm vi.
- A có thể chọn toàn hệ thống. M quản lý theo chi nhánh phụ trách, có thể giới hạn đến bộ phận. Có thể sửa, ghim, bỏ ghim, gỡ bài, xem lịch sử và danh sách người đọc. Sai phạm vi hoặc phiên bản bài cũ có thể khiến thao tác bị từ chối. Gỡ chuyển sang `ARCHIVED`.

Đối chiếu `supabase/migrations/202612090007_internal_newsfeed.sql`. A vào bảng tin theo quyền quản trị, không mặc định là người nhận mọi thông báo nhân viên.

### 29. Đăng ký, xem trạng thái và xóa mẫu khuôn mặt

**M/E ·** Đã đăng nhập, đồng ý sử dụng camera. Cần dịch vụ đăng ký hoạt động để lưu mẫu.

Người dùng → `app/face-enrollment.tsx` → `src/phase4/FaceEnrollmentScreen.tsx` tra trạng thái bằng `my_face_enrollment_status` → khi chưa đăng ký, xác nhận đồng ý và chụp qua `src/phase4/FaceCamera.tsx` → `src/phase4/enrollmentService.ts` gửi ảnh đến `/enrollment` → `ai-service/app/enrollment.py` và `ai-service/app/face_service.py` xử lý khuôn mặt → lưu mẫu đặc trưng trong `biometric_private.face_enrollments`, quản lý phiên bản qua `biometric_private.enrollment_revisions` → cập nhật trạng thái trên màn hình.

Đã có mẫu thì có thể xóa bằng `delete_my_face_enrollment` trước khi đăng ký lại. Nếu thiếu `EXPO_PUBLIC_ENROLLMENT_ORIGIN`, giao diện có thể chuẩn bị/chụp thử nhưng không gửi đăng ký. Từ chối quyền camera, không nhận diện được một khuôn mặt phù hợp hoặc dịch vụ lỗi thì không xác nhận thành công.

### 30. Chụp ảnh xác minh, kiểm tra khuôn mặt và vị trí

**M/E ·** Có mẫu đã đăng ký, ca thuộc tài khoản, phiên hợp lệ và quyền camera/vị trí. Dùng chung cho cả vào và ra.

1. Người dùng → `app/attendance.tsx` → `src/phase4/AttendanceScreen.tsx` và `src/phase4/useAttendanceCapture.ts` chọn hành động → `src/phase4/enrollmentService.ts` xin thử thách tại `/attendance-mvp/{schedule}/{action}` → dịch vụ Python gắn mã thử thách với người, lịch, thao tác và phiên bản mẫu.
2. `src/phase4/FaceCamera.tsx` tự chụp theo hướng dẫn → gửi khung hình kèm mã thử thách → `ai-service/app/liveness.py` quản lý hạn 90 giây và việc tái sử dụng ảnh. Mã hiện phát **một tư thế nhìn thẳng**. `verify_liveness` trong `ai-service/app/face_service.py` phát hiện một khuôn mặt, kiểm tra dấu hiệu giả mạo và so khớp 1:1 với mẫu của chính tài khoản. Không có bước bắt buộc quay trái/phải trong cấu hình này.
3. `src/phase4/location.ts` lấy vị trí khi ứng dụng đang hoạt động → gửi mẫu GPS ở bước `/submit` → `ai-service/app/enrollment.py` gọi `biometric_private.attendance_mvp_finish` → SQL đối chiếu `branches` và ba kết quả GPS, khuôn mặt, kiểm tra người thật trong `private.attendance_verification_results` → trả quyết định cho mục 31 hoặc 32.
4. Ảnh không khớp, nghi giả mạo, thử thách quá hạn hoặc thay đổi mẫu thì phải xác minh lại. SQL từ chối vị trí bị đánh dấu giả, tọa độ sai, độ sai số ngoài khoảng (0, 200] mét, mẫu cũ quá 30 giây hoặc đi trước giờ quyết định quá 5 giây, thiếu tọa độ chi nhánh hoặc ngoài bán kính.

**Giới hạn minh chứng.** Ảnh chụp được dùng để xử lý xác minh. Không thấy chức năng lưu album ảnh vào/ra cho quản lý xem lại. Ảnh đại diện, mẫu sinh trắc và ảnh đính kèm đơn là ba loại dữ liệu riêng. Đây là luồng MVP với mức bảo đảm giới hạn.

### 31. Chấm công vào (check-in)

**M/E ·** Đã đến ngày làm việc, nhân sự và chi nhánh hoạt động, có phân công hợp lệ, lịch chưa hủy và chưa chấm vào.

Người làm → thẻ `src/hrm/DashboardAttendanceCard.tsx` hoặc `app/attendance.tsx` → `src/phase4/checkInService.ts` đọc `work_schedules`, `branch_assignments`, `employees`, `branches`, `attendance_sessions` → `src/phase4/checkIn.ts` xác định ca và khả năng chấm → thực hiện mục 30 → `private.attendance_submit` kiểm tra lại theo giờ máy chủ → tạo `attendance_sessions` trạng thái `OPEN`, lưu giờ vào, phân loại và hạn ra → giao diện hiện kết quả và tải lại phiên.

Theo chính sách khởi tạo, cửa sổ mở trước ca 15 phút, đến tối đa 60 phút sau giờ bắt đầu và phải còn trước giờ kết thúc. Vào trước giờ được đánh dấu sớm, quá 5 phút sau giờ bắt đầu là muộn. Đã vào ca này hoặc có phiên khác đang mở thì không tạo phiên mới.

### 32–33. Chấm công ra (check-out) và xử lý kết quả

**M/E ·** Có phiên `OPEN` đúng ca. Giờ ra phải sau giờ vào và chưa quá hạn.

Người làm → `app/attendance.tsx` → `src/phase4/checkout.ts` và `src/phase4/checkoutService.ts` đối chiếu phiên, đơn và điều chỉnh → thực hiện lại mục 30 với `CHECK_OUT` → SQL cập nhật đúng `attendance_sessions` sang `COMPLETED`, ghi `checked_out_at` và phân loại sớm/đúng giờ/muộn so với cuối ca → `src/phase4/useAttendanceCapture.ts` trả kết quả và làm mới trạng thái, có thể xem lại ở mục 19.

- Theo chính sách khởi tạo, hạn ra là cuối ca cộng 120 phút. Không có phiên, đã ra hoặc đã quá hạn thì không ghi ra lần nữa. Trường hợp `MISSING_CHECKOUT` có thể chuyển sang mục 18.
- Nếu phản hồi không rõ ràng, ứng dụng có nhánh đọc lại phiên để đối chiếu. Việc camera chụp xong chưa đủ để kết luận đã ghi công. Quyết định và sự kiện được theo dõi qua `private.attendance_requests`, `private.attendance_challenges`, `private.attendance_session_audit`.

**Ví dụ cho sơ đồ** – Ca 08:00–16:00 cho phép vào từ 07:45 đến 09:00. Vào lúc 08:06 bị ghi muộn. Nếu đã vào hợp lệ, hạn chấm ra là 18:00. Các mốc lấy từ `supabase/migrations/202612040001_phase4a_attendance.sql` và logic quyết định tại `supabase/migrations/202612150002_phase4_practical_gps_policy.sql`.

### 34. Mô phỏng chấm công

**M/E ·** Mở tuyến `app/attendance-demo.tsx` khi đã đăng nhập.

Người dùng → `src/phase4/AttendanceDemoScreen.tsx` → tiến từng bước xác minh giả lập bằng `src/phase4/attendanceDemo.ts` → lưu trạng thái trong bộ nhớ màn hình → hiện kết quả vào/ra mô phỏng. Không ghi `attendance_sessions`. Chỉ dùng minh họa giao diện.

### 35–37. Những chức năng cần phân biệt khi trình bày

- **35. Wi‑Fi/IP** – A có thể khai báo IPv4 tại `src/components/branches/WifiIpInput.tsx` và lưu cấu hình vào `branches`. Có mã đối chiếu tại `src/phase4/verificationService.ts` và `supabase/functions/attendance-verify/index.ts`. Tuy nhiên, luồng ghi công ở mục 30 trả `ipv4_evidence_source = NOT_REQUIRED`. Migration `supabase/migrations/202612150002_phase4_practical_gps_policy.sql` yêu cầu ba yếu tố. Không mô tả đúng Wi‑Fi là điều kiện bắt buộc.
- **36. Tự đăng ký ca trống** – Chưa thấy màn hình công bố ca trống hoặc RPC để nhân viên tự nhận ca. `app/my-schedule.tsx` đọc lịch đã phân. `app/assign-employees.tsx` dành cho A/M. Mục 15–16 là yêu cầu thay đổi lịch có sẵn.
- **37. Xem lại ảnh check-in/check-out** – `src/phase4/AttendanceHistoryScreen.tsx` hiển thị dữ liệu công. Không thấy đường dẫn ảnh camera gắn với từng phiên để mở lại. Có thể xem ảnh hồ sơ đơn từ `src/phase5/RequestImagePreview.tsx` nếu người gửi có đính kèm và người xem có quyền.

## 4. Bảng tổng hợp chức năng theo vai trò

A = ADMIN, M = MANAGER, E = EMPLOYEE. Các mục có nhiều tác nhân phân biệt người gửi, người thực hiện và người duyệt theo mục 3.

| STT | Chức năng | Vai trò sử dụng | Mô tả ngắn | Trạng thái |
|---|---|---|---|---|
| 01 | Đăng nhập và khôi phục phiên | A, M, E | Xác thực và tải hồ sơ đúng tài khoản | Đã hoàn thành |
| 02 | Trang chủ và tác vụ | A, M, E | Xem tổng quan, tìm chức năng theo quyền | Đã hoàn thành |
| 03 | Hồ sơ cá nhân | A, M, E | Xem thông tin, thay/gỡ ảnh, đổi mật khẩu | Đã hoàn thành |
| 04 | Đăng xuất | A, M, E | Kết thúc phiên trên thiết bị | Đã hoàn thành |
| 05 | Tra cứu chi nhánh | A, M | Xem địa chỉ và cấu hình | Đã hoàn thành |
| 06 | Quản lý chi nhánh | A | Tạo, sửa, đổi trạng thái, đặt tọa độ và bán kính | Đã hoàn thành |
| 07 | Quản lý bộ phận | A | Tạo, sửa, đặt trạng thái danh mục | Đã hoàn thành |
| 08 | Danh bạ nhân viên | A, M | Tìm, lọc và xem hồ sơ trong phạm vi | Đã hoàn thành |
| 09 | Cấp tài khoản | A | Tạo người dùng M/E và hồ sơ | Đã hoàn thành |
| 10 | Quản lý hồ sơ nhân sự | A | Cập nhật, phân chi nhánh, đặt lại mật khẩu | Đã hoàn thành |
| 11 | Mẫu ca | A, M | Đặt giờ, nghỉ, bộ phận và trạng thái | Đã hoàn thành |
| 12 | Xếp lịch tuần | A, M | Phân đơn, hàng loạt, theo ô, sửa và hủy | Đã hoàn thành |
| 13 | Lịch cá nhân | M, E | Xem tuần và chi tiết ca | Đã hoàn thành |
| 14 | Công việc trong ca | A, M, E | A/M giao và đánh giá, người làm báo xong | Đã hoàn thành |
| 15 | Đề nghị thay đổi ca hoặc giờ | M, E | Xin nghỉ, đổi, thay, xoay, muộn, sớm, ra ngoài | Đã hoàn thành |
| 16 | Phản hồi đồng nghiệp | M, E | Chấp nhận hoặc từ chối tham gia | Đã hoàn thành |
| 17 | Trung tâm yêu cầu | A, M, E | Theo dõi đơn, A/M quyết định theo quyền | Đã hoàn thành |
| 18 | Bổ sung chấm công | M, E gửi, A/M duyệt | Bù giờ thiếu, sửa giờ, thêm giờ hoặc ca | Đã hoàn thành |
| 19 | Lịch sử công | A, M, E | Tra cứu theo tháng và mở chi tiết | Đã hoàn thành |
| 20 | Bảng chấm công tuần | A, M | Đối chiếu theo người và ngày | Đã hoàn thành |
| 21 | Điều chỉnh hành chính | A, M | Ghi điều chỉnh, chỉ A được thu hồi | Đã hoàn thành |
| 22 | Hiệu quả làm việc | A, M, E | Xem thời gian được tính công theo tháng | Đã hoàn thành |
| 23 | Chốt bảng công | A, M | A/M rà soát, A xác nhận không tính công và khóa/mở | Đã hoàn thành |
| 24 | Xuất Excel | A, M | Tải hoặc chia sẻ báo cáo XLSX | Đã hoàn thành |
| 25 | Hộp thông báo | A, M, E | Xem, đánh dấu đã đọc, mở nội dung | Đã hoàn thành |
| 26 | Nhắc ca và push | M, E | Có nhắc cục bộ, push phụ thuộc bản dựng và máy chủ | Hoàn thành một phần |
| 27 | Đọc và tra cứu tin | A, M, E | Xem bài theo quyền, ghi nhận người đọc hợp lệ | Đã hoàn thành |
| 28 | Biên tập bảng tin | A, M | Soạn, đăng, ghim, gỡ và xem lịch sử | Đã hoàn thành |
| 29 | Quản lý mẫu khuôn mặt | M, E | Đăng ký, kiểm tra trạng thái và xóa mẫu | Đã hoàn thành |
| 30 | Xác minh chấm công | M, E | GPS và so khớp 1:1, chống giả mạo một ảnh ở mức MVP | Hoàn thành một phần |
| 31 | Chấm công vào | M, E | Mở phiên đúng ca, ghi giờ và phân loại | Đã hoàn thành |
| 32 | Chấm công ra | M, E | Đóng phiên trong hạn, ghi giờ ra | Đã hoàn thành |
| 33 | Xem kết quả tức thời | M, E | Nhận kết quả hoặc lỗi và đối chiếu phiên | Đã hoàn thành |
| 34 | Demo chấm công | M, E | Mô phỏng cục bộ, không ghi giờ thật | Đã hoàn thành |
| 35 | Đối chiếu IP chi nhánh | A cấu hình, M/E liên quan | Có cấu hình và mã so sánh, không bắt buộc khi ghi công | Hoàn thành một phần |
| 36 | Tự đăng ký ca trống | Chưa có | Chỉ có phân lịch và đề nghị đổi lịch | Chưa triển khai |
| 37 | Kho ảnh vào/ra để xem lại | Chưa có | Camera phục vụ xác minh | Chưa triển khai |

## 5. Đề xuất sơ đồ nghiệp vụ

### 5.1. Use Case Diagram

Đặt biên hệ thống là **FNB Attendance**, gồm ứng dụng và phần xử lý máy chủ của dự án. Dùng ba tác nhân chính A, M và E. Có thể dùng tác nhân khái quát “Người dùng” cho 01–04, 19, 22, 25 và 27. M có cả nghiệp vụ làm ca và nghiệp vụ quản lý. Không vẽ M kế thừa toàn bộ quyền A.

| Sơ đồ con | Liên kết tác nhân và ca sử dụng |
|---|---|
| Tài khoản và nhân sự | A quản trị 06–07, 09–10. A/M tra cứu 05, 08. Cả ba thực hiện 01–04. |
| Ca và nhiệm vụ | A/M quản lý 11–12, giao và đánh giá việc. M/E xem 13 và hoàn thành việc ở 14. |
| Yêu cầu | M/E tạo 15, 18. Đồng nghiệp phản hồi 16. A/M xét 17. |
| Chấm công | M/E đăng ký mẫu 29, thực hiện 31–32, xem 33 và 19. A/M đối chiếu 19–21. |
| Báo cáo | Cả ba xem 22 theo phạm vi. A/M rà soát và xuất 23–24. Chỉ A chốt/mở kỳ. |
| Truyền thông | Cả ba xem 25, 27. M/E cài 26. A/M biên tập 28. |

Dùng `<<include>>` từ chấm vào và chấm ra đến xác minh 30. Đăng ký mẫu là điều kiện trước, không lặp lại mỗi lần chấm. Có thể dùng `<<extend>>` cho đính kèm ảnh khi lập đơn hỗ trợ ảnh. Nếu vẽ riêng ứng dụng khách, có thể thêm Supabase, dịch vụ xác minh và dịch vụ thông báo đẩy làm tác nhân hỗ trợ. Không đưa 36–37 vào sơ đồ hiện trạng.

### 5.2. Activity Diagram

| Ưu tiên | Hoạt động | Nhánh quyết định nên thể hiện |
|---|---|---|
| 1 | Vào và ra ca | Có phiên mở? Đúng cửa sổ? Đã có mẫu? Xác minh đạt? Còn hạn ra? Kết thúc ở mở phiên, hoàn tất, từ chối hoặc thiếu giờ ra. |
| 2 | Phân lịch tuần | Chọn ca → lọc người → chọn ngày → kiểm tra xung đột và phiên bản → lưu hoặc chọn lại. |
| 3 | Đổi ca giữa hai người | Cùng bộ phận? Đồng nghiệp đồng ý? Quản lý duyệt? Lịch còn nguyên? Tạo lịch thay thế hoặc kết thúc không đổi lịch. |
| 4 | Quên giờ ra | Chọn ngày → tìm ca phù hợp → gửi giờ và lý do → xét đúng thẩm quyền → tính lại công hoặc giữ nguyên. |
| 5 | Chốt tháng | Chọn tháng đã qua → rà soát lỗi → xử lý thiếu công/đơn chờ → chốt → xuất Excel. Mở khóa là nhánh riêng có lý do. |
| 6 | Cấp tài khoản | Xác thực A → tạo Auth → ghi hồ sơ → thành công hoặc hoàn tác khi ghi lỗi. |
| 7 | Đăng nhập | Khôi phục phiên hoặc nhập thông tin → kiểm tra hồ sơ khớp ID → vào trang chủ hoặc dừng và báo lỗi. |

### 5.3. Sequence Diagram

| Luồng | Các đối tượng theo thứ tự gọi và thông điệp chính |
|---|---|
| Xác thực | Người dùng → Login → SessionProvider → Supabase Auth → profiles → SessionProvider → Dashboard. Dùng `alt` cho sai mật khẩu hoặc thiếu hồ sơ. |
| Tạo nhân viên | A → NewEmployeeScreen → phase2/service → admin-create-employee → Auth → admin_create_employee_record → giao diện. |
| Xếp lịch | A/M → ScheduleScreen → AssignmentScreen → phase3/service → phase3_save_schedule_cell → work_schedules → tải lại tuần. |
| Chấm công thật | M/E → AttendanceScreen → useAttendanceCapture → enrollmentService → API Python → FaceService → attendance_mvp_finish → attendance_submit → attendance_sessions → biên nhận. Tách ba thông điệp xin thử thách, gửi ảnh, gửi GPS. |
| Đổi ca | Người gửi → ShiftRequestScreen → employee_shift_request_create → đồng nghiệp qua BusinessScreen → employee_request_respond → quản lý → employee_request_decide → work_schedules → lịch mới. |
| Bổ sung giờ ra | Người làm → SupplementalAttendanceScreen → employee_supplemental_request_create → employee_requests → người duyệt → employee_request_decide → loadTimesheet → giao diện tháng. |
| Chốt và xuất | A → TimesheetClosingToolbar → timesheet_review → timesheet_set_closed → timesheet_snapshot_rows → BusinessScreen → attendanceWorkbook → tải/chia sẻ. |
| Nhắc ca | ReminderRuntime → notifications/service → lịch và tùy chọn → bộ lập lịch thiết bị. Vẽ nhánh riêng cho cron → shift-reminder-dispatch → dịch vụ push → thiết bị. |

Nếu dung lượng báo cáo hạn chế, ưu tiên ba sơ đồ tuần tự **xếp lịch, chấm công thật và bổ sung giờ ra**. Ba luồng này nối kế hoạch, dữ liệu thực tế và kết quả công, đồng thời thể hiện cách hệ thống xử lý một ngoại lệ thường gặp.
