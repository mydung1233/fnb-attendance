# Kịch bản demo & Nghiệm thu đa nền tảng — FNB Attendance

## 1. Nguyên tắc an toàn

- Chỉ dùng tài khoản, ảnh khuôn mặt và ca làm thử đã được đồng ý cho buổi demo/kiểm thử có giám sát.
- Không sửa `.env.local`, không xóa tài khoản test khi chưa có xác nhận, không chạy lệnh database phá hủy dữ liệu.
- Không in mật khẩu, JWT token, secret key hoặc embedding sinh trắc vào log/ảnh chụp.
- Ghi kết quả rõ ràng theo từng mục: `PASS`, `FAIL`, `PENDING` hoặc `NOT TESTED`.

## 2. Chuẩn bị & Kiểm tra tự động trước demo

1. Tại thư mục gốc, chạy bộ kiểm tra mã nguồn:
   ```powershell
   npm run typecheck
   npm run lint
   npm test
   ```
2. Kiểm tra dịch vụ AI (`ai-service`):
   ```powershell
   Push-Location ai-service
   .\.venv\Scripts\python.exe -m pytest -q
   .\.venv\Scripts\python.exe -m app.smoke
   Pop-Location
   ```
3. Khởi động bản chạy:
   - **Không cần chấm công khuôn mặt:** `npm start` (mở Web ở `http://localhost:8081` hoặc quét QR bằng Expo Go SDK 58).
   - **Đầy đủ cả AI khuôn mặt & tunnel:** `.\scripts\start.ps1 -ConsentedTestData`.

## 3. Trình tự demo các phân hệ

1. **Xác thực & Giao diện (Phase 1 + Design System):** Đăng nhập `ADMIN`, kiểm tra giữ phiên sau khi tải lại, kiểm tra `MANAGER` và `EMPLOYEE` bị chặn ngoài phạm vi quyền, đăng xuất về `/login`.
2. **Chi nhánh, Bộ phận & Nhân viên (Phase 2):** Tạo/sửa chi nhánh trên bản đồ Geoapify/Leaflet, kiểm tra cấu hình bán kính GPS & Public IPv4, quản lý bộ phận, tạo tài khoản nhân viên qua Edge Function và điều chuyển chi nhánh.
3. **Mẫu ca, Phân ca & Lịch cá nhân (Phase 3):** Tạo mẫu ca, phân ca tuần (Web) / ngày (Mobile), xem `/my-schedule` và công việc theo ca.
4. **Đăng ký khuôn mặt & Chấm công (Phase 4):** Đăng ký khuôn mặt `/face-enrollment`, kiểm tra GPS geofence + thử thách 5 tư thế khuôn mặt khi Check-in / Check-out, xem lịch sử `/attendance-history`.
5. **Yêu cầu, Bảng công & Xuất Excel (Phase 5):** Gửi & duyệt biểu mẫu đổi ca/nghỉ ca, gửi bổ sung công thiếu giờ ra kèm ảnh, kiểm tra bảng công tuần `/attendance-overview`, chốt bảng công tháng `/timesheet` và xuất file `.xlsx` 3 trang.
6. **Bảng tin nội bộ & Thông báo ca (Phase 6):** Đăng bài ghim có ảnh trên `/newsfeed`, kiểm tra bộ đếm chưa đọc trên Trang chủ, thử nút **Thử thông báo sau 10 giây** trong **Tài khoản → Cài đặt thông báo**.

## 4. Checklist nghiệm thu thực tế trên điện thoại Android thật

> **Trạng thái hiện tại:** Toàn bộ mục dưới đây đang ở trạng thái **chưa nghiệm thu trên Android (`[ ]`)**. Thực hiện trực tiếp trên máy Android thật (Expo Go SDK 58 cùng mạng LAN hoặc `--tunnel`) và đánh dấu `[x]` + `PASS`/`FAIL` sau khi kiểm tra.

| Mã | Hạng mục kiểm tra trên Android thật | Tài khoản | Kết quả |
| --- | --- | --- | --- |
| A1 | Mở app trên Expo Go Android không còn lỗi `addPushTokenListener`, hiển thị giao diện Teal/Terracotta mới đúng safe-area, không tràn chữ hay che nút dưới thanh điều hướng | Tất cả | `[ ]` |
| A2 | Đăng nhập, chuyển vào Trang chủ, tắt hẳn app Expo Go rồi mở lại để xác nhận giữ phiên tự động; bấm Đăng xuất quay về `/login` | ADMIN / EMPLOYEE | `[ ]` |
| A3 | Xem danh sách & chi tiết Chi nhánh; kéo marker trên bản đồ WebView Leaflet, xác nhận vị trí và lưu bán kính | ADMIN | `[ ]` |
| A4 | Kiểm tra mục **Public IPv4 của Wi-Fi**: lấy IP thành công khi bật Wi-Fi và bị từ chối khi chuyển sang 4G/5G | ADMIN | `[ ]` |
| A5 | Tạo nhân viên mới hoặc cập nhật/điều chuyển chi nhánh, kiểm tra lọc theo bộ phận và bàn phím không che ô nhập | ADMIN | `[ ]` |
| A6 | Tạo mẫu ca và phân ca bằng giao diện mobile (`/schedules`), xác nhận trạng thái/chú thích dễ đọc | ADMIN / MANAGER | `[ ]` |
| A7 | Mở **Lịch của tôi** (`/my-schedule`), xem chi tiết ca và đánh dấu hoàn thành 1 công việc trong ca | EMPLOYEE | `[ ]` |
| A8 | Mở **Cài đặt thông báo**, cấp quyền thông báo Android, bấm **Thử thông báo sau 10 giây** và xác nhận thông báo cục bộ hiển thị trên thanh trạng thái Android | EMPLOYEE / MANAGER | `[ ]` |
| A9 | Mở **Đăng ký khuôn mặt** (`/face-enrollment`) với `start.ps1 -ConsentedTestData`, cấp quyền Camera, chụp và đăng ký thành công | EMPLOYEE | `[ ]` |
| A10 | Mở **Chấm công** (`/attendance`) từ thẻ Check-in màu Teal trên Trang chủ, kiểm tra GPS geofence và hoàn thành 5 bước thử thách tư thế khuôn mặt | EMPLOYEE | `[ ]` |
| A11 | Quay lại Trang chủ kiểm tra thẻ đổi sang **Check-out** màu Cam Đất (Terracotta), thực hiện Check-out và đối chiếu giờ vào/ra trong `/attendance-history` | EMPLOYEE | `[ ]` |
| A12 | Gửi yêu cầu theo ca (ví dụ Đổi ca / Nhờ làm thay cùng bộ phận) -> tài khoản liên quan xác nhận -> `MANAGER` duyệt -> kiểm tra cập nhật lịch | EMPLOYEE + MANAGER | `[ ]` |
| A13 | Mở **Yêu cầu bổ sung chấm công**, chọn ảnh đính kèm từ thư viện/camera Android, gửi yêu cầu -> `MANAGER` xem ảnh và duyệt | EMPLOYEE + MANAGER | `[ ]` |
| A14 | Mở bảng công tuần (`/attendance-overview`) và bảng công tháng (`/timesheet`) trên màn hình dọc Android, thao tác bộ lọc popover mượt, không vỡ bảng | ADMIN / MANAGER | `[ ]` |
| A15 | Bấm **Xuất Excel (`.xlsx`)** trên Android, xác nhận mở được bảng chia sẻ hệ thống (Expo Sharing) và mở tệp 3 sheet bằng ứng dụng bảng tính | ADMIN / MANAGER | `[ ]` |
| A16 | Đăng bài có ảnh + ghim trên `/newsfeed`, kiểm tra thông báo và đếm số bài chưa đọc trên tài khoản nhân viên | ADMIN + EMPLOYEE | `[ ]` |

## 5. Giới hạn kỹ thuật cần trình bày minh bạch

- **Public IPv4:** Ứng dụng lấy IPv4 qua `ipify` phía thiết bị; giá trị này có thể thay đổi bởi NAT, VPN, IP động và không chứng minh tuyệt đối kết nối Wi-Fi vật lý (`PUBLIC_IPV4_TRUST_NOT_ESTABLISHED`).
- **Xác minh khuôn mặt & Liveness:** Dùng FaceNet512 (ngưỡng cosine `0.30`), FasNet chống giả mạo ảnh tĩnh và thử thách 5 tư thế rời rạc; chưa thay thế được liveness video liên tục chống deepfake/chèn luồng camera.
- **Push Notification khi đóng app:** Expo Go chỉ hỗ trợ thông báo cục bộ; Remote Push gửi tới thiết bị khi app đóng hoàn toàn cần cấu hình EAS, FCM v1 (Android), APNs (iOS) và bản dựng native.
