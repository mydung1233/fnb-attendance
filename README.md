# F&B Attendance

Ứng dụng chấm công và quản lý ca làm cho nhà hàng, quán cà phê và cửa hàng F&B, phát triển trong khuôn khổ đồ án tốt nghiệp. Ứng dụng có giao diện tiếng Việt trên Web, Android và iOS.

## Chức năng và phân quyền

| Vai trò | Chức năng chính |
| --- | --- |
| ADMIN | Quản lý chi nhánh, tài khoản nhân viên, bộ phận và mẫu ca. Điều chỉnh hoặc thu hồi bổ sung công, chốt hoặc mở khóa bảng công tháng và xuất Excel. |
| MANAGER | Theo dõi chấm công, phân ca, giao việc, xử lý yêu cầu, bổ sung công cho nhân viên và xuất bảng công tại chi nhánh được quản lý. Sử dụng lịch và chấm công cá nhân khi có ca. |
| EMPLOYEE | Xem lịch, chấm công vào/ra, hoàn thành công việc, gửi yêu cầu theo ca, đính kèm ảnh khi biểu mẫu hỗ trợ, xem thông báo, hồ sơ và bảng công cá nhân. |

Tám biểu mẫu gồm nghỉ ca, đổi ca, nhờ làm thay, xoay ca, đi muộn, về sớm, ra ngoài tạm thời và điều chỉnh công. Bộ phận dùng để tổ chức nhân sự, giới hạn mẫu ca và lọc báo cáo. Quyền truy cập được xác định theo vai trò và phạm vi chi nhánh.

Đổi ca và nhờ làm thay chỉ hiển thị đồng nghiệp đang làm việc tại cùng chi nhánh và cùng bộ phận, đủ điều kiện theo mẫu ca và có lịch phù hợp. Khi đổi ca, cả hai người phải đủ điều kiện cho cả hai ca. Nếu một trong hai người chưa được phân bộ phận, hệ thống chặn yêu cầu và hiển thị lý do. Người được chọn phải đồng ý trước khi quản lý duyệt.

Máy chủ kiểm tra lại điều kiện khi gửi, khi người được chọn đồng ý và khi quản lý duyệt. Nếu thay đổi chi nhánh, bộ phận hoặc lịch khiến yêu cầu đang chờ mất điều kiện, yêu cầu không thể được duyệt. Khi duyệt thành công, hệ thống cập nhật các ca liên quan trong cùng một giao dịch. Quy tắc này dùng migration `202612100001_same_department_shift_requests.sql`, đã áp dụng trên dự án dev dùng chung.

### Chấm công và yêu cầu bổ sung

- Thẻ trên trang chủ ưu tiên **Check-out** còn hạn, tiếp theo là **Check-in** trong khung giờ cho phép. Ca sắp tới hiển thị thời điểm có thể Check-in. Khi không có thao tác, trang chủ hiển thị ca đã hoàn thành hoặc thông tin về tình trạng lịch làm. Khi mở màn hình chấm công, cấp quyền camera trước và làm theo năm bước hướng dẫn trên khung hình.
- Mở **Trung tâm tác vụ → Báo cáo và chấm công → Yêu cầu bổ sung chấm công** để bổ sung giờ vào, giờ ra, cả hai mốc, điều chỉnh giờ, bổ sung làm thêm hoặc bổ sung ca làm việc. Chọn ngày, chi nhánh và nhập giờ thực tế. Có thể đính kèm ảnh riêng tư. Khi mở từ chi tiết ca, biểu mẫu giữ ca đã chọn.
- Hệ thống tự liên kết khi xác định được đúng một ca. Nếu có nhiều ca phù hợp, người duyệt chọn ca trước khi duyệt. Giờ ra bị thiếu cần có giờ vào đã ghi nhận. Yêu cầu đủ hai mốc giờ có thể được ghi nhận cho ngày không có ca phù hợp, sau khi người có quyền duyệt.
- Quản lý chi nhánh xử lý yêu cầu của nhân viên trong phạm vi được giao. Quản trị viên xử lý yêu cầu bổ sung của quản lý. Quyết định xuất hiện trong thông báo. Lịch sử, bảng công và Excel hiển thị giờ thực tế, công bổ sung đã duyệt và giờ làm thêm riêng.
- Ca làm việc chưa được phân lịch xuất hiện với nhãn **Ca làm việc bổ sung** sau khi được duyệt. Lịch cá nhân, lịch chi nhánh và chi tiết ca dùng cùng dữ liệu công bổ sung đã duyệt.
- Hạn Check-out kéo dài đến đúng 120 phút sau giờ kết thúc ca. Trang chủ tự cập nhật ở các mốc chấm công và ẩn thao tác Check-in hoặc Check-out khi hết hạn. Mục **Bạn có ca thiếu chấm công** hiển thị riêng và mở yêu cầu bổ sung với ca và loại giờ còn thiếu đã được chọn sẵn. Yêu cầu đang xử lý hiển thị **Đang chờ phê duyệt**. Khi phê duyệt bổ sung đã xử lý đủ giờ thiếu, cảnh báo tương ứng biến mất và bản ghi sinh trắc gốc được giữ nguyên.

### Bảng chấm công và chốt công

- **Bảng chấm công** theo tuần hiển thị ca đã phân, giờ chấm công gốc, giờ công được duyệt và ca bổ sung. ADMIN và MANAGER có thể mở ô chấm công để xem lịch sử và bổ sung công trong phạm vi được phép. Nhân viên nhận thông báo khi công được điều chỉnh hoặc thu hồi.
- **Tổng hợp công theo tháng** cho phép chọn chi nhánh, tháng và năm, xem các ca thiếu dữ liệu và yêu cầu chờ xử lý, rồi xuất Excel. ADMIN xác nhận ca không tính công bằng lý do rõ ràng và chốt kỳ đã kết thúc sau khi giải quyết các vướng mắc.
- Bảng công đã chốt lưu số liệu theo phiên bản. Hệ thống khóa các thay đổi ảnh hưởng giờ công của kỳ đó. ADMIN có thể mở khóa bằng lý do bắt buộc rồi chốt lại thành phiên bản mới. Báo cáo và Excel phân biệt số liệu tạm tính với số liệu đã chốt.
- Bảng công tuần dùng bộ lọc gọn cho tuần, chi nhánh, bộ phận và nhân viên. Trên Web, danh sách mở ngay cạnh bộ lọc. Android và iOS dùng hộp chọn phù hợp với thiết bị.
- Báo cáo tuần và tháng xuất tệp Excel `.xlsx` với ba trang **Tổng hợp công**, **Chi tiết chấm công** và **Lịch sử điều chỉnh**. Kỳ đã chốt xuất từ bản chụp đúng phiên bản. Web tải tệp xuống, Android và iOS mở bảng chia sẻ. ExcelJS chỉ tải khi xuất báo cáo và dùng bản không thay đổi Promise của Hermes. Chủ dự án đã kiểm tra ứng dụng trên iPhone từng gặp lỗi Promise.

### Bảng tin nội bộ

- Nhân viên xem thông báo theo phạm vi được cấp và thấy số bài chưa đọc trên trang chủ. Bảng tin hỗ trợ tìm kiếm, lọc theo danh mục và ưu tiên bài ghim.
- ADMIN có thể đăng toàn hệ thống, theo chi nhánh hoặc bộ phận. MANAGER quản lý bài viết trong phạm vi chi nhánh được giao. Người có quyền quản lý có thể lưu nháp, sửa, ghim, gỡ bài và xem lịch sử đăng cùng thống kê đọc.
- Mỗi bài hỗ trợ một ảnh riêng tư. Khi người đăng chọn gửi thông báo, người nhận mở bài từ trung tâm thông báo trong ứng dụng. Luồng bảng tin hiện dùng thông báo trong ứng dụng. Tính năng dùng migration `202612090007_internal_newsfeed.sql`, đã áp dụng trên dự án dev dùng chung.

### Thông báo ca làm việc

- Mặc định nhắc trước ca 30 phút và 5 phút. Khi đã Check-in, ứng dụng nhắc vào giờ kết thúc ca, trước hạn Check-out 15 phút và sau hạn nếu vẫn thiếu giờ ra. **Tài khoản → Cài đặt thông báo** cho phép chỉnh thời điểm nhắc và thông báo khi lịch thay đổi.
- **Expo Go** dùng thông báo cục bộ. Lịch nhắc được cập nhật khi thiết bị đồng bộ, nên thay đổi lịch hoặc chấm công trên thiết bị khác có thể chưa được phản ánh khi ứng dụng đóng hoặc mất mạng. **Web** cần tab đang chạy để hiện thông báo trình duyệt và cần quyền thông báo của trang.
- **Push từ máy chủ** dùng một tác vụ Supabase Cron và Edge Function trên dự án dev. Kết quả chạy Cron và quyền gọi dispatcher đã được xác minh. Gửi push đến thiết bị thật vẫn cần cấu hình EAS, FCM v1 cho Android, APNs cho iOS và bản dựng native. [Thiết lập và kiểm tra thông báo](docs/SHIFT_NOTIFICATIONS.md)

## Công nghệ và cấu trúc

- **Ứng dụng.** Expo SDK 58, React Native, Expo Router và TypeScript. Route trong `app/` mở màn hình trong `src/`. Style nằm trong `src/styles/`.
- **Dữ liệu và xác thực.** Supabase Auth dùng email và mật khẩu. PostgreSQL, RLS và RPC kiểm soát truy cập và ghi dữ liệu. Edge Functions xử lý tạo tài khoản, dịch vụ bản đồ và giao dịch chấm công. Migrations nằm trong `supabase/migrations/`.
- **Xác minh khuôn mặt.** Dịch vụ FastAPI trong `ai-service/` chạy trên Windows, dùng ONNX Runtime trên CPU, YuNet, FaceNet512, FasNet và thử thách tư thế qua camera. Launcher chạy dịch vụ trên loopback, tạo HTTPS tunnel tạm cho buổi demo và truyền origin cho Expo.

## Cài đặt lần đầu trên Windows

1. Cài Git, Node.js 22 LTS trở lên và Python 3.11 64-bit cùng Python Launcher. Mở PowerShell mới. Cài Expo Go tương thích với SDK của dự án trên thiết bị cần kiểm thử.
2. Dùng PowerShell và kết nối Internet để tải thư viện, mô hình và mở tunnel.

```powershell
git clone https://github.com/mydung1233/fnb-attendance.git
cd fnb-attendance
.\scripts\setup.ps1
.\scripts\start.ps1 -ConsentedTestData
```

URL, publishable key và chứng chỉ CA công khai của **fnb-attendance-dev** (`bxsnyhzcewnzkpcvumlo`) đã đi kèm mã nguồn. Thành viên sử dụng dự án Supabase dùng chung và tài khoản ứng dụng đã được cấp sẵn. Không cần chạy migration.

Nhận riêng mật khẩu của tài khoản cơ sở dữ liệu giới hạn `face_enrollment_login` từ chủ dự án. Setup hỏi mật khẩu này bằng lời nhắc ẩn khi Windows Credential Manager chưa có mật khẩu hợp lệ. Chọn **y** để lưu theo tài khoản Windows và dùng lại khi khởi động. Khi ứng dụng mở, đăng nhập bằng email và mật khẩu Supabase Auth đã được cấp.

Để ghi đè cấu hình công khai, đặt các giá trị cần thay trong `.env.local` hoặc biến môi trường. Launcher đầy đủ xác minh cấu hình thuộc dự án dùng chung. Đặt chứng chỉ CA thay thế tại `ai-service/secrets/supabase-ca.crt` khi cần. Setup tái sử dụng Node dependencies và virtualenv hợp lệ.

Đã kiểm tra kết nối TLS với Session Pooler, khóa công khai với Supabase Auth và các bài kiểm thử cấu hình. Cài đặt trên máy Windows mới và đăng nhập đầu cuối vẫn chưa được xác minh.

## Khởi động và dừng

```powershell
.\scripts\start.ps1 -ConsentedTestData
```

- **Web:** mở [localhost:8081](http://localhost:8081) để dùng đúng origin được phép cho camera.
- **Android:** mở Expo Go và quét QR của Metro. **iOS:** quét QR bằng Camera hoặc Expo Go rồi mở liên kết trong Expo Go. Máy Windows và điện thoại cần kết nối được qua LAN.
- Chỉ dùng ảnh và ca thử đã được đồng ý trong buổi demo có giám sát. Cấp quyền camera và vị trí khi kiểm tra chấm công.
- Nhấn **Ctrl+C** tại terminal đã khởi động để dừng Expo, API và tunnel. Để xóa riêng mật khẩu enrollment lưu trên Windows, chạy lệnh sau. Lần mở tiếp theo sẽ yêu cầu nhập lại mật khẩu.

```powershell
.\scripts\start.ps1 -ClearSavedPassword
```

## Xử lý lỗi thường gặp

| Hiện tượng | Cách xử lý |
| --- | --- |
| Không tìm thấy Python 3.11 hoặc virtualenv trỏ tới Python đã bị gỡ | Cài Python 3.11 64-bit, mở PowerShell mới và chạy lại setup. Script giữ một bản sao của virtualenv hỏng. |
| TLS, CA hoặc đăng nhập enrollment thất bại | Kiểm tra CA đúng dự án, đồng hồ Windows và kết nối tới Session Pooler. Nhập mật khẩu của tài khoản enrollment khi được hỏi. Nếu mật khẩu lưu đã cũ, dùng lệnh xóa ở trên rồi khởi động lại. |
| Cổng 8001 hoặc 8081 đang được dùng | Dừng phiên demo cũ tại terminal của phiên đó rồi chạy lại lệnh khởi động. |
| Tunnel đã đăng ký nhưng Expo chưa mở | Launcher xác minh HTTPS công khai trước khi mở Expo. Launcher thử lại có giới hạn khi Cloudflare trả HTTP 429 hoặc hostname tạm chưa truy cập được và hiển thị lỗi cụ thể nếu vẫn thất bại. |
| Điện thoại không kết nối được Metro | Kiểm tra hai thiết bị cùng LAN, Windows Firewall cho phép Node.js trên mạng riêng và phiên bản Expo Go tương thích. |
| Chấm công bị từ chối | Kiểm tra ca cá nhân, khung giờ, GPS, mạng chi nhánh, ánh sáng và hướng tư thế hiển thị. |
| Không mở được tệp công | Báo cáo xuất theo bộ lọc hiện tại dưới dạng sổ làm việc Excel (.xlsx). Web tải tệp xuống, còn Android và iOS mở bảng chia sẻ để lưu hoặc mở bằng ứng dụng bảng tính tương thích. |

## Giới hạn của xác minh

- **IPv4 công khai.** Ứng dụng lấy IP qua ipify và gửi dưới dạng bằng chứng do thiết bị báo cáo. IP có thể bị thay đổi hoặc giả mạo. NAT có thể khiến nhiều thiết bị dùng chung IP, VPN có thể đổi điểm ra mạng và IP động có thể đổi sau khi cấu hình. Kết quả trùng IP không chứng minh thiết bị đang kết nối đúng Wi-Fi vật lý.
- **FaceNet512.** So sánh 1:1 giữa ảnh hiện tại và mẫu đã đăng ký. Chất lượng camera, ánh sáng, góc mặt và che khuất có thể gây từ chối nhầm hoặc chấp nhận nhầm.
- **FasNet và liveness.** FasNet sàng lọc ảnh nghi giả mạo. Thử thách camera kiểm tra thứ tự các tư thế qua các khung hình lấy mẫu. Phương pháp có thể bị đánh lừa bởi video phát lại tinh vi, deepfake hoặc chèn luồng camera và không xác minh chuyển động liên tục.

## Kiểm tra trước bàn giao

Chạy `npm run typecheck`, `npm run lint` và `npm test` từ thư mục gốc. Với tài khoản demo, kiểm tra bộ phận và phân ca (ADMIN), phân công và phê duyệt (MANAGER), các biểu mẫu và chấm công bằng dữ liệu đã đồng ý (EMPLOYEE). Kiểm tra hiển thị và thao tác trên Web, một thiết bị Android và một thiết bị iOS.

Xem [hướng dẫn người dùng](docs/USER_GUIDE_VI.md), [tài liệu Supabase và migrations](docs/SUPABASE.md) và [hướng dẫn kỹ thuật AI](ai-service/README.md).
