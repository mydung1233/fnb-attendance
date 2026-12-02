# FNB Attendance — Hướng dẫn sử dụng

## Phạm vi bản hiện tại

Bản hiện tại cung cấp đăng nhập Supabase, phân quyền `ADMIN`, `MANAGER`, `EMPLOYEE`, quản lý chi nhánh và quản lý hồ sơ nhân viên. Mobile app chỉ sử dụng publishable key; service Secret Key chỉ dùng ở server-side scripts/Edge Function.

Attendance thực tế (check-in/check-out, GPS runtime, ca làm, khuôn mặt và liveness) chưa được triển khai trong bản Phase 2 này. Không trình diễn các nút hoặc kết quả Attendance như tính năng đã hoàn thành.

## Đăng nhập và đăng xuất

1. Mở app và nhập email/password của tài khoản demo.
2. Chờ profile được tải thành công trước khi Dashboard xuất hiện.
3. Kiểm tra role hiển thị trên Dashboard.
4. Chọn `Đăng xuất`; app phải quay về màn hình đăng nhập.
5. Đóng/mở lại app để kiểm tra session persistence bằng tài khoản được owner cấp.

## ADMIN

- Mở danh sách chi nhánh.
- Tạo chi nhánh với mã duy nhất, tọa độ hợp lệ và bán kính từ 10 đến 5000 mét.
- Sửa tên, địa chỉ, tọa độ, bán kính hoặc trạng thái active.
- Mở danh sách nhân viên.
- Tạo MANAGER hoặc EMPLOYEE qua Edge Function.
- Chọn chi nhánh phân công và kiểm tra lịch sử điều chuyển.
- Không tạo ADMIN qua màn hình quản lý nhân viên.

## MANAGER

- Chỉ xem chi nhánh đang được phân công.
- Chỉ xem nhân viên thuộc phạm vi chi nhánh được phép.
- Không thấy nút tạo/sửa chi nhánh hoặc tạo tài khoản.
- Không thể tự nâng role hoặc chuyển nhân viên sang branch khác.

## EMPLOYEE

- Xem được hồ sơ của chính mình.
- Không truy cập được danh sách quản trị chi nhánh/nhân viên.
- Không tạo hoặc sửa branch, employee, role hay assignment.

## Lỗi thường gặp

- `Profile không hợp lệ`: kiểm tra profile cùng user ID và role hợp lệ.
- `Branch code already exists`: dùng mã chi nhánh khác.
- `Employee code already exists`: dùng mã nhân viên khác.
- `Active branch required`: chọn branch đang active.
- Lỗi mạng: kiểm tra URL Supabase và kết nối trước khi thử lại.
## Cấu hình Public IPv4 chi nhánh

- Trên Web, ADMIN nên kết nối mạng công ty trước khi chọn `Lấy IP hiện tại`. Trình duyệt có thể không xác định được loại mạng; điều đó không phải bằng chứng Wi-Fi đã xác minh. ADMIN cũng có thể nhập Public IPv4 thủ công.
- Trên Android/iOS, chọn `Lấy IP Wi-Fi` khi thiết bị đang kết nối Wi-Fi. Ứng dụng từ chối tự động lấy IP khi dùng 4G/5G hoặc mất mạng.
- Chỉ nhập Public IPv4 định tuyến công cộng; không nhập IP nội bộ, IPv6, MAC, SSID hoặc BSSID. IP chỉ được lưu sau khi chọn lưu chi nhánh.

## Trạng thái Phase 2

Owner đã nghiệm thu Web và iPhone: checklist bản đồ 12/12 PASS, Public IPv4 PASS, lưu/mở lại cấu hình PASS. Android chưa được tuyên bố nghiệm thu thực tế. GPS attendance, Face Verification 1:1 và Liveness Detection thuộc Phase 4.
