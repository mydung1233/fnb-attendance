# Kịch bản bảo vệ đồ án — FNB Attendance Phase 2

## Nguyên tắc an toàn

- Chỉ dùng tài khoản và dữ liệu synthetic đã được owner cấp.
- Không reset ADMIN, không sửa `.env.local`, không apply migration và không chạy cleanup nếu chưa có xác nhận.
- Project ref hiện tại được xem là Production; các script fixture/recovery phải được safety guard cho phép rõ ràng trước khi chạy.
- Không in password, token hoặc service Secret Key.

## Chuẩn bị

1. Chạy `npm run typecheck`.
2. Chạy `npm run lint`.
3. Chạy `npm test -- --runInBand`.
4. Chạy Expo Doctor theo môi trường phát triển đã được owner xác nhận.
5. Mở Expo Go bằng bundle hiện tại và chuẩn bị ba tài khoản demo có role khác nhau.

## Demo theo trình tự

### 1. Authentication

- Đăng nhập ADMIN.
- Hiển thị Dashboard, tên và role.
- Đăng xuất rồi đăng nhập lại.
- Đóng/mở app để minh họa session persistence.

### 2. ADMIN — Branch Management

- Tạo Branch A và Branch B với mã khác nhau.
- Sửa địa chỉ hoặc bán kính Branch A.
- Tắt Branch B và kiểm tra trạng thái `Ngừng hoạt động`.
- Thử mã branch trùng để minh họa validation/database constraint.

### 3. ADMIN — Employee Management

- Tạo Manager A và Employee A bằng Edge Function.
- Gán Employee A vào Branch A.
- Thử mã employee trùng và email trùng; ghi nhận lỗi an toàn.
- Điều chuyển Employee A, kiểm tra chỉ còn một assignment hiện tại.

### 4. MANAGER

- Đăng nhập Manager A.
- Xác nhận chỉ thấy dữ liệu Branch A.
- Mở trực tiếp route quản lý branch để minh họa UI guard.
- Thử gọi thao tác nâng quyền/chuyển branch; phải bị từ chối ở backend.

### 5. EMPLOYEE

- Đăng nhập Employee A.
- Xác nhận chỉ thấy hồ sơ của chính mình.
- Xác nhận không có quyền quản lý branch/employee.
- Thử truy cập route trực tiếp; không được xem dữ liệu quản trị.

## Trạng thái Attendance

Attendance runtime chưa nằm trong bản Phase 2: chưa có check-in/check-out, bảng attendance, GPS permission/runtime distance calculation, ca làm, face verification hoặc liveness. Khi bảo vệ, trình bày đây là roadmap Phase 3–4, không đánh dấu PASS.

## Evidence cần ghi

- Role và màn hình đã kiểm tra.
- Kết quả từng thao tác hợp lệ/không hợp lệ.
- Không ghi password/token vào ảnh chụp hoặc log.
- Ghi rõ `PASS`, `FAIL`, `PENDING`, `NOT IMPLEMENTED`.
## Phase 2 final sign-off

Owner completed the Phase 2 acceptance checklist: Web/iPhone map 12/12 PASS; Web/iPhone Public IPv4 PASS; Web current-IP PASS; save/reopen PASS; native Wi-Fi retrieval PASS; native 4G/5G rejection PASS; checkbox PASS. Android is not physically accepted.

Describe Public IPv4 as an additional network signal, never absolute Wi-Fi identity proof. Describe the tile limiter as instance-local/in-memory, never a whole-system quota guarantee. Keep GPS/source-IP attendance verification, Face Verification 1:1, and Liveness Detection in Phase 4. The repository is frozen for Phase 2; the owner should run final gates and create the Git checkpoint manually.
