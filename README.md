# F&B Attendance

Ứng dụng chấm công và quản lý ca làm cho nhà hàng, quán cà phê và cửa hàng F&B, phát triển trong khuôn khổ đồ án tốt nghiệp. Ứng dụng có giao diện tiếng Việt trên Web, Android và iOS.

## Chức năng và phân quyền

| Vai trò | Chức năng chính |
| --- | --- |
| ADMIN | Quản lý chi nhánh, tài khoản nhân viên, bộ phận và mẫu ca. Phân lịch tuần, xem báo cáo và xuất bảng công theo quyền quản trị. |
| MANAGER | Theo dõi chấm công, phân ca hàng loạt, giao việc, xử lý yêu cầu và xem bảng công tại chi nhánh được quản lý. Sử dụng lịch và chấm công cá nhân khi có ca. |
| EMPLOYEE | Xem lịch, chấm công vào/ra, hoàn thành công việc, gửi yêu cầu theo ca, đính kèm ảnh khi biểu mẫu hỗ trợ, xem thông báo, hồ sơ và bảng công cá nhân. |

Tám biểu mẫu gồm nghỉ ca, đổi ca, nhờ làm thay, xoay ca, đi muộn, về sớm, ra ngoài tạm thời và điều chỉnh công. Đổi ca và làm thay cần người liên quan xác nhận trước khi quản lý duyệt. Bộ phận dùng để tổ chức nhân sự, giới hạn mẫu ca và lọc báo cáo. Quyền truy cập được xác định theo vai trò và phạm vi chi nhánh.

## Công nghệ và cấu trúc

- **Ứng dụng.** Expo SDK 58, React Native, Expo Router và TypeScript. Route trong `app/` mở màn hình trong `src/`. Style nằm trong `src/styles/`.
- **Dữ liệu và xác thực.** Supabase Auth dùng email và mật khẩu. PostgreSQL, RLS và RPC kiểm soát truy cập và ghi dữ liệu. Edge Functions xử lý tạo tài khoản, dịch vụ bản đồ và giao dịch chấm công. Migrations nằm trong `supabase/migrations/`.
- **Xác minh khuôn mặt.** Dịch vụ FastAPI trong `ai-service/` chạy trên Windows, dùng ONNX Runtime trên CPU, FaceNet512, FasNet và thử thách tư thế qua camera. Launcher chạy dịch vụ trên loopback, tạo HTTPS tunnel tạm cho buổi demo và truyền origin cho Expo.

## Cài đặt lần đầu trên Windows

1. Cài Git, Node.js 22 LTS trở lên và Python 3.11 64-bit cùng Python Launcher. Mở PowerShell mới. Cài Expo Go tương thích với SDK của dự án trên thiết bị cần kiểm thử.
2. Clone repository vào thư mục tùy chọn rồi mở PowerShell tại thư mục chứa `package.json`. Cần Internet để tải dependencies, model và chạy tunnel.
3. Nhận publishable key, chứng chỉ CA và mật khẩu hiện có của tài khoản DB giới hạn `face_enrollment_login` từ chủ dự án. Dự án dùng Supabase **fnb-attendance-dev** (`bxsnyhzcewnzkpcvumlo`). Tải CA từ **Supabase → Database Settings → SSL Configuration**. Chuẩn bị tài khoản ứng dụng thử nghiệm được cấp đúng vai trò.
4. Chạy lệnh dưới đây. Khi thiếu cấu hình, script hỏi publishable key và đường dẫn đến CA, sau đó kiểm tra TLS và quyền của tài khoản enrollment. Mật khẩu được nhập ở lời nhắc ẩn. Chỉ chọn lưu khi muốn Windows Credential Manager dùng lại mật khẩu trên máy này.

```powershell
.\scripts\setup.ps1
```

Setup tái sử dụng Node dependencies và virtualenv hợp lệ. Trên máy mới, chạy lại quy trình trên với thông tin được cấp cho cùng dự án. Giữ mật khẩu, token, kho model và ảnh thử ngoài Git. Nếu cấu hình thủ công, dùng [.env.example](.env.example) làm mẫu và đặt hai biến Supabase công khai trong `.env.local`. Setup giữ nguyên tệp này nếu đã tồn tại.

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
| Tunnel đã đăng ký nhưng Expo chưa mở | Chờ kiểm tra DNS và HTTPS hoàn tất. Nếu launcher hết thời gian chờ, kiểm tra kết nối Internet rồi chạy lại. |
| Điện thoại không kết nối được Metro | Kiểm tra hai thiết bị cùng LAN, Windows Firewall cho phép Node.js trên mạng riêng và phiên bản Expo Go tương thích. |
| Chấm công bị từ chối | Kiểm tra ca cá nhân, khung giờ, GPS, mạng chi nhánh, ánh sáng và hướng tư thế hiển thị. |
| Không mở được tệp công | Báo cáo xuất theo bộ lọc hiện tại dưới dạng Excel XML. Web tải tệp xuống, còn Android và iOS mở bảng chia sẻ để lưu hoặc chuyển sang ứng dụng hỗ trợ. |

## Giới hạn của xác minh

- **IPv4 công khai.** Ứng dụng lấy IP qua ipify và gửi dưới dạng bằng chứng do thiết bị báo cáo. IP có thể bị thay đổi hoặc giả mạo. NAT có thể khiến nhiều thiết bị dùng chung IP, VPN có thể đổi điểm ra mạng và IP động có thể đổi sau khi cấu hình. Kết quả trùng IP không chứng minh thiết bị đang kết nối đúng Wi-Fi vật lý.
- **FaceNet512.** So sánh 1:1 giữa ảnh hiện tại và mẫu đã đăng ký. Chất lượng camera, ánh sáng, góc mặt và che khuất có thể gây từ chối nhầm hoặc chấp nhận nhầm.
- **FasNet và liveness.** FasNet sàng lọc ảnh nghi giả mạo. Thử thách camera kiểm tra thứ tự các tư thế qua các khung hình lấy mẫu. Phương pháp có thể bị đánh lừa bởi video phát lại tinh vi, deepfake hoặc chèn luồng camera và không xác minh chuyển động liên tục.

## Kiểm tra trước bàn giao

Chạy `npm run typecheck`, `npm run lint` và `npm test` từ thư mục gốc. Với tài khoản demo, kiểm tra bộ phận và phân ca (ADMIN), phân công và phê duyệt (MANAGER), các biểu mẫu và chấm công bằng dữ liệu đã đồng ý (EMPLOYEE). Kiểm tra hiển thị và thao tác trên Web, một thiết bị Android và một thiết bị iOS.

Xem [hướng dẫn người dùng](docs/USER_GUIDE_VI.md), [tài liệu Supabase và migrations](docs/SUPABASE.md) và [hướng dẫn kỹ thuật AI](ai-service/README.md).
