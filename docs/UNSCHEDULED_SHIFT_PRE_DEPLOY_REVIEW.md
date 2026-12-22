# Rà soát trước triển khai: Ca phát sinh

Ngày 22/12/2026 · Rà soát mã và preflight Production chỉ đọc · Chưa áp dụng migration lên Supabase Cloud

## Kết luận

**Chưa áp dụng migration lên Production.** Cấu trúc migration và luồng cốt lõi có các chốt bảo vệ đáng kể: ghi phiên và yêu cầu trong cùng giao dịch, kiểm tra quyền ở RPC, khóa kỳ công, giữ snapshot đã chốt, và chỉ tính công sau khi duyệt. Preflight ban đầu phát hiện thiếu file migration `202612100002`; đã khôi phục đúng file từ snapshot Git local và xác minh hash trùng khớp. Migration list hiện khớp hoàn toàn, dry-run chỉ liệt kê đúng hai migration Ca phát sinh. Tuy nhiên, chưa có backup được xác minh, kiểm thử nhiều kết nối PostgreSQL hoặc smoke test Web/điện thoại thật; **chưa apply**.

Các giới hạn cần hiểu trước:

1. Check-in ca chính thức sớm tối đa **15 phút**, không phải 1 giờ. Với ca 08:00–13:00, check-in 07:00 bị từ chối; 07:45 có thể được nhận, nhưng giờ tính công vẫn bị cắt theo lịch.
2. Check-out ca phát sinh có hạn cứng **24 giờ từ lúc check-in**; không có cấu hình riêng để giảm ngưỡng cho ca kéo dài bất thường.
3. Migration 001 thêm enum value. Sau khi áp dụng, không có rollback đơn giản kiểu `DROP VALUE`; ưu tiên sửa tiến về phía trước.
4. `scripts/test-unscheduled.cjs` không chạy được trong môi trường hiện tại vì thiếu `@electric-sql/pglite` trên `NODE_PATH`. Tài liệu triển khai ghi nhận lần chạy PGlite trước đó thành công; kết quả đó không thay cho kiểm thử Cloud.

## Phạm vi và bằng chứng

Đã đọc [tài liệu triển khai](UNSCHEDULED_SHIFT_IMPLEMENTATION.md), hai migration mới, migration chấm công bổ sung và chốt công, các luồng Check-in/AI, Trung tâm yêu cầu, thông báo, lịch sử, timesheet và Excel.

Đã chạy trong workspace:

| Kiểm tra | Kết quả |
|---|---|
| `npm test -- --silent` | 45 suite đạt; 442 test đạt; 6 suite / 33 test skip |
| `npm run typecheck` | Đạt |
| `npm run lint` | Đạt |
| `ai-service\.venv\Scripts\python.exe -m pytest -q tests\test_liveness.py` (từ `ai-service`) | 9 test đạt |
| `node scripts/test-unscheduled.cjs` | Không chạy: thiếu `@electric-sql/pglite`; không cài thêm dependency |

Không gọi Supabase Cloud, không chạy `db push`, không sửa `.env.local`, không tạo/xóa tài khoản, không thay đổi dữ liệu thật, không commit/push. Worktree ban đầu đã có nhiều thay đổi chưa commit; báo cáo này không xác nhận hay quy kết các thay đổi đó.

## 1. Rà soát hai migration

### Tên và thứ tự

| Thứ tự | Tệp | Mục đích |
|---|---|---|
| 1 | [202612220001_unscheduled_status.sql](../supabase/migrations/202612220001_unscheduled_status.sql) | Thêm `UNSCHEDULED` vào enum `public.work_schedule_status`. |
| 2 | [202612220002_unscheduled_attendance.sql](../supabase/migrations/202612220002_unscheduled_attendance.sql) | Mở rộng schema, RPC, xác minh, yêu cầu, tính/chốt công và nhắc Check-out. |

Thứ tự đúng: migration enum phải được commit trước khi migration sau dùng giá trị đó. Tệp 001 không bọc trong transaction; tệp 002 có `begin`/`commit`. Không ghép nội dung hai tệp thành một transaction. Tên mới đứng sau migration `202612150002` và theo thứ tự phiên bản.

### Thay đổi schema, quyền và tương thích

Migration 002:

- Cho phép `work_schedules.shift_id` là `NULL`; thay constraint metadata hủy; thêm `unscheduled_identity`, buộc trạng thái `UNSCHEDULED` tương ứng với `shift_id IS NULL`, nghỉ bằng 0 và có lý do.
- Thêm `employee_requests.verification_summary`, `unscheduled` và `unscheduled_overtime`; thêm constraint để ca phát sinh chỉ là `ADJUSTMENT` liên kết một schedule và thuộc loại `CORRECTION`/`MISSING_OUT`; OT chỉ hợp lệ khi đã duyệt.
- Không tạo bảng, foreign key hay index mới. Không thay policy RLS, bật/tắt RLS hoặc cấp quyền ghi trực tiếp lên bảng.
- Thay hai trigger overlap hiện có bằng phiên bản có điều kiện: bỏ chặn lúc tạo yêu cầu ca phát sinh để không làm mất phiên Check-out đã xác minh; kiểm tra giao giờ ở bước duyệt; trigger kiểm corrections vẫn chạy cho đơn ca phát sinh khi được duyệt.
- Thêm RPC `attendance_prepare_unscheduled` và `employee_request_decide_unscheduled`, chỉ cấp `EXECUTE` cho `authenticated`; helper private bị revoke quyền client. Các RPC kiểm tra `auth.uid()`, vai trò/phạm vi chi nhánh, tình trạng phân công và không cho người yêu cầu tự duyệt. Manager yêu cầu xét duyệt chỉ được Admin quyết định.
- Thay các hàm `private.attendance_submit`, `public.employee_supplemental_request_create`, tính phút correction/timesheet, điều kiện chốt, xác nhận 0 công và view ứng viên nhắc Check-out. Luồng attendance hiện hữu được giữ và mở rộng cho `UNSCHEDULED`.

Các cột mới của yêu cầu cũ có default `false` hoặc `NULL`, nên các hàng hiện tại đáp ứng constraint mới. Schema cũ cũng buộc `shift_id NOT NULL`; dữ liệu hợp lệ hiện có vì thế không có ca `UNSCHEDULED` hoặc `shift_id NULL`. Dù vậy, cần xác minh schema và dữ liệu hosted trước khi apply: constraint mới được kiểm tra trên toàn bảng, có thể gây lock/thời gian scan; schema drift hoặc trigger cũ không tồn tại sẽ làm migration lỗi. Không thấy câu lệnh xoá hay cập nhật hàng dữ liệu hiện có trong migration.

### Tính công lịch sử và kỳ đã chốt

- Thay hàm timesheet làm thay đổi kết quả **động** của kỳ chưa chốt: giờ ca chính thức được cắt trong khung phân lịch, còn thời gian ngoài khung không tự biến thành OT. Đây là tính lại khi đọc báo cáo, không phải migration ghi đè hàng lịch sử.
- Các kỳ đã chốt giữ dữ liệu trong snapshot/version; view và Excel lấy snapshot khi kỳ đóng. Trigger hiện có chặn thay đổi ảnh hưởng kỳ đóng. Chỉ khi Admin mở khóa rồi chốt lại mới tạo snapshot phiên bản mới theo quy tắc hiện tại; tổng có thể khác bản chốt cũ.
- Test kỳ chốt trong PGlite được mô tả ở tài liệu triển khai, nhưng chưa được chạy lại trong phiên này. Kiểm tra thật cần đối chiếu snapshot, export và thao tác mở/chốt lại trên staging.
- Bản nháp tạo bởi `attendance_prepare_unscheduled` có thể còn trong `work_schedules` nếu người dùng bỏ quy trình trước khi xác minh; bản nháp không có session bị loại khỏi timesheet. Chưa có cơ chế dọn bản nháp, nên cần theo dõi số lượng và tăng trưởng bảng. Không xoá tự động trong quá trình triển khai.

### Rollback và backup

- Nếu migration 002 lỗi trước `COMMIT`, transaction của tệp đó được rollback. Migration 001 đã commit riêng có thể vẫn tồn tại.
- Sau khi áp dụng thành công, không có migration down. Không thể xóa an toàn enum value bằng một lệnh đơn giản; rollback schema có thể làm mất khả năng đọc các ca phát sinh đã ghi. **Ưu tiên hotfix/forward migration**, giữ nguyên dữ liệu và app tương thích.
- Chỉ xem xét phục hồi backup sau khi đã thử restore vào project cô lập, xác định chính xác khoảng dữ liệu cần khôi phục và có phê duyệt. Restore nguyên database production có thể làm mất giao dịch mới phát sinh sau thời điểm backup.
- Sao lưu cả schema/dữ liệu trong database (gồm các schema private cần thiết); các tệp đính kèm trong Storage cần phương án backup riêng. Backup chứa thông tin nhân sự/sinh trắc phải được mã hóa, hạn chế quyền và lưu theo retention được duyệt.

## 2. Logic nghiệp vụ đã đối chiếu

| Tình huống | Hành vi trong mã hiện tại |
|---|---|
| Ca 5 giờ, vào sớm 1 giờ | Ca chính thức 08:00–13:00: 07:00 bị từ chối bởi `early_in_minutes=15`; 07:45 là sớm nhất được phép. Nếu vào 07:45 và ra 13:00, công được cắt còn 300 phút (trừ nghỉ theo snapshot nếu có), không cộng 45 phút sớm. |
| Check-in muộn | Cho phép đến `scheduled_start_at + 60 phút` (biên cuối được chấp nhận); sau 5 phút muộn được gắn `LATE_IN`. Sau giới hạn 60 phút hoặc khi ca đã kết thúc thì từ chối. |
| Check-out muộn | Deadline ca chính thức là giờ kết thúc +120 phút; muộn hơn giờ kết thúc được đánh dấu `LATE_OUT`. Vượt deadline chuyển sang thiếu Check-out. Checkout muộn không tự cộng phần vượt giờ kết thúc vào công thường hay OT. |
| Làm ngoài ca nhưng đã Check-in ca chính thức | Một nhân viên chỉ có một session `OPEN`; không thể mở ca phát sinh thứ hai trước khi đóng/được đóng session hiện tại. Thời gian ngoài lịch không tự tính; muốn ghi nhận phải theo luồng yêu cầu bổ sung/OT được duyệt. |
| Ca phát sinh trước/sau ca chính thức | Có thể tạo ca độc lập nếu không có session mở khác và phân công/chi nhánh hợp lệ. Một ca khác đang mở chặn Check-in. Giao với khoảng giờ công đã có bị từ chối khi duyệt; hệ thống không tự chia khoảng. |
| Không có lịch | Màn hình `/attendance` tạo lựa chọn ca phát sinh ở cuối danh sách; không có lịch thì chọn sẵn lựa chọn này. Phải có chi nhánh đang hoạt động và phân công hợp lệ; không cho chọn chi nhánh tuỳ ý. |
| Qua đêm | Ngày công là ngày Check-in theo `Asia/Ho_Chi_Minh`; Check-out có thể sang ngày sau và timesheet tính toàn khoảng vào ngày bắt đầu. Giao diện có nhãn qua ngày cho ca được phân lịch; ca phát sinh hiển thị giờ thực tế/ngày liên quan. |
| Thiếu Check-out | Không tự đặt giờ ra. Sau deadline 24 giờ, session chuyển `MISSING_CHECKOUT`; nhân viên gửi `MISSING_OUT` dựa trên Check-in gốc và đề xuất giờ ra không vượt deadline. Đơn ghi rõ giờ ra do nhân viên đề xuất, không tuyên bố đã xác minh Check-out. |
| Ca phát sinh kéo dài bất thường | Hard limit là 24 giờ từ Check-in; không có ngưỡng thấp hơn hoặc cấu hình riêng. Hệ thống cho phép tới sát deadline, sau đó cần luồng yêu cầu thiếu giờ ra. Đây là giới hạn nghiệp vụ cần chấp thuận. |
| Đang chờ duyệt khi chốt công | `timesheet_review` liệt kê yêu cầu `PENDING`; kỳ có issue không cho đóng. Trigger ghi dữ liệu cũng kiểm tra trạng thái kỳ. Từ chối không tạo phút công; ca phát sinh đang chờ/đã từ chối vẫn có dấu vết lịch sử. |
| Duyệt công thường / OT | Checkbox OT mặc định tắt. Khi duyệt, toàn bộ thời lượng ca phát sinh được phân thành công thường **hoặc** OT, không cộng cả hai. Chỉ đơn `APPROVED` được tính. |
| Chống tính trùng | Một session gắn với một schedule; chỉ có một session mở/người theo quy tắc hiện có; request active/overlap và đối chiếu khoảng giờ được kiểm tra tại DB. Giao nhau bị từ chối để đối soát, không tự trừ/chia. Đã có test đơn vị và test PGlite được mô tả, nhưng chưa kiểm tra tranh chấp nhiều kết nối PostgreSQL thật. |
| Manager tự duyệt | RPC chặn `actor = employee_id`; yêu cầu do Manager gửi (hoặc chủ đơn hiện là Manager) chỉ Admin được xử lý. UI cũng ẩn nút duyệt cho Manager. Cần giữ kiểm tra ở DB là nguồn thẩm quyền. |

**Điểm cần chủ dự án xác nhận về kỳ vọng:** nếu nhân viên thực sự bắt đầu làm trước lịch 1 giờ, chính sách hiện tại không cho Check-in ca chính thức ở thời điểm đó. Ca phát sinh tạo riêng nhưng giao khoảng với ca chính thức có thể bị từ chối khi duyệt. Không có logic tự phân loại phần đầu/đuôi thành OT.

## 3. Đối chiếu luồng đầu-cuối

| Luồng | Kiểm tra mã và giới hạn xác minh |
|---|---|
| Dashboard → Chấm công → chọn ca | Dashboard có đường vào chung khi không có ca và đường Check-in/Check-out theo ca. `/attendance` đưa ca phát sinh xuống cuối lựa chọn; cần xác nhận trên Web/điện thoại vì chưa chạy UI thật. |
| Check-in khuôn mặt + GPS | Frontend chuẩn bị RPC trước challenge; AI Service chấp nhận schedule `SCHEDULED`/`UNSCHEDULED`, xác minh token, mẫu, challenge/liveness rồi gửi GPS; DB xác minh lại GPS, ba factor, quyền và idempotency. Không tải ảnh/embedding/toạ độ riêng tư vào yêu cầu duyệt. Mới chỉ kiểm tra mã và 9 test AI cục bộ; không có kiểm thử camera/GPS thật lần này. |
| Check-out | Dùng challenge cùng schedule/session; DB ghi session/audit và tạo request `PENDING` trong cùng giao dịch. Nếu tạo request lỗi, giao dịch không hoàn tất; không có tự động ghi giờ ra khi xác minh thất bại. |
| Trung tâm yêu cầu | `RequestsScreen`/chi tiết hiển thị lý do, giờ gốc/đề xuất, trạng thái xác minh, checkbox OT và ghi chú xử lý. RPC chuyên biệt quyết định ca phát sinh. |
| Manager/Admin, thông báo | Manager xử lý trong chi nhánh, Admin xử lý yêu cầu của Manager. Yêu cầu xuất hiện trong inbox ứng dụng; inbox refresh định kỳ/khi mở lại. Không có push từ xa riêng được thêm cho yêu cầu ca phát sinh. |
| Lịch sử | Lấy session thực tế, giữ giờ gốc và nhãn chờ/duyệt/từ chối; cho xem chi tiết yêu cầu. Chưa xác minh RLS/PostgREST hosted. |
| Tuần/tháng, chốt, Excel | `loadTimesheetRange` tải schedule `UNSCHEDULED`, request và snapshot; tính một lần theo công thường/OT đã duyệt. Excel để trống giờ theo lịch của ca phát sinh, giữ giờ thực tế, phân loại phút và snapshot. Issue `PENDING` chặn chốt. Cần đối chiếu số liệu trên Cloud staging và mở/chốt lại một kỳ fixture. |

### Frontend – AI Service – Supabase

- Frontend yêu cầu enum `UNSCHEDULED`, các cột mới và RPC mới; vì vậy schema phải được nâng cấp **trước** khi dùng bản frontend mới.
- AI Service `schedule_allowed` cho phép trạng thái `UNSCHEDULED`, gọi các RPC biometric DB hiện có; migration thay phần xử lý giao dịch attendance để tạo đơn. Nên nâng cấp/restart service theo cùng đợt, sau khi schema sẵn sàng.
- Không thấy mobile sử dụng service-role key. AI listener enrollment dùng publishable key cho Auth/PostgREST và thông tin DB riêng phía server; giữ các biến enrollment, DB password, CA và tunnel ngoài Expo/Git.
- Các kiểm tra trên chỉ là đối chiếu hợp đồng mã. Không xác minh schema hiện tại trên Cloud, RPC PostgREST sau migration, quyền thật, mô hình/ảnh thật hoặc tunnel.
- README gốc mô tả project dùng chung và launcher demo; tài liệu triển khai ca phát sinh nói migration mới chưa áp dụng Cloud. **Không suy luận trạng thái Cloud từ README**: xác minh migration ledger và dry-run đúng project trước khi chạy launcher.

## 4. 33 test đang skip

Kết quả Jest hiện tại là **6 suite, 33 test skip**; đây là các kiểm thử tích hợp/live, không phải 33 test đơn vị ca phát sinh. Điều kiện bật theo mã:

| Suite | Điều kiện cần | Lưu ý |
|---|---|---|
| `supabase.integration.test.ts` | `RUN_SUPABASE_INTEGRATION_TESTS=1`, `AUTH_TEST_EMAIL`, `AUTH_TEST_PASSWORD`, URL/key publishable | Dùng tài khoản dedicated; test Auth/profile. |
| `supabase.rls.integration.test.ts` | `RUN_SUPABASE_RLS_TESTS=1`, URL/key và credentials `RLS_ADMIN_*`, `RLS_MANAGER_*`, `RLS_EMPLOYEE_*` | Dùng tài khoản riêng; cập nhật tên tạm thời rồi khôi phục. |
| `supabase.phase2.integration.test.ts` | `RUN_SUPABASE_PHASE2_TESTS=1`, credentials 5 role/fixture và ID branch/user `PHASE2_*` | Có kiểm thử mutation/khôi phục assignment; chỉ dùng staging/fixture chuyên biệt. |
| `supabase.phase3a.integration.test.ts` | `PHASE3A_RUN_LIVE=YES`, `PHASE3A_*` fixture, URL/key | Tạo/sửa lịch và dữ liệu test; không chạy trên production. |
| `supabase.phase4a.integration.test.ts` | `PHASE4A_RUN_LIVE=YES` **và** `PHASE4A_LIVE_RUNNER=YES`, credentials/fixture `PHASE4A_*`, URL/key | Kiểm tra ACL live; có project ref hard-code trong test. |
| `supabase.phase4a.negative.integration.test.ts` | Cùng hai cờ và fixture Phase 4A | Negative-path/RPC ACL. |

Không đặt credentials trong `.env.local` hay source; dùng terminal/process environment và xoá sau khi chạy. Chỉ bật trên project development/staging đã xác minh. Bộ Phase 4 live hiện có không thay thế acceptance test riêng cho ca phát sinh qua PostgREST và nhiều kết nối.

## 5. Hướng dẫn triển khai an toàn (thực hiện sau khi được duyệt)

### A. Backup database

1. Xác nhận project ref, môi trường, người phê duyệt và cửa sổ triển khai. Lần preflight này CLI xác nhận target là project `fnb-attendance-dev`, ref `bxsnyhzcewnzkpcvumlo`, môi trường **production**; tên project không có nghĩa đây là staging.
2. Trong Supabase Dashboard, xác nhận backup/PITR hiện có, thời điểm phục hồi và khả năng khôi phục; tạo/đảm bảo điểm backup trước khi thay đổi. Lần kiểm tra Production trên Edge cho thấy project ở **Free Plan**, không có scheduled backup; PITR là tiện ích Pro. Do đó **chưa có backup được tạo/xác minh**. `pg_dump` cũng không có trong PATH; lần cài `psql15` bị chặn vì terminal không có quyền Administrator và không cài được package. Không dán đầu ra lệnh dump vào chat/log vì script có thể chứa thông tin xác thực database.
3. Có thể dùng `pg_dump` từ máy quản trị với connection info lấy trong **Database Settings** (không dùng mobile key/service-role key). Ví dụ PowerShell dưới đây yêu cầu password tương tác; thay host/user/đường dẫn bằng thông tin của project đã xác minh:

   ```powershell
   pg_dump --format=custom --no-owner --no-acl --verbose `
     --file "D:\secure-backups\fnb-before-unscheduled.dump" `
     --dbname "host=<DB_HOST> port=5432 dbname=postgres user=<DB_USER> sslmode=require" `
     --password
   pg_restore --list "D:\secure-backups\fnb-before-unscheduled.dump"
   ```

4. Lưu backup mã hóa, giới hạn quyền đọc; không đặt trong repo. Xác minh khả năng đọc/khôi phục theo quy trình được duyệt; không restore lên Production. Sao lưu tệp Storage riêng nếu quy trình nghiệp vụ yêu cầu.

### B. Kiểm tra migration và trạng thái Cloud (read-only)

1. Từ repo đã được duyệt, kiểm tra trạng thái migration. Preflight đã chạy `supabase migration list --linked` và xác nhận target ở trên:

   ```powershell
   npx supabase migration list --linked
   ```

   Kết quả ban đầu phát hiện remote có `202612100002` nhưng local thiếu file; file `202612100002_attendance_result_evidence.sql` đã được khôi phục từ snapshot Git local và hash được xác minh trùng nguồn. Kết quả kiểm tra lại: toàn bộ migration local/remote hiện khớp, ngoại trừ `202612220001` và `202612220002` là hai file local chưa áp dụng. Dry-run xác nhận chỉ push đúng hai file này. Không cần chạy `migration repair`.

2. Đọc lại hai tệp trong `supabase\migrations\`; kiểm tra backup đã đọc được bằng `pg_restore --list`; review trước thay đổi enum, constraint, function, trigger và quyền.
3. Dry-run trên project đã link đúng:

   ```powershell
   npx supabase db push --dry-run --remote
   ```

   Dry-run hiện tại sạch và chỉ liệt kê đúng hai migration dự kiến; dry-run không chứng minh dữ liệu/behavior đúng và không thay thế backup.
4. Trên SQL Editor chỉ chạy truy vấn SELECT để kiểm tra enum, `shift_id` null, status và metadata hiện có; đối chiếu số lượng trước/sau. Không dùng UPDATE/DELETE để “sửa cho qua” constraint.

### C. Apply Production có kiểm soát (chỉ sau khi gỡ blocker)

1. Chỉ tiếp tục sau khi backup được xác minh, ledger được đối chiếu đúng, dry-run sạch, và có phê duyệt áp dụng Production. Hiện còn thiếu xác minh backup.
2. Ưu tiên Supabase CLI để migration được ghi ledger đúng. Chỉ chạy khi đã gỡ blocker và xác minh lại chính xác target Production:

   ```powershell
   npx supabase db push
   ```

   Nếu áp dụng qua SQL Editor theo quy trình DBA thì chạy migration 001 riêng trước, xác nhận hoàn tất/commit, rồi mới chạy file 002 riêng. Không gộp hai file vào cùng transaction.
3. Sau apply, xác minh ledger, enum `UNSCHEDULED`, hai cột bảng/constraint, hai RPC public và quyền execute; xác nhận không có policy RLS mới/cấp quyền ghi trực tiếp. Không chạy mutation test bằng dữ liệu nhân viên thật trên Production; kiểm tra chức năng ghi chỉ với fixture/user được chủ dữ liệu phê duyệt rõ ràng.
4. Nếu có lỗi: dừng rollout, lưu log lỗi không chứa secret/PII; không xoá enum hoặc dữ liệu để thử lại. Đánh giá rollback từ backup trên môi trường cô lập hoặc tạo forward fix.

### D. Khởi động lại frontend và AI Service

1. Dừng phiên demo/Metro/service đang chạy bằng `Ctrl+C` tại terminal sở hữu phiên đó. Không kill process không rõ nguồn.
2. Tại repo staging đã trỏ tới project/schema vừa nâng cấp, chạy các kiểm tra:

   ```powershell
   npm run typecheck
   npm run lint
   npm test -- --silent
   ```

3. Theo README gốc, launcher demo khởi động Expo cùng AI/tunnel. Chỉ dùng khi đã xác nhận cấu hình trỏ đúng staging được phép và test có consent:

   ```powershell
   .\scripts\start.ps1 -ConsentedTestData
   ```

   Mở Web tại `http://localhost:8081`; launcher cung cấp origin cần thiết cho camera/tunnel và QR Metro cho Expo Go. Với cấu hình khác, dùng đúng quy trình enrollment trong [ai-service/README.md](../ai-service/README.md); không chạy song song một AI listener cũ trên cùng cổng. Manual `uvicorn app.main:app` 8000 là API demo khác, không thay thế enrollment/attendance listener của launcher.
4. Chỉ dùng tài khoản, template khuôn mặt và dữ liệu test đã được đồng ý. Không chia sẻ hoặc ghi log access token, DB password, service credential, ảnh hay embedding.

### E. Smoke test Web và thiết bị thật

Trên staging, dùng một EMPLOYEE có phân công hợp lệ và lịch test 5 giờ, một MANAGER ở cùng branch, một ADMIN. Kiểm tra theo thứ tự; lưu ID test để đối soát và không tự xóa tài khoản/dữ liệu nếu chưa có xác nhận:

1. Dashboard → Chấm công → thấy ca phát sinh cuối danh sách; kiểm tra Employee không lịch, Employee có lịch, Manager và branch inactive/không còn phân công.
2. Ca chính thức 08:00–13:00: xác nhận 07:00 bị chặn, 07:45 được phép, 08:06 hiển thị LATE, 09:00 là biên Check-in cuối; thử 09:01 bị chặn.
3. Kiểm tra ánh sáng, năm bước liveness, khuôn mặt tài khoản test, quyền GPS và geofence. Ghi nhận kết quả trên Web HTTPS/localhost, Android thật và iPhone thật; kiểm thử trên Web LAN không HTTPS có thể bị trình duyệt chặn camera.
4. Check-out ca chính thức trước/đúng/sau giờ kết thúc, biên +120 phút và quá hạn; xác nhận phần vượt lịch không tự cộng OT.
5. Ca phát sinh không trùng lịch; Check-in/Check-out, tải lại app, kiểm tra một session mở/người, giờ qua nửa đêm và thời lượng sát 24h. Kiểm tra ca tạo draft nhưng bỏ trước xác minh không xuất hiện trong bảng công.
6. Gửi ca phát sinh, để `PENDING`: kiểm tra không cộng phút, Manager/Admin đọc đúng phạm vi, Manager không thể duyệt đơn của mình, Manager không duyệt đơn do Manager tạo; Admin duyệt/thử từ chối và đổi giữa công thường/OT.
7. Test `MISSING_CHECKOUT`: không tự đặt giờ ra; gửi MISSING_OUT, xác minh UI nói giờ ra do nhân viên đề xuất; kiểm tra yêu cầu pending chặn chốt. Thử request giao với ca/correction khác và xác nhận bị chặn, không bị chia đôi.
8. Đối chiếu inbox/thông báo, lịch sử, timesheet tuần/tháng, tổng công thường/OT, kỳ đang mở. Thử chốt khi còn pending (phải bị chặn), sau khi xử lý thì chốt, export XLSX và đối chiếu giá trị; mở khóa chỉ với phê duyệt Admin, ghi lý do và so sánh version/snapshot.
9. Sau test, đối chiếu fixture và log; chỉ cleanup các fixture được liệt kê rõ ràng sau khi chủ dữ liệu phê duyệt. Không xóa temporary test users mặc định.

## Quyết định phát hành

Chưa rollout khi còn migration ledger mismatch hoặc chưa có backup được xác minh. Trước khi mở rộng sử dụng cần dry-run chỉ gồm đúng hai migration, kiểm tra PostgREST/RLS/RPC sau apply, kiểm thử cạnh tranh nhiều kết nối ở môi trường an toàn, bật các test live cần thiết với fixture được duyệt, và hoàn thành smoke test Web + điện thoại. Nếu không có staging, không thay thế các mutation test bằng thử nghiệm trên hồ sơ chấm công thật; cần chấp thuận rủi ro và quy trình fixture riêng trước khi thực hiện. Ghi nhận xác nhận nghiệp vụ về giới hạn Check-in sớm 15 phút và ca phát sinh tối đa 24 giờ.
