# F&B Attendance — Hướng dẫn sử dụng

## 1. Phạm vi bản hiện tại

Ứng dụng chấm công, phân ca và quản lý nhân sự cho chuỗi nhà hàng, quán cà phê và cửa hàng F&B trên **Web, Android và iOS (Expo SDK 58)**. Hệ thống áp dụng thiết kế thống nhất theo chuẩn [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md), sử dụng Supabase Auth (email/mật khẩu), PostgreSQL (RLS/RPC), Edge Functions và dịch vụ AI xác minh khuôn mặt (`ai-service/`). Ứng dụng di động chỉ sử dụng publishable key.

## 2. Đăng nhập, đăng xuất & giao diện

1. Mở ứng dụng trên Web (`http://localhost:8081`) hoặc Expo Go (Android / iOS), nhập **Email** và **Mật khẩu** của tài khoản được cấp.
2. Hệ thống tải và xác thực hồ sơ `profiles` trước khi mở Trang chủ (`/dashboard`).
3. Thẻ chấm công trên Trang chủ đổi màu theo thao tác: **Xanh Teal** cho **Check-in** và **Cam Đất (Terracotta)** cho **Check-out**.
4. Vào **Tài khoản → Đăng xuất** để kết thúc phiên hiện tại trên thiết bị và hủy lịch nhắc ca cục bộ của tài khoản đó. Đóng/mở lại app khi chưa đăng xuất để kiểm tra giữ phiên tự động.

## 3. Hướng dẫn theo vai trò

### ADMIN (Quản trị hệ thống)

- **Chi nhánh (`/branches`):** Tạo/sửa chi nhánh, tìm kiếm địa chỉ Geoapify, kéo marker trên bản đồ Leaflet để đặt tọa độ và bán kính chấm công (10–5000 m), cấu hình **Public IPv4** mạng Wi-Fi chi nhánh (chỉ nhập IPv4 công cộng hợp lệ), bật/tắt trạng thái hoạt động.
- **Bộ phận (`/departments`):** Tạo và quản lý các bộ phận trong chuỗi/chi nhánh để tổ chức nhân sự và giới hạn mẫu ca.
- **Nhân viên (`/employees`):** Tìm kiếm, lọc theo vai trò/bộ phận/trạng thái; tạo tài khoản `MANAGER` hoặc `EMPLOYEE` qua Edge Function; cập nhật hồ sơ, ngừng/kích hoạt lại và điều chuyển chi nhánh kèm lịch sử phân công. *(Không tạo `ADMIN` từ màn hình quản lý nhân viên.)*
- **Mẫu ca & Phân ca (`/shifts`, `/schedules`):** Tạo mẫu ca theo chi nhánh/bộ phận; phân ca đơn hoặc hàng loạt trên bảng tuần (Web) / giao diện ngày (Mobile); chỉnh sửa hoặc hủy ca kèm lý do.
- **Bảng công tuần & Chốt công tháng (`/attendance-overview`, `/timesheet`):** Theo dõi trạng thái chấm công theo tuần; xem history ô công; bổ sung hoặc thu hồi điều chỉnh công; xử lý yêu cầu bổ sung công của `MANAGER`; xác nhận ca không tính công có lý do, **chốt bảng công tháng theo phiên bản** (khóa thay đổi giờ công kỳ đã chốt), mở khóa khi cần sửa và **xuất Excel (`.xlsx`)** 3 trang (*Tổng hợp công*, *Chi tiết chấm công*, *Lịch sử điều chỉnh*).
- **Bảng tin nội bộ (`/newsfeed`):** Đăng bài toàn hệ thống, theo chi nhánh hoặc theo bộ phận; đính kèm ảnh riêng tư; lưu nháp, ghim, gỡ bài và xem thống kê đã đọc.

### MANAGER (Quản lý chi nhánh)

- **Phạm vi dữ liệu:** Chỉ xem và thao tác trên chi nhánh được phân công quản lý.
- **Phân ca & Giao việc:** Tạo/sửa/hủy lịch làm việc và giao công việc cần làm trong ca tại chi nhánh mình phụ trách.
- **Duyệt yêu cầu (`/requests`, `/supplemental-attendance`):** Xử lý 8 loại biểu mẫu yêu cầu theo ca và yêu cầu bổ sung công của nhân viên trong chi nhánh (chọn ca phù hợp nếu có nhiều ca trùng ngày).
- **Bảng công & Bảng tin:** Xem bảng công tuần, điều chỉnh công trong phạm vi được phép, xuất Excel chi nhánh và đăng bài bảng tin cho chi nhánh mình quản lý.
- **Lịch & Chấm công cá nhân:** Khi `MANAGER` có lịch làm việc cá nhân, sử dụng **Lịch của tôi**, **Đăng ký khuôn mặt**, **Chấm công**, **Yêu cầu** và **Bảng công cá nhân** như nhân viên.

### EMPLOYEE (Nhân viên)

- **Lịch làm việc & Công việc ca (`/my-schedule`, `/my-tasks`):** Xem lịch theo tuần (giờ Việt Nam `Asia/Ho_Chi_Minh`), xem chi tiết ca, ca lịch sử/đã hủy và đánh dấu hoàn thành công việc được giao trong ca.
- **Đăng ký khuôn mặt (`/face-enrollment`):** Đồng ý thu thập dữ liệu, chụp ảnh khuôn mặt chính diện và gửi yêu cầu Admin duyệt. Mẫu chỉ được dùng để chấm công sau khi duyệt; ảnh đăng ký được lưu riêng tư trong thời gian chờ xử lý và xóa sau quyết định. Nếu bị từ chối, xem lý do rồi đăng ký lại (cần dịch vụ `ai-service` đang chạy).
- **Chấm công vào / ra (`/attendance`):**
  - Mở từ thẻ ưu tiên trên Trang chủ (**Check-out** còn hạn, tiếp theo là **Check-in** trong khung giờ cho phép; hạn Check-out là **120 phút** sau giờ kết thúc ca).
  - Cấp quyền **Camera** và **Vị trí (GPS)**, kiểm tra khoảng cách tới chi nhánh, sau đó thực hiện **thử thách 5 tư thế khuôn mặt** trên khung hình để hoàn tất.
- **8 loại biểu mẫu yêu cầu theo ca (`/shift-request`):** Nghỉ ca, Đổi ca, Nhờ làm thay, Xoay ca, Đi muộn, Về sớm, Ra ngoài tạm thời, Điều chỉnh công. *Đổi ca và Nhờ làm thay cùng bộ phận cần người liên quan xác nhận trước khi quản lý duyệt.*
- **Yêu cầu bổ sung chấm công (`/supplemental-attendance`):** Gửi yêu cầu bổ sung giờ vào, giờ ra, cả hai mốc, điều chỉnh giờ, làm thêm hoặc bổ sung ca mới (có thể đính kèm ảnh riêng tư). Các ca thiếu chấm công hiển thị cảnh báo **Bạn có ca thiếu chấm công** trên Trang chủ để mở nhanh đúng ca.
- **Bảng tin, Thông báo & Bảng công cá nhân (`/newsfeed`, `/notifications`, `/timesheet`, `/attendance-history`):** Đọc bài viết nội bộ, cài đặt nhắc trước ca (mặc định 30 phút & 5 phút) và nhắc check-out tại **Tài khoản → Cài đặt thông báo**, xem lịch sử chấm công và bảng công cá nhân.

## 4. Lỗi thường gặp & cách xử lý

- **`Hồ sơ người dùng không hợp lệ`:** Kiểm tra tài khoản đã có dòng tương ứng trong `public.profiles` và đúng vai trò `ADMIN` / `MANAGER` / `EMPLOYEE`.
- **Mã chi nhánh / mã nhân viên trùng:** Chọn mã khác chưa tồn tại trong hệ thống.
- **Không tải được bản đồ hoặc địa chỉ Geoapify:** Kiểm tra kết nối mạng và cấu hình Edge Function `admin-places-proxy` / `admin-map-tiles`.
- **Lỗi Wi-Fi / Public IPv4 trên Mobile:** Chỉ bấm `Lấy IP Wi-Fi` khi đang kết nối Wi-Fi thật; ứng dụng từ chối tự lấy IP khi dùng 4G/5G hoặc mất mạng.
- **Không chấm công / đăng ký khuôn mặt được:** Kiểm tra đã chạy `.\scripts\start.ps1 -ConsentedTestData` (có API `ai-service` và Cloudflare tunnel), đã cấp quyền Camera + GPS, đúng khung giờ ca và ánh sáng rõ mặt.
- **Android không mở được tệp Excel đã xuất:** Sau khi bấm xuất `.xlsx`, chọn ứng dụng bảng tính (Google Sheets / Excel / WPS) từ bảng chia sẻ hệ thống Android để mở hoặc lưu về máy.
