# F&B Attendance · Kiểm kê chức năng

**Phạm vi** · Mã trong thư mục làm việc ngày 21/12/2026, bao gồm thay đổi chưa commit. Đọc mã cục bộ và đối chiếu hợp đồng SQL theo thứ tự migration. Không truy cập cơ sở dữ liệu đang chạy, không dùng nội dung bản sao ngoài dự án làm chuẩn.

## 1. Kết quả

**25 module, 134 mục kiểm kê, 121 mục hoàn thiện theo mã.** Có 13 mục chưa được xếp hoàn thiện, trong đó 5 mục đã có một phần xử lý hoặc giao diện. 7 mục không tìm thấy và 1 mục còn thiếu bằng chứng. Đây là số mục theo phạm vi dưới đây, không phải tỷ lệ nghiệm thu.

| Phân loại | Số mục | Tiêu chí |
| --- | --- | --- |
| Hoàn thiện | 121 | Có UI, xử lý và kết nối nguồn dữ liệu hoặc trạng thái thực cần thiết. Không khẳng định dịch vụ đã triển khai. |
| Một phần | 4 | Đã có một phần, thiếu liên kết hoặc một phần luồng. |
| Chỉ có UI | 1 | Chỉ mô phỏng với dữ liệu cục bộ, không thực hiện nghiệp vụ thật. |
| Chưa triển khai | 7 | Không tìm được luồng tương ứng trong mã được kiểm kê. |
| Chưa xác minh | 1 | Chưa đủ bằng chứng xác nhận khả năng cụ thể. |

Mỗi STT là một chức năng hoặc chức năng con có kết quả phân biệt được. Không cộng lần nữa các nút, hàm nội bộ, màn hình cha hay biến thể nền tảng. Các mục vắng mặt là câu hỏi đối chiếu có chủ đích, không phải yêu cầu bắt buộc của đồ án. Số mục có luồng hoặc thành phần triển khai (hoàn thiện + một phần + UI) là **126**.

| Mã | Module | Tổng | Hoàn thiện | Một phần | UI | Chưa có | Chưa rõ |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 01 | Xác thực | 5 | 3 | 0 | 0 | 2 | 0 |
| 02 | Tài khoản và hồ sơ | 7 | 6 | 1 | 0 | 0 | 0 |
| 03 | Điều hướng và Dashboard | 7 | 7 | 0 | 0 | 0 | 0 |
| 04 | Nhân sự | 8 | 7 | 0 | 0 | 1 | 0 |
| 05 | Chi nhánh và mạng | 6 | 6 | 0 | 0 | 0 | 0 |
| 06 | Bộ phận | 2 | 2 | 0 | 0 | 0 | 0 |
| 07 | Mẫu ca | 3 | 3 | 0 | 0 | 0 | 0 |
| 08 | Lịch và phân ca | 9 | 8 | 0 | 0 | 1 | 0 |
| 09 | Công việc trong ca | 4 | 4 | 0 | 0 | 0 | 0 |
| 10 | Khuôn mặt, GPS và camera | 7 | 6 | 1 | 0 | 0 | 0 |
| 11 | Chấm công | 5 | 4 | 0 | 1 | 0 | 0 |
| 12 | Lịch sử chấm công | 2 | 2 | 0 | 0 | 0 | 0 |
| 13 | Đơn từ ca | 9 | 8 | 0 | 0 | 1 | 0 |
| 14 | Trung tâm yêu cầu | 7 | 7 | 0 | 0 | 0 | 0 |
| 15 | Bổ sung công | 7 | 6 | 0 | 0 | 1 | 0 |
| 16 | Điều chỉnh công trực tiếp | 3 | 3 | 0 | 0 | 0 | 0 |
| 17 | Bảng tuần | 4 | 4 | 0 | 0 | 0 | 0 |
| 18 | Tổng hợp tháng và hiệu quả | 5 | 5 | 0 | 0 | 0 | 0 |
| 19 | Chốt bảng công | 5 | 5 | 0 | 0 | 0 | 0 |
| 20 | Excel | 3 | 3 | 0 | 0 | 0 | 0 |
| 21 | Thông báo | 3 | 2 | 1 | 0 | 0 | 0 |
| 22 | Nhắc ca và push | 7 | 6 | 0 | 0 | 0 | 1 |
| 23 | Bảng tin nội bộ | 3 | 3 | 0 | 0 | 0 | 0 |
| 24 | Quản lý bài viết | 9 | 9 | 0 | 0 | 0 | 0 |
| 25 | Kiểm soát truy cập và nhật ký | 4 | 2 | 1 | 0 | 1 | 0 |

### Quyền riêng theo luồng hoàn thiện

- **Admin** — **22** Tạo tài khoản nhân sự, **23** Sửa hồ sơ, **24** Trạng thái làm việc, **25** Điều chuyển, **26** Đặt lại mật khẩu, **29** Tạo chi nhánh, **30** Cập nhật và bật tắt, **31** Tra cứu địa chỉ, **33** Thiết lập IPv4 Wi-Fi, **34** Quản trị danh mục, **81** Xét bổ sung của Manager, **91** Thu hồi, **93** Xem liên chi nhánh, **102** Xác nhận không tính công, **103** Chốt tháng, **104** Mở khóa, **124** Phát toàn hệ thống.

- **Manager** — **95** Gửi đơn cá nhân từ bảng tuần, **98** Đổi phạm vi báo cáo.

- **Employee** — Không thấy chức năng độc quyền.

Manager có hai lối thao tác riêng do kết hợp vai trò nhân sự và quản lý. Employee chia sẻ nghiệp vụ cá nhân với Manager. Không suy ra rằng Admin có quyền tự chấm công, tự tạo đơn hoặc được ghi nhận lượt đọc như một người nhận.

## 2. Ma trận phân quyền

“Có” thể hiện đường sử dụng trong phạm vi cho phép. “SQL” là quyền dữ liệu chưa có UI tương ứng. “Phần” là hỗ trợ giới hạn nêu ở mục chi tiết. “?” là chưa xác minh. “—” là không có quyền thao tác tương ứng hoặc không tìm thấy triển khai. Mobile gồm Android và iOS. Cột nền tảng chỉ phản ánh nhánh mã, không phải chứng nhận thiết bị. Với mục chưa có, dẫn chứng là nơi kiểm tra gần nhất.

| STT | Module | Chức năng | Admin | Manager | Employee | Web | Mobile | Trạng thái |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Xác thực | Đăng nhập | Có | Có | Có | Có | Có | Hoàn thiện |
| 2 | Xác thực | Phiên đăng nhập | Có | Có | Có | Có | Có | Hoàn thiện |
| 3 | Xác thực | Đăng xuất | Có | Có | Có | Có | Có | Hoàn thiện |
| 4 | Xác thực | Tự đăng ký | — | — | — | — | — | Chưa triển khai |
| 5 | Xác thực | Quên mật khẩu tự phục vụ | — | — | — | — | — | Chưa triển khai |
| 6 | Tài khoản và hồ sơ | Tài khoản | Có | Có | Có | Có | Có | Hoàn thiện |
| 7 | Tài khoản và hồ sơ | Hồ sơ cá nhân | Có | Có | Có | Có | Có | Hoàn thiện |
| 8 | Tài khoản và hồ sơ | Đổi mật khẩu | Có | Có | Có | Có | Có | Hoàn thiện |
| 9 | Tài khoản và hồ sơ | Đổi ảnh | Có | Có | Có | Có | Có | Hoàn thiện |
| 10 | Tài khoản và hồ sơ | Gỡ ảnh | Có | Có | Có | Có | Có | Hoàn thiện |
| 11 | Tài khoản và hồ sơ | Avatar dùng chung | Có | Có | Có | Có | Có | Hoàn thiện |
| 12 | Tài khoản và hồ sơ | Tự sửa họ tên | SQL | SQL | SQL | — | — | Một phần |
| 13 | Điều hướng và Dashboard | Trung tâm chức năng | Có | Có | Có | Có | Có | Hoàn thiện |
| 14 | Điều hướng và Dashboard | Banner cá nhân | Có | Có | Có | Có | Có | Hoàn thiện |
| 15 | Điều hướng và Dashboard | Ca cá nhân | — | Có | Có | Có | Có | Hoàn thiện |
| 16 | Điều hướng và Dashboard | Tiến độ và công việc | — | Có | Có | Có | Có | Hoàn thiện |
| 17 | Điều hướng và Dashboard | Theo dõi vận hành | Có | Có | — | Có | Có | Hoàn thiện |
| 18 | Điều hướng và Dashboard | Theo dõi ca và đơn | Có | Có | — | Có | Có | Hoàn thiện |
| 19 | Điều hướng và Dashboard | Tin mới và lối tắt | Có | Có | Có | Có | Có | Hoàn thiện |
| 20 | Nhân sự | Danh bạ | Có | Có | — | Có | Có | Hoàn thiện |
| 21 | Nhân sự | Xem chi tiết | Có | Có | Có | Có | Có | Hoàn thiện |
| 22 | Nhân sự | Tạo tài khoản nhân sự | Có | — | — | Có | Có | Hoàn thiện |
| 23 | Nhân sự | Sửa hồ sơ | Có | — | — | Có | Có | Hoàn thiện |
| 24 | Nhân sự | Trạng thái làm việc | Có | — | — | Có | Có | Hoàn thiện |
| 25 | Nhân sự | Điều chuyển | Có | — | — | Có | Có | Hoàn thiện |
| 26 | Nhân sự | Đặt lại mật khẩu | Có | — | — | Có | Có | Hoàn thiện |
| 27 | Nhân sự | Đổi vai trò sau tạo | — | — | — | — | — | Chưa triển khai |
| 28 | Chi nhánh và mạng | Danh sách và chi tiết | Có | Có | — | Có | Có | Hoàn thiện |
| 29 | Chi nhánh và mạng | Tạo chi nhánh | Có | — | — | Có | Có | Hoàn thiện |
| 30 | Chi nhánh và mạng | Cập nhật và bật tắt | Có | — | — | Có | Có | Hoàn thiện |
| 31 | Chi nhánh và mạng | Tra cứu địa chỉ | Có | — | — | Có | Có | Hoàn thiện |
| 32 | Chi nhánh và mạng | Bản đồ | Có | Có | — | Có | Có | Hoàn thiện |
| 33 | Chi nhánh và mạng | Thiết lập IPv4 Wi-Fi | Có | — | — | Có | Có | Hoàn thiện |
| 34 | Bộ phận | Quản trị danh mục | Có | — | — | Có | Có | Hoàn thiện |
| 35 | Bộ phận | Tra cứu bộ phận theo ngữ cảnh | Có | Có | Có | Có | Có | Hoàn thiện |
| 36 | Mẫu ca | Xem mẫu | Có | Có | — | Có | Có | Hoàn thiện |
| 37 | Mẫu ca | Tạo và sửa mẫu | Có | Có | — | Có | Có | Hoàn thiện |
| 38 | Mẫu ca | Bật hoặc ngừng mẫu | Có | Có | — | Có | Có | Hoàn thiện |
| 39 | Lịch và phân ca | Lịch tuần | Có | Có | — | Có | Có | Hoàn thiện |
| 40 | Lịch và phân ca | Phân lịch đơn | Có | Có | — | Có | Có | Hoàn thiện |
| 41 | Lịch và phân ca | Phân hàng loạt | Có | Có | — | Có | Có | Hoàn thiện |
| 42 | Lịch và phân ca | Phân người theo ô | Có | Có | — | Có | Có | Hoàn thiện |
| 43 | Lịch và phân ca | Sửa lịch | Có | Có | — | Có | Có | Hoàn thiện |
| 44 | Lịch và phân ca | Hủy lịch | Có | Có | — | Có | Có | Hoàn thiện |
| 45 | Lịch và phân ca | Lịch cá nhân | — | Có | Có | Có | Có | Hoàn thiện |
| 46 | Lịch và phân ca | Chi tiết ca | Có | Có | Có | Có | Có | Hoàn thiện |
| 47 | Lịch và phân ca | Đăng ký lịch rảnh | — | — | — | — | — | Chưa triển khai |
| 48 | Công việc trong ca | Việc cá nhân | — | Có | Có | Có | Có | Hoàn thiện |
| 49 | Công việc trong ca | Giao việc | Có | Có | — | Có | Có | Hoàn thiện |
| 50 | Công việc trong ca | Báo hoàn thành | — | Có | Có | Có | Có | Hoàn thiện |
| 51 | Công việc trong ca | Xác nhận công việc | Có | Có | — | Có | Có | Hoàn thiện |
| 52 | Khuôn mặt, GPS và camera | Đăng ký khuôn mặt | — | Có | Có | Có | Có | Hoàn thiện |
| 53 | Khuôn mặt, GPS và camera | Xóa mẫu | — | Có | Có | Có | Có | Hoàn thiện |
| 54 | Khuôn mặt, GPS và camera | Camera chấm công | — | Có | Có | Có | Có | Hoàn thiện |
| 55 | Khuôn mặt, GPS và camera | Đối chiếu 1:1 | — | Có | Có | Có | Có | Hoàn thiện |
| 56 | Khuôn mặt, GPS và camera | Kiểm tra người thật | — | Có | Có | Có | Có | Hoàn thiện |
| 57 | Khuôn mặt, GPS và camera | GPS | — | Có | Có | Có | Có | Hoàn thiện |
| 58 | Khuôn mặt, GPS và camera | Đối chiếu IPv4 bổ sung | — | Phần | Phần | — | — | Một phần |
| 59 | Chấm công | Chọn ca | — | Có | Có | Có | Có | Hoàn thiện |
| 60 | Chấm công | Check-in | — | Có | Có | Có | Có | Hoàn thiện |
| 61 | Chấm công | Check-out | — | Có | Có | Có | Có | Hoàn thiện |
| 62 | Chấm công | Quá hạn hoặc thiếu công | — | Có | Có | Có | Có | Hoàn thiện |
| 63 | Chấm công | Chấm công mô phỏng | — | Có | Có | Có | Có | Chỉ có UI |
| 64 | Lịch sử chấm công | Tra cứu phiên | Có | Có | Có | Có | Có | Hoàn thiện |
| 65 | Lịch sử chấm công | Đối chiếu công | Có | Có | Có | Có | Có | Hoàn thiện |
| 66 | Đơn từ ca | Xin nghỉ ca | — | Có | Có | Có | Có | Hoàn thiện |
| 67 | Đơn từ ca | Xin đi muộn | — | Có | Có | Có | Có | Hoàn thiện |
| 68 | Đơn từ ca | Xin về sớm | — | Có | Có | Có | Có | Hoàn thiện |
| 69 | Đơn từ ca | Ra ngoài trong ca | — | Có | Có | Có | Có | Hoàn thiện |
| 70 | Đơn từ ca | Đổi ca | — | Có | Có | Có | Có | Hoàn thiện |
| 71 | Đơn từ ca | Nhờ làm thay | — | Có | Có | Có | Có | Hoàn thiện |
| 72 | Đơn từ ca | Xoay ca cùng ngày | — | Có | Có | Có | Có | Hoàn thiện |
| 73 | Đơn từ ca | Ảnh minh chứng | — | Có | Có | Có | Có | Hoàn thiện |
| 74 | Đơn từ ca | Phép năm theo quỹ ngày | — | — | — | — | — | Chưa triển khai |
| 75 | Trung tâm yêu cầu | Đơn cá nhân | — | Có | Có | Có | Có | Hoàn thiện |
| 76 | Trung tâm yêu cầu | Hàng đợi duyệt | Có | Có | — | Có | Có | Hoàn thiện |
| 77 | Trung tâm yêu cầu | Tìm và mở đơn | Có | Có | Có | Có | Có | Hoàn thiện |
| 78 | Trung tâm yêu cầu | Phản hồi đồng nghiệp | — | Có | Có | Có | Có | Hoàn thiện |
| 79 | Trung tâm yêu cầu | Duyệt hoặc từ chối đơn thường | Có | Có | — | Có | Có | Hoàn thiện |
| 80 | Trung tâm yêu cầu | Xét bổ sung của Employee | Có | Có | — | Có | Có | Hoàn thiện |
| 81 | Trung tâm yêu cầu | Xét bổ sung của Manager | Có | — | — | Có | Có | Hoàn thiện |
| 82 | Bổ sung công | Bổ sung giờ vào | — | Có | Có | Có | Có | Hoàn thiện |
| 83 | Bổ sung công | Bổ sung giờ ra | — | Có | Có | Có | Có | Hoàn thiện |
| 84 | Bổ sung công | Bổ sung hai mốc | — | Có | Có | Có | Có | Hoàn thiện |
| 85 | Bổ sung công | Xin điều chỉnh giờ | — | Có | Có | Có | Có | Hoàn thiện |
| 86 | Bổ sung công | Bổ sung giờ làm thêm | — | Có | Có | Có | Có | Hoàn thiện |
| 87 | Bổ sung công | Ca ngoài lịch | — | Có | Có | Có | Có | Hoàn thiện |
| 88 | Bổ sung công | Đăng ký tăng ca trước khi làm | — | — | — | — | — | Chưa triển khai |
| 89 | Điều chỉnh công trực tiếp | Ghi công thay nhân viên | Có | Có | — | Có | Có | Hoàn thiện |
| 90 | Điều chỉnh công trực tiếp | Lịch sử điều chỉnh | Có | Có | Có | Có | Có | Hoàn thiện |
| 91 | Điều chỉnh công trực tiếp | Thu hồi | Có | — | — | Có | Có | Hoàn thiện |
| 92 | Bảng tuần | Lưới công theo người và ngày | Có | Có | — | Có | Có | Hoàn thiện |
| 93 | Bảng tuần | Xem liên chi nhánh | Có | — | — | Có | Có | Hoàn thiện |
| 94 | Bảng tuần | Thao tác từ ô | Có | Có | — | Có | Có | Hoàn thiện |
| 95 | Bảng tuần | Gửi đơn cá nhân từ bảng tuần | — | Có | — | Có | Có | Hoàn thiện |
| 96 | Tổng hợp tháng và hiệu quả | Giờ công cá nhân | — | Có | Có | Có | Có | Hoàn thiện |
| 97 | Tổng hợp tháng và hiệu quả | Báo cáo chi nhánh | Có | Có | — | Có | Có | Hoàn thiện |
| 98 | Tổng hợp tháng và hiệu quả | Đổi phạm vi báo cáo | — | Có | — | Có | Có | Hoàn thiện |
| 99 | Tổng hợp tháng và hiệu quả | Tính giờ | Có | Có | Có | Có | Có | Hoàn thiện |
| 100 | Tổng hợp tháng và hiệu quả | Hiệu quả theo chuyên cần | Có | Có | Có | Có | Có | Hoàn thiện |
| 101 | Chốt bảng công | Rà soát kỳ | Có | Có | — | Có | Có | Hoàn thiện |
| 102 | Chốt bảng công | Xác nhận không tính công | Có | — | — | Có | Có | Hoàn thiện |
| 103 | Chốt bảng công | Chốt tháng | Có | — | — | Có | Có | Hoàn thiện |
| 104 | Chốt bảng công | Mở khóa | Có | — | — | Có | Có | Hoàn thiện |
| 105 | Chốt bảng công | Lịch sử kỳ | Có | Có | — | Có | Có | Hoàn thiện |
| 106 | Excel | Xuất tuần | Có | Có | — | Có | Có | Hoàn thiện |
| 107 | Excel | Xuất tháng | Có | Có | — | Có | Có | Hoàn thiện |
| 108 | Excel | Nội dung tệp | Có | Có | — | Có | Có | Hoàn thiện |
| 109 | Thông báo | Hộp thư | Có | Có | Có | Có | Có | Hoàn thiện |
| 110 | Thông báo | Đọc và điều hướng | Có | Có | Có | Có | Có | Hoàn thiện |
| 111 | Thông báo | Đồng bộ đọc liên thiết bị | Phần | Phần | Phần | Có | Có | Một phần |
| 112 | Nhắc ca và push | Tùy chọn | — | Có | Có | Có | Có | Hoàn thiện |
| 113 | Nhắc ca và push | Nhắc lịch | — | Có | Có | Có | Có | Hoàn thiện |
| 114 | Nhắc ca và push | Nhắc ra ca | — | Có | Có | Có | Có | Hoàn thiện |
| 115 | Nhắc ca và push | Thông báo trình duyệt | — | Có | Có | Có | — | Hoàn thiện |
| 116 | Nhắc ca và push | Lịch nhắc thiết bị | — | Có | Có | — | Có | Hoàn thiện |
| 117 | Nhắc ca và push | Điều phối push | — | Có | Có | — | Có | Hoàn thiện |
| 118 | Nhắc ca và push | Giao push khi đóng app | — | ? | ? | — | ? | Chưa xác minh |
| 119 | Bảng tin nội bộ | Danh sách bài | Có | Có | Có | Có | Có | Hoàn thiện |
| 120 | Bảng tin nội bộ | Đọc toàn bài | Có | Có | Có | Có | Có | Hoàn thiện |
| 121 | Bảng tin nội bộ | Lượt đọc cá nhân | — | Có | Có | Có | Có | Hoàn thiện |
| 122 | Quản lý bài viết | Tra cứu quản trị | Có | Có | — | Có | Có | Hoàn thiện |
| 123 | Quản lý bài viết | Soạn và lưu nháp | Có | Có | — | Có | Có | Hoàn thiện |
| 124 | Quản lý bài viết | Phát toàn hệ thống | Có | — | — | Có | Có | Hoàn thiện |
| 125 | Quản lý bài viết | Đăng và chỉnh sửa | Có | Có | — | Có | Có | Hoàn thiện |
| 126 | Quản lý bài viết | Ảnh bài viết | Có | Có | — | Có | Có | Hoàn thiện |
| 127 | Quản lý bài viết | Ghim hoặc bỏ ghim | Có | Có | — | Có | Có | Hoàn thiện |
| 128 | Quản lý bài viết | Gỡ bài | Có | Có | — | Có | Có | Hoàn thiện |
| 129 | Quản lý bài viết | Theo dõi người đọc | Có | Có | — | Có | Có | Hoàn thiện |
| 130 | Quản lý bài viết | Lịch sử bài | Có | Có | — | Có | Có | Hoàn thiện |
| 131 | Kiểm soát truy cập và nhật ký | Bảo vệ màn hình và dữ liệu | Có | Có | Có | Có | Có | Hoàn thiện |
| 132 | Kiểm soát truy cập và nhật ký | Dấu vết lịch | Có | Có | — | Có | Có | Hoàn thiện |
| 133 | Kiểm soát truy cập và nhật ký | Tra nhật ký giao dịch | SQL | SQL | SQL | — | — | Một phần |
| 134 | Kiểm soát truy cập và nhật ký | Nhật ký toàn hệ thống | — | — | — | — | — | Chưa triển khai |

## 3. Chi tiết và bằng chứng

A = Admin, M = Manager, E = Employee. Nhãn SQL dẫn đến số thứ tự tại phụ lục migration. Mỗi mục kế thừa nguồn dữ liệu của module khi phù hợp. Dòng đã ghi rõ RPC chỉ ghi thêm đối tượng đặc thù. Mở liên kết hàm để tới khai báo. Với hàm trùng tên, xem thêm phiên bản và chữ ký trong phụ lục.

### 01. Xác thực

**Nguồn chung** · profiles, auth.users, has_role · SQL 01, 02.

**1. Đăng nhập** · Hoàn thiện · A/M/E · Web, Android, iOS  
Email và mật khẩu, tải profile và kiểm tra ID trước khi vào Dashboard.  
[`/login`](app/login.tsx) · [`/`](app/index.tsx) — profiles, auth.users, has_role  
[`SessionProvider · src/auth/SessionProvider.tsx:20`](src/auth/SessionProvider.tsx#L20) · [`signIn · src/auth/SessionProvider.tsx:84`](src/auth/SessionProvider.tsx#L84) · [`loadProfile · src/auth/SessionProvider.tsx:24`](src/auth/SessionProvider.tsx#L24)

**2. Phiên đăng nhập** · Hoàn thiện · A/M/E · Web, Android, iOS  
Khôi phục phiên, theo dõi sự kiện Auth và xử lý hồ sơ không hợp lệ.  
[`/login`](app/login.tsx) · [`/`](app/index.tsx) — profiles, auth.users, has_role  
[`authReducer · src/auth/authState.ts:25`](src/auth/authState.ts#L25) · [`isAuthenticated · src/auth/authState.ts:47`](src/auth/authState.ts#L47) · [`getAuthRoute · src/auth/authState.ts:51`](src/auth/authState.ts#L51)

**3. Đăng xuất** · Hoàn thiện · A/M/E · Web, Android, iOS  
Dừng nhắc theo tài khoản và kết thúc phiên cục bộ.  
[`/account`](app/account.tsx) — profiles, auth.users, has_role  
[`signOut · src/auth/SessionProvider.tsx:92`](src/auth/SessionProvider.tsx#L92) · [`stopReminderAccount · src/notifications/service.ts:134`](src/notifications/service.ts#L134)

**4. Tự đăng ký** · Chưa triển khai · — · Không có UI riêng  
Không thấy signUp công khai. Tạo nhân sự là nghiệp vụ riêng.  
Không có route riêng — Không tìm thấy đối tượng riêng  
[`signIn · src/auth/SessionProvider.tsx:84`](src/auth/SessionProvider.tsx#L84) · [`createEmployee · src/phase2/service.ts:36`](src/phase2/service.ts#L36)

**5. Quên mật khẩu tự phục vụ** · Chưa triển khai · — · Không có UI riêng  
Không thấy yêu cầu liên kết khôi phục và nhập lại mật khẩu khi chưa đăng nhập.  
Không có route riêng — Không tìm thấy đối tượng riêng  
[`changeOwnPassword · src/auth/accountService.ts:54`](src/auth/accountService.ts#L54)

### 02. Tài khoản và hồ sơ

**Nguồn chung** · profiles, employees, auth.users, storage.objects (avatars) · SQL 01, 05, 18, 27.

**6. Tài khoản** · Hoàn thiện · A/M/E · Web, Android, iOS  
Xem tên, email, vai trò, phiên bản và lối vào cài đặt.  
[`/account`](app/account.tsx) · [`/personal-profile`](app/personal-profile.tsx) — profiles, employees, auth.users, storage.objects (avatars)  
[`AccountScreen · src/hrm/AccountScreen.tsx:250`](src/hrm/AccountScreen.tsx#L250)

**7. Hồ sơ cá nhân** · Hoàn thiện · A/M/E · Web, Android, iOS  
Xem thông tin liên hệ và công việc nếu có hồ sơ nhân sự. Tab lịch sử mở lịch sử chấm công.  
[`/account`](app/account.tsx) · [`/personal-profile`](app/personal-profile.tsx) — profiles, employees, auth.users, storage.objects (avatars)  
[`PersonalProfile · src/hrm/PersonalProfile.tsx:67`](src/hrm/PersonalProfile.tsx#L67) · [`listEmployees · src/phase2/service.ts:21`](src/phase2/service.ts#L21)

**8. Đổi mật khẩu** · Hoàn thiện · A/M/E · Web, Android, iOS  
Kiểm tra dữ liệu, xác thực lại mật khẩu hiện tại rồi cập nhật Auth.  
[`/account`](app/account.tsx) · [`/personal-profile`](app/personal-profile.tsx) — profiles, employees, auth.users, storage.objects (avatars)  
[`validatePasswordChange · src/auth/accountService.ts:33`](src/auth/accountService.ts#L33) · [`changeOwnPassword · src/auth/accountService.ts:54`](src/auth/accountService.ts#L54)

**9. Đổi ảnh** · Hoàn thiện · A/M/E · Web, Android, iOS  
Chọn và chuẩn bị ảnh tối đa 2 MiB, tải lên thư mục UID, ghi avatar_url vào metadata.  
[`/account`](app/account.tsx) · [`/personal-profile`](app/personal-profile.tsx) — profiles, employees, auth.users, storage.objects (avatars)  
[`prepareAvatarImage · src/auth/accountService.ts:68`](src/auth/accountService.ts#L68) · [`uploadUserAvatar · src/auth/accountService.ts:93`](src/auth/accountService.ts#L93)

**10. Gỡ ảnh** · Hoàn thiện · A/M/E · Web, Android, iOS  
Xác nhận, xóa liên kết và xử lý tệp cũ thuộc tài khoản.  
[`/account`](app/account.tsx) · [`/personal-profile`](app/personal-profile.tsx) — profiles, employees, auth.users, storage.objects (avatars)  
[`PhotoMenu · src/hrm/PersonalProfile.tsx:40`](src/hrm/PersonalProfile.tsx#L40) · [`removeUserAvatar · src/auth/accountService.ts:121`](src/auth/accountService.ts#L121)

**11. Avatar dùng chung** · Hoàn thiện · A/M/E · Web, Android, iOS  
Đọc metadata chủ tài khoản hoặc tệp mới nhất của nhân viên, làm mới bộ nhớ đệm và dự phòng chữ cái.  
[`/account`](app/account.tsx) · [`/personal-profile`](app/personal-profile.tsx) — profiles, employees, auth.users, storage.objects (avatars)  
[`extractAvatarUrl · src/auth/accountService.ts:16`](src/auth/accountService.ts#L16) · [`readEmployeeAvatar · src/auth/accountService.ts:22`](src/auth/accountService.ts#L22) · [`EmployeeAvatar · src/hrm/EmployeeAvatar.tsx:79`](src/hrm/EmployeeAvatar.tsx#L79) · [`refreshEmployeeAvatars · src/hrm/EmployeeAvatar.tsx:44`](src/hrm/EmployeeAvatar.tsx#L44)

**12. Tự sửa họ tên** · Một phần · A/M/E · Không có UI riêng  
SQL cho phép cập nhật tên của mình nhưng chưa thấy form tự sửa trong hồ sơ.  
Không có route riêng — profiles, Users can update their own name  
[`PersonalProfile · src/hrm/PersonalProfile.tsx:67`](src/hrm/PersonalProfile.tsx#L67)

### 03. Điều hướng và Dashboard

**Nguồn chung** · profiles, employees, work_schedules, attendance_sessions, employee_requests, shift_tasks, news_feed · SQL 05, 08, 09, 15, 18, 23, 24, 25.

**13. Trung tâm chức năng** · Hoàn thiện · A/M/E · Web, Android, iOS  
Tìm tác vụ, lọc theo vai trò, điều hướng từ sidebar hoặc thanh dưới.  
[`/task-center`](app/task-center.tsx) — profiles.role  
[`TaskCenter · src/hrm/TaskCenter.tsx:91`](src/hrm/TaskCenter.tsx#L91) · [`taskGroupsFor · src/hrm/taskNavigation.ts:48`](src/hrm/taskNavigation.ts#L48) · [`AppShell · src/hrm/AppShell.tsx:36`](src/hrm/AppShell.tsx#L36)

**14. Banner cá nhân** · Hoàn thiện · A/M/E · Web, Android, iOS  
Lời chào theo giờ Việt Nam, ngày, ảnh, tên, vai trò hoặc mã và thông tin công việc.  
[`/dashboard`](app/dashboard.tsx) — profiles, employees, work_schedules, attendance_sessions, employee_requests, shift_tasks, news_feed  
[`HomeScreen · src/hrm/HomeScreen.tsx:234`](src/hrm/HomeScreen.tsx#L234) · [`Greeting · src/hrm/HomeScreen.tsx:159`](src/hrm/HomeScreen.tsx#L159) · [`listEmployees · src/phase2/service.ts:21`](src/phase2/service.ts#L21)

**15. Ca cá nhân** · Hoàn thiện · M/E · Web, Android, iOS  
Ưu tiên phiên mở hoặc ca có thể thao tác, xem ca khác và ca tiếp theo, nhắc thiếu công, mở Check-in hoặc Check-out đúng ca.  
[`/dashboard`](app/dashboard.tsx) — profiles, employees, work_schedules, attendance_sessions, employee_requests, shift_tasks, news_feed  
[`DashboardAttendanceCard · src/hrm/DashboardAttendanceCard.tsx:83`](src/hrm/DashboardAttendanceCard.tsx#L83) · [`dashboardShifts · src/hrm/dashboardShifts.ts:5`](src/hrm/dashboardShifts.ts#L5) · [`readDashboardAttendance · src/phase4/checkInService.ts:96`](src/phase4/checkInService.ts#L96)

**16. Tiến độ và công việc** · Hoàn thiện · M/E · Web, Android, iOS  
Tổng giờ tháng, số ca hoàn thành, tỷ lệ so với lịch và danh sách việc còn lại.  
[`/dashboard`](app/dashboard.tsx) — profiles, employees, work_schedules, attendance_sessions, employee_requests, shift_tasks, news_feed  
[`Month · src/hrm/HomeScreen.tsx:129`](src/hrm/HomeScreen.tsx#L129) · [`loadTimesheet · src/phase5/service.ts:231`](src/phase5/service.ts#L231) · [`useMyTasks · src/hrm/HomeScreen.tsx:41`](src/hrm/HomeScreen.tsx#L41)

**17. Theo dõi vận hành** · Hoàn thiện · A/M · Web, Android, iOS  
Chọn chi nhánh, bộ phận và ngày. Đếm có lịch, đã vào, đi muộn và thiếu công, mở chi tiết theo bộ phận.  
[`/dashboard`](app/dashboard.tsx) — profiles, employees, work_schedules, attendance_sessions, employee_requests, shift_tasks, news_feed  
[`ManagementScheduleSummary · src/hrm/ManagementScheduleSummary.tsx:85`](src/hrm/ManagementScheduleSummary.tsx#L85) · [`loadTimesheetRange · src/phase5/service.ts:236`](src/phase5/service.ts#L236)

**18. Theo dõi ca và đơn** · Hoàn thiện · A/M · Web, Android, iOS  
Nhóm ca, xem số người và mở chi tiết, đếm đơn chờ theo loại trong chi nhánh.  
[`/dashboard`](app/dashboard.tsx) — profiles, employees, work_schedules, attendance_sessions, employee_requests, shift_tasks, news_feed  
[`groupDailyShifts · src/phase3/grouping.ts:46`](src/phase3/grouping.ts#L46) · [`ManagementScheduleSummary · src/hrm/ManagementScheduleSummary.tsx:85`](src/hrm/ManagementScheduleSummary.tsx#L85) · [`listRequests · src/phase5/service.ts:32`](src/phase5/service.ts#L32)

**19. Tin mới và lối tắt** · Hoàn thiện · A/M/E · Web, Android, iOS  
Chọn tin mới nhất theo ngày đăng trong phạm vi, kể cả khi có bài ghim. Mở tác vụ theo vai trò.  
[`/dashboard`](app/dashboard.tsx) — profiles, employees, work_schedules, attendance_sessions, employee_requests, shift_tasks, news_feed  
[`latestNews · src/hrm/HomeScreen.tsx:100`](src/hrm/HomeScreen.tsx#L100) · [`listNews · src/newsfeed/service.ts:55`](src/newsfeed/service.ts#L55) · [`Shortcuts · src/hrm/HomeScreen.tsx:87`](src/hrm/HomeScreen.tsx#L87)

### 04. Nhân sự

**Nguồn chung** · profiles, employees, branch_assignments, departments, list_employee_directory_departments · SQL 03, 04, 05, 06, 08, 18.

**20. Danh bạ** · Hoàn thiện · A/M · Web, Android, iOS  
Tra tên hoặc mã, lọc chi nhánh, bộ phận, vai trò và trạng thái, mở nhân viên.  
[`/employees`](app/employees/index.tsx) — profiles, employees, branch_assignments, departments, list_employee_directory_departments  
[`EmployeesScreen · src/hrm/EmployeeListScreen.tsx:40`](src/hrm/EmployeeListScreen.tsx#L40) · [`listEmployees · src/phase2/service.ts:21`](src/phase2/service.ts#L21)

**21. Xem chi tiết** · Hoàn thiện · A/M/E · Web, Android, iOS  
Xem liên hệ, thông tin phân công, loại hình làm việc, ngày bắt đầu. Employee chỉ có bản thân qua route, không có danh bạ.  
[`/employees/[id]`](app/employees/%5Bid%5D.tsx) — profiles, employees, branch_assignments, departments, list_employee_directory_departments  
[`EmployeeDetailScreen · src/hrm/EmployeeDetailScreen.tsx:53`](src/hrm/EmployeeDetailScreen.tsx#L53) · [`listEmployees · src/phase2/service.ts:21`](src/phase2/service.ts#L21)

**22. Tạo tài khoản nhân sự** · Hoàn thiện · A · Web, Android, iOS  
Chọn Manager hoặc Employee, nhập thông tin công việc, tạo Auth và hồ sơ, có xử lý bù khi RPC lỗi.  
[`/employees/new`](app/employees/new.tsx) — admin-create-employee → admin_create_employee_record, auth.users, employees  
[`NewEmployeeScreen · src/hrm/NewEmployeeScreen.tsx:12`](src/hrm/NewEmployeeScreen.tsx#L12) · [`createEmployee · src/phase2/service.ts:36`](src/phase2/service.ts#L36)

**23. Sửa hồ sơ** · Hoàn thiện · A · Web, Android, iOS  
Họ tên, điện thoại, loại hình, ngày vào làm và bộ phận.  
[`/employees/[id]`](app/employees/%5Bid%5D.tsx) — admin_update_employee_record  
[`updateEmployee · src/phase2/service.ts:51`](src/phase2/service.ts#L51) · [`canEditEmployeeBusinessData · src/phase2/validation.ts:37`](src/phase2/validation.ts#L37)

**24. Trạng thái làm việc** · Hoàn thiện · A · Web, Android, iOS  
Ngừng hoặc kích hoạt, giữ dữ liệu. Không đồng nghĩa khóa tài khoản Auth.  
[`/employees/[id]`](app/employees/%5Bid%5D.tsx) — employees.is_active, admin_update_employee_record  
[`updateEmployee · src/phase2/service.ts:51`](src/phase2/service.ts#L51) · [`EmployeeDetailScreen · src/hrm/EmployeeDetailScreen.tsx:53`](src/hrm/EmployeeDetailScreen.tsx#L53)

**25. Điều chuyển** · Hoàn thiện · A · Web, Android, iOS  
Kết thúc phân công cũ, tạo phân công ở chi nhánh hoạt động.  
[`/employees/[id]`](app/employees/%5Bid%5D.tsx) — branch_assignments, admin_assign_user_to_branch  
[`assignEmployeeToBranch · src/phase2/service.ts:63`](src/phase2/service.ts#L63)

**26. Đặt lại mật khẩu** · Hoàn thiện · A · Web, Android, iOS  
Kiểm tra đích Manager hoặc Employee, nhập hoặc tạo mật khẩu tạm, gửi Edge Function.  
[`/employees/[id]`](app/employees/%5Bid%5D.tsx) — admin-reset-password, profiles, auth.users  
[`adminResetEmployeePassword · src/phase2/service.ts:67`](src/phase2/service.ts#L67) · [`generateTemporaryPassword · src/phase2/validation.ts:71`](src/phase2/validation.ts#L71) · [`canResetEmployeePassword · src/phase2/validation.ts:39`](src/phase2/validation.ts#L39)

**27. Đổi vai trò sau tạo** · Chưa triển khai · — · Không có UI riêng  
Payload cập nhật nhân viên không có vai trò, không thấy màn hình riêng.  
Không có route riêng — Không tìm thấy đối tượng riêng  
[`updateEmployee · src/phase2/service.ts:51`](src/phase2/service.ts#L51)

### 05. Chi nhánh và mạng

**Nguồn chung** · branches, branch_assignments, has_active_branch_assignment · SQL 03, 05, 07, 08, 28, 29.

**28. Danh sách và chi tiết** · Hoàn thiện · A/M · Web, Android, iOS  
Xem địa chỉ, vị trí, bán kính, IP và trạng thái của điểm được phép.  
[`/branches`](app/branches/index.tsx) · [`/branches/[id]`](app/branches/%5Bid%5D.tsx) — branches, branch_assignments, has_active_branch_assignment  
[`BranchListScreen · src/components/branches/BranchListScreen.tsx:13`](src/components/branches/BranchListScreen.tsx#L13) · [`BranchDetailForm · src/components/branches/BranchDetailScreen.tsx:25`](src/components/branches/BranchDetailScreen.tsx#L25) · [`listBranches · src/phase2/service.ts:5`](src/phase2/service.ts#L5)

**29. Tạo chi nhánh** · Hoàn thiện · A · Web, Android, iOS  
Nhập mã, tên, địa điểm và cấu hình chấm công, kiểm tra trước khi lưu.  
[`/branches/new`](app/branches/new.tsx) — branches, branch_assignments, has_active_branch_assignment  
[`NewBranchForm · src/components/branches/NewBranchScreen.tsx:21`](src/components/branches/NewBranchScreen.tsx#L21) · [`validateBranchDraft · src/phase2/validation.ts:26`](src/phase2/validation.ts#L26) · [`createBranch · src/phase2/service.ts:13`](src/phase2/service.ts#L13)

**30. Cập nhật và bật tắt** · Hoàn thiện · A · Web, Android, iOS  
Đổi dữ liệu, cấu hình bán kính hoặc xác nhận ngừng hoạt động.  
[`/branches`](app/branches/index.tsx) · [`/branches/[id]`](app/branches/%5Bid%5D.tsx) — branches, branch_assignments, has_active_branch_assignment  
[`BranchDetailForm · src/components/branches/BranchDetailScreen.tsx:25`](src/components/branches/BranchDetailScreen.tsx#L25) · [`toggleActive · src/components/branches/BranchListScreen.tsx:47`](src/components/branches/BranchListScreen.tsx#L47) · [`updateBranch · src/phase2/service.ts:17`](src/phase2/service.ts#L17)

**31. Tra cứu địa chỉ** · Hoàn thiện · A · Web, Android, iOS  
Gợi ý từ khóa và tra ngược tọa độ qua proxy Geoapify.  
[`/branches/new`](app/branches/new.tsx) · [`/branches/[id]`](app/branches/%5Bid%5D.tsx) — admin-places-proxy, profiles  
[`AddressAutocomplete · src/components/branches/AddressAutocomplete.tsx:9`](src/components/branches/AddressAutocomplete.tsx#L9) · [`autocompletePlaces · src/services/geoapify.service.ts:13`](src/services/geoapify.service.ts#L13) · [`reverseGeocodePlace · src/services/geoapify.service.ts:23`](src/services/geoapify.service.ts#L23)

**32. Bản đồ** · Hoàn thiện · A/M · Web, Android, iOS  
Hiển thị vị trí, lấy ticket ô bản đồ theo quyền. Chỉ Admin chỉnh điểm.  
[`/branches/[id]`](app/branches/%5Bid%5D.tsx) — admin-map-tiles, profiles, branch_assignments  
[`BranchMap · src/components/branches/BranchMap.native.tsx:16`](src/components/branches/BranchMap.native.tsx#L16) · [`BranchMap · src/components/branches/BranchMap.web.tsx:47`](src/components/branches/BranchMap.web.tsx#L47) · [`LocationPreview · src/components/branches/LocationPreview.tsx:5`](src/components/branches/LocationPreview.tsx#L5) · [`getGeoapifyTileProxyUrl · src/services/mapTiles.service.ts:3`](src/services/mapTiles.service.ts#L3)

**33. Thiết lập IPv4 Wi-Fi** · Hoàn thiện · A · Web, Android, iOS  
Nhận diện kết nối, nhập hoặc tra IP công cộng, kiểm tra định dạng và lưu tùy chọn.  
[`/branches/new`](app/branches/new.tsx) · [`/branches/[id]`](app/branches/%5Bid%5D.tsx) — branches, branch_assignments, has_active_branch_assignment  
[`WifiIpInput · src/components/branches/WifiIpInput.tsx:11`](src/components/branches/WifiIpInput.tsx#L11) · [`validateWifiConfig · src/phase2/validation.ts:20`](src/phase2/validation.ts#L20) · [`getCurrentPublicIpv4 · src/services/network.service.ts:14`](src/services/network.service.ts#L14)

### 06. Bộ phận

**Nguồn chung** · departments, department_catalogue, department_create, department_edit · SQL 18.

**34. Quản trị danh mục** · Hoàn thiện · A · Web, Android, iOS  
Xem, tạo, sửa tên và mã, bật hoặc ngừng sử dụng có xác nhận.  
[`/departments`](app/departments.tsx) — departments, department_catalogue, department_create, department_edit  
[`DepartmentsScreen · src/hrm/DepartmentsScreen.tsx:70`](src/hrm/DepartmentsScreen.tsx#L70) · [`Catalogue · src/hrm/DepartmentsScreen.tsx:13`](src/hrm/DepartmentsScreen.tsx#L13) · [`saveDepartment · src/phase2/departments.ts:11`](src/phase2/departments.ts#L11)

**35. Tra cứu bộ phận theo ngữ cảnh** · Hoàn thiện · A/M/E · Web, Android, iOS  
Đọc danh mục để hiển thị hoặc lọc dữ liệu được phép, phân biệt bộ phận hiện tại và lúc xếp ca.  
[`/timesheet`](app/timesheet.tsx) · [`/employees`](app/employees/index.tsx) · [`/attendance-overview`](app/attendance-overview.tsx) — employees, departments, work_schedules.department_id_snapshot  
[`listDepartments · src/phase2/departments.ts:4`](src/phase2/departments.ts#L4) · [`matchesDepartment · src/phase2/departments.ts:32`](src/phase2/departments.ts#L32)

### 07. Mẫu ca

**Nguồn chung** · shifts, shift_departments, phase3_can_manage_branch · SQL 08, 18.

**36. Xem mẫu** · Hoàn thiện · A/M · Web, Android, iOS  
Xem giờ làm, nghỉ, hiệu lực theo chi nhánh.  
[`/shifts`](app/shifts.tsx) — shifts, shift_departments, phase3_can_manage_branch  
[`ShiftScreen · src/components/scheduling/ShiftScreen.tsx:107`](src/components/scheduling/ShiftScreen.tsx#L107) · [`listShifts · src/phase3/service.ts:104`](src/phase3/service.ts#L104)

**37. Tạo và sửa mẫu** · Hoàn thiện · A/M · Web, Android, iOS  
Kiểm tra mã, khung giờ, ca qua đêm, phút nghỉ, giới hạn bộ phận.  
[`/shifts`](app/shifts.tsx) — phase3_shift_save_with_departments, phase3_shift_create, phase3_shift_update  
[`ShiftEditor · src/components/scheduling/ShiftScreen.tsx:16`](src/components/scheduling/ShiftScreen.tsx#L16) · [`validateShift · src/phase3/validation.ts:12`](src/phase3/validation.ts#L12) · [`createShift · src/phase3/service.ts:129`](src/phase3/service.ts#L129) · [`updateShift · src/phase3/service.ts:133`](src/phase3/service.ts#L133)

**38. Bật hoặc ngừng mẫu** · Hoàn thiện · A/M · Web, Android, iOS  
Kiểm soát chọn mẫu cho phân ca, giữ lịch sử.  
[`/shifts`](app/shifts.tsx) — phase3_shift_set_active  
[`changeActive · src/components/scheduling/ShiftScreen.tsx:70`](src/components/scheduling/ShiftScreen.tsx#L70) · [`setShiftActive · src/phase3/service.ts:137`](src/phase3/service.ts#L137)

### 08. Lịch và phân ca

**Nguồn chung** · work_schedules, shifts, employees, branch_assignments, shift_departments · SQL 08, 09, 15, 17, 18, 23, 24, 27.

**39. Lịch tuần** · Hoàn thiện · A/M · Web, Android, iOS  
Chuyển tuần, lọc, nhóm theo ca và người. Xem cảnh báo nhân viên, chi nhánh ngừng hoạt động hoặc phân công không hợp lệ.  
[`/schedules`](app/schedules.tsx) — phase3_list_schedule_validity, work_schedules  
[`ScheduleScreen · src/components/scheduling/ScheduleScreen.tsx:389`](src/components/scheduling/ScheduleScreen.tsx#L389) · [`WeeklyShiftMatrix · src/components/scheduling/WeeklyShiftMatrix.tsx:10`](src/components/scheduling/WeeklyShiftMatrix.tsx#L10) · [`DailyShiftCards · src/components/scheduling/MobileSchedule.tsx:37`](src/components/scheduling/MobileSchedule.tsx#L37) · [`listValidity · src/phase3/service.ts:240`](src/phase3/service.ts#L240)

**40. Phân lịch đơn** · Hoàn thiện · A/M · Web, Android, iOS  
Chọn người, mẫu, ngày và ghi chú. Kiểm tra điều kiện, xung đột và phiên bản mẫu.  
[`/schedules`](app/schedules.tsx) — phase3_work_schedule_create_checked, phase3_work_schedule_create  
[`ScheduleForm · src/components/scheduling/ScheduleForm.tsx:21`](src/components/scheduling/ScheduleForm.tsx#L21) · [`createSchedule · src/phase3/service.ts:159`](src/phase3/service.ts#L159) · [`validateSchedule · src/phase3/validation.ts:31`](src/phase3/validation.ts#L31)

**41. Phân hàng loạt** · Hoàn thiện · A/M · Web, Android, iOS  
Chọn nhiều người và ngày, xem trước tối đa 200 cặp và gửi lô.  
[`/schedules`](app/schedules.tsx) — phase3_work_schedule_bulk_create_checked, phase3_work_schedule_bulk_create  
[`buildBulkEntries · src/phase3/validation.ts:47`](src/phase3/validation.ts#L47) · [`bulkCreateSchedules · src/phase3/service.ts:182`](src/phase3/service.ts#L182)

**42. Phân người theo ô** · Hoàn thiện · A/M · Web, Android, iOS  
Chọn hoặc bỏ nhiều người trong ô ngày và ca, giữ lịch bị bảo vệ.  
[`/assign-employees`](app/assign-employees.tsx) · [`/schedules`](app/schedules.tsx) — phase3_save_schedule_cell  
[`AssignmentPanel · src/hrm/AssignmentScreen.tsx:387`](src/hrm/AssignmentScreen.tsx#L387) · [`saveScheduleCell · src/phase3/service.ts:230`](src/phase3/service.ts#L230) · [`protectedScheduleIds · src/phase3/service.ts:210`](src/phase3/service.ts#L210)

**43. Sửa lịch** · Hoàn thiện · A/M · Web, Android, iOS  
Kiểm tra lịch được sửa, đổi thông tin và xác định khi nào cần chụp lại dữ liệu mẫu.  
[`/schedules`](app/schedules.tsx) — phase3_work_schedule_update  
[`canEditSchedule · src/phase3/validation.ts:27`](src/phase3/validation.ts#L27) · [`refreshesSnapshot · src/phase3/validation.ts:23`](src/phase3/validation.ts#L23) · [`updateSchedule · src/phase3/service.ts:179`](src/phase3/service.ts#L179)

**44. Hủy lịch** · Hoàn thiện · A/M · Web, Android, iOS  
Xác nhận, lưu lý do và người hủy. Không xóa vật lý.  
[`/schedules`](app/schedules.tsx) — phase3_work_schedule_cancel, phase3_branch_actor_labels  
[`cancelSchedule · src/phase3/service.ts:207`](src/phase3/service.ts#L207) · [`resolveBranchActorLabels · src/phase3/service.ts:82`](src/phase3/service.ts#L82)

**45. Lịch cá nhân** · Hoàn thiện · M/E · Web, Android, iOS  
Xem tuần, tổng hợp, trạng thái ca, cảnh báo và ca bổ sung của mình.  
[`/my-schedule`](app/my-schedule.tsx) — work_schedules, shifts, employees, branch_assignments, shift_departments  
[`PersonalScheduleScreen · src/components/scheduling/PersonalScheduleScreen.tsx:97`](src/components/scheduling/PersonalScheduleScreen.tsx#L97) · [`listPersonalWeek · src/phase3/service.ts:279`](src/phase3/service.ts#L279) · [`listPersonalSummary · src/phase3/service.ts:284`](src/phase3/service.ts#L284) · [`SupplementalShiftCard · src/components/scheduling/SupplementalShiftCard.tsx:7`](src/components/scheduling/SupplementalShiftCard.tsx#L7)

**46. Chi tiết ca** · Hoàn thiện · A/M/E · Web, Android, iOS  
Xem lịch, giờ thực tế, đơn, ảnh và nhiệm vụ theo quyền, cả ca bổ sung hoặc điều chỉnh.  
[`/shift-details/[id]`](app/shift-details/%5Bid%5D.tsx) — work_schedules, shift_tasks, employee_requests, attendance_sessions, attendance_corrections  
[`ShiftDetailsScreen · src/phase5/ShiftDetailsScreen.tsx:349`](src/phase5/ShiftDetailsScreen.tsx#L349) · [`readShiftDetails · src/phase5/service.ts:163`](src/phase5/service.ts#L163) · [`readSupplementalShift · src/phase5/service.ts:217`](src/phase5/service.ts#L217) · [`readCorrectionShift · src/phase5/service.ts:224`](src/phase5/service.ts#L224)

**47. Đăng ký lịch rảnh** · Chưa triển khai · — · Không có UI riêng  
Không thấy khai báo hoặc tổng hợp khoảng rảnh do nhân viên nhập. Danh sách đủ điều kiện phân ca là cơ chế khác.  
Không có route riêng — Không tìm thấy đối tượng riêng  
[`schedulingEmployees · src/phase3/service.ts:73`](src/phase3/service.ts#L73)

### 09. Công việc trong ca

**Nguồn chung** · shift_tasks, work_schedules, shift_tasks_read, shift_task_save · SQL 15.

**48. Việc cá nhân** · Hoàn thiện · M/E · Web, Android, iOS  
Xem việc chưa hoàn tất từ hôm qua tới 14 ngày tới, mở phần việc của ca.  
[`/my-tasks`](app/my-tasks.tsx) — shift_tasks, work_schedules, shift_tasks_read, shift_task_save  
[`MyTasksScreen · src/hrm/HomeScreen.tsx:240`](src/hrm/HomeScreen.tsx#L240) · [`useMyTasks · src/hrm/HomeScreen.tsx:41`](src/hrm/HomeScreen.tsx#L41)

**49. Giao việc** · Hoàn thiện · A/M · Web, Android, iOS  
Nhập đầu việc và ghi ASSIGN theo lịch quản lý.  
[`/shift-details/[id]`](app/shift-details/%5Bid%5D.tsx) — shift_tasks, work_schedules, shift_tasks_read, shift_task_save  
[`ShiftDetailsScreen · src/phase5/ShiftDetailsScreen.tsx:349`](src/phase5/ShiftDetailsScreen.tsx#L349) · [`saveShiftTask · src/phase5/service.ts:132`](src/phase5/service.ts#L132)

**50. Báo hoàn thành** · Hoàn thiện · M/E · Web, Android, iOS  
Người được phân ca ghi COMPLETE khi đủ điều kiện.  
[`/shift-details/[id]`](app/shift-details/%5Bid%5D.tsx) — shift_tasks, work_schedules, shift_tasks_read, shift_task_save  
[`ShiftDetailsScreen · src/phase5/ShiftDetailsScreen.tsx:349`](src/phase5/ShiftDetailsScreen.tsx#L349) · [`saveShiftTask · src/phase5/service.ts:132`](src/phase5/service.ts#L132)

**51. Xác nhận công việc** · Hoàn thiện · A/M · Web, Android, iOS  
Ghi REVIEW và nhận xét cho việc đã hoàn thành.  
[`/shift-details/[id]`](app/shift-details/%5Bid%5D.tsx) — shift_tasks, work_schedules, shift_tasks_read, shift_task_save  
[`ShiftDetailsScreen · src/phase5/ShiftDetailsScreen.tsx:349`](src/phase5/ShiftDetailsScreen.tsx#L349) · [`saveShiftTask · src/phase5/service.ts:132`](src/phase5/service.ts#L132)

### 10. Khuôn mặt, GPS và camera

**Nguồn chung** · biometric_private.face_enrollments, private.attendance_challenges, private.attendance_verification_results · SQL 09, 10, 11, 12, 14, 28, 29.

**52. Đăng ký khuôn mặt** · Hoàn thiện · M/E · Web, Android, iOS  
Đọc trạng thái, xin đồng ý, chụp và gửi ảnh tạo mẫu cá nhân. Cần máy chủ AI.  
[`/face-enrollment`](app/face-enrollment.tsx) — my_face_enrollment_status, biometric_private.insert_enrollment  
[`FaceEnrollmentScreen · src/phase4/FaceEnrollmentScreen.tsx:178`](src/phase4/FaceEnrollmentScreen.tsx#L178) · [`FaceCamera · src/phase4/FaceCamera.tsx:206`](src/phase4/FaceCamera.tsx#L206) · [`requestEnrollment · src/phase4/enrollmentService.ts:215`](src/phase4/enrollmentService.ts#L215) · [`enroll · ai-service/app/enrollment.py:307`](ai-service/app/enrollment.py#L307) · [`enroll · src/phase4/FaceEnrollmentScreen.tsx:85`](src/phase4/FaceEnrollmentScreen.tsx#L85)

**53. Xóa mẫu** · Hoàn thiện · M/E · Web, Android, iOS  
Xác nhận xóa mẫu cá nhân và đọc lại trạng thái.  
[`/face-enrollment`](app/face-enrollment.tsx) — delete_my_face_enrollment, biometric_private.enrollment_revisions  
[`removeEnrollment · src/phase4/FaceEnrollmentScreen.tsx:121`](src/phase4/FaceEnrollmentScreen.tsx#L121) · [`readEnrollmentStatus · src/phase4/enrollmentService.ts:19`](src/phase4/enrollmentService.ts#L19)

**54. Camera chấm công** · Hoàn thiện · M/E · Web, Android, iOS  
Xin quyền và chụp chuỗi ảnh, xử lý tệp tạm và gián đoạn.  
[`/attendance`](app/attendance.tsx) — biometric_private.face_enrollments, private.attendance_challenges, private.attendance_verification_results  
[`useAttendanceCapture · src/phase4/useAttendanceCapture.ts:47`](src/phase4/useAttendanceCapture.ts#L47) · [`CameraPreview · src/phase4/CameraPreview.tsx:19`](src/phase4/CameraPreview.tsx#L19) · [`CameraPreview · src/phase4/CameraPreview.web.tsx:8`](src/phase4/CameraPreview.web.tsx#L8) · [`createTemporaryCapture · src/phase4/faceCapture.ts:8`](src/phase4/faceCapture.ts#L8)

**55. Đối chiếu 1:1** · Hoàn thiện · M/E · Web, Android, iOS  
Đọc mẫu đúng người và đối chiếu trong quy trình xác minh. Không thấy tìm người 1:N.  
[`/attendance`](app/attendance.tsx) — biometric_private.face_enrollments, private.attendance_challenges, private.attendance_verification_results  
[`submitLiveness · src/phase4/enrollmentService.ts:185`](src/phase4/enrollmentService.ts#L185) · [`verify_liveness · ai-service/app/face_service.py:251`](ai-service/app/face_service.py#L251) · [`read_verification_template · supabase/migrations/202612060001_phase4_face_verification_template_read.sql:5`](supabase/migrations/202612060001_phase4_face_verification_template_read.sql#L5)

**56. Kiểm tra người thật** · Hoàn thiện · M/E · Web, Android, iOS  
Phát thử thách tư thế gắn ca và hành động, kiểm tra ảnh, thời hạn và phiên bản mẫu trong MVP.  
[`/attendance`](app/attendance.tsx) — biometric_private.attendance_mvp_begin, private.attendance_challenges  
[`issueLiveness · src/phase4/enrollmentService.ts:158`](src/phase4/enrollmentService.ts#L158) · [`complete_liveness · ai-service/app/enrollment.py:396`](ai-service/app/enrollment.py#L396) · [`verify_liveness · ai-service/app/face_service.py:251`](ai-service/app/face_service.py#L251)

**57. GPS** · Hoàn thiện · M/E · Web, Android, iOS  
Xin quyền vị trí tiền cảnh, lấy mẫu và kiểm tra độ mới, sai số, dấu hiệu giả lập, khoảng cách tới chi nhánh.  
[`/attendance`](app/attendance.tsx) — branches, biometric_private.attendance_mvp_finish  
[`acquireBestForegroundGps · src/phase4/location.ts:167`](src/phase4/location.ts#L167) · [`useAttendanceCapture · src/phase4/useAttendanceCapture.ts:47`](src/phase4/useAttendanceCapture.ts#L47) · [`attendance_mvp_finish · supabase/migrations/202612150001_phase4_optional_wifi_ip_attendance.sql:220`](supabase/migrations/202612150001_phase4_optional_wifi_ip_attendance.sql#L220) · [`attendance_mvp_finish · supabase/migrations/202612150002_phase4_practical_gps_policy.sql:220`](supabase/migrations/202612150002_phase4_practical_gps_policy.sql#L220)

**58. Đối chiếu IPv4 bổ sung** · Một phần · M/E · Không có UI riêng  
Có Edge kiểm tra trước và helper nhưng luồng MVP trả NOT_REQUIRED. Không thấy bắt buộc đối chiếu trên đường ghi hiện tại.  
Không có route riêng — attendance-verify, branches  
[`previewAttendanceEvidence · src/phase4/verificationService.ts:24`](src/phase4/verificationService.ts#L24) · [`verifyAttendanceGps · src/phase4/verificationService.ts:11`](src/phase4/verificationService.ts#L11) · [`submit_mvp_attendance · ai-service/app/enrollment.py:425`](ai-service/app/enrollment.py#L425)

### 11. Chấm công

**Nguồn chung** · work_schedules, attendance_sessions, private.attendance_requests, private.attendance_submit · SQL 08, 09, 12, 14, 15, 22, 24, 28, 29.

**59. Chọn ca** · Hoàn thiện · M/E · Web, Android, iOS  
Đọc lịch, phân công, phiên mở và ca từ liên kết, giải thích khi chưa đủ điều kiện.  
[`/attendance`](app/attendance.tsx) — work_schedules, attendance_sessions, private.attendance_requests, private.attendance_submit  
[`readCheckInScreen · src/phase4/checkInService.ts:31`](src/phase4/checkInService.ts#L31) · [`buildShiftChoices · src/phase4/checkIn.ts:54`](src/phase4/checkIn.ts#L54) · [`attendanceAvailability · src/phase4/checkIn.ts:112`](src/phase4/checkIn.ts#L112)

**60. Check-in** · Hoàn thiện · M/E · Web, Android, iOS  
UI kiểm tra từ 15 phút trước tới 60 phút sau giờ bắt đầu và trước khi hết ca. Máy chủ kiểm tra lại và tạo phiên.  
[`/attendance`](app/attendance.tsx) — work_schedules, attendance_sessions, private.attendance_requests, private.attendance_submit  
[`checkInWindow · src/phase4/checkIn.ts:91`](src/phase4/checkIn.ts#L91) · [`submitMvpAttendance · src/phase4/enrollmentService.ts:195`](src/phase4/enrollmentService.ts#L195) · [`submit_mvp_attendance · ai-service/app/enrollment.py:425`](ai-service/app/enrollment.py#L425) · [`attendance_submit · supabase/migrations/202612150001_phase4_optional_wifi_ip_attendance.sql:6`](supabase/migrations/202612150001_phase4_optional_wifi_ip_attendance.sql#L6) · [`attendance_submit · supabase/migrations/202612150002_phase4_practical_gps_policy.sql:6`](supabase/migrations/202612150002_phase4_practical_gps_policy.sql#L6)

**61. Check-out** · Hoàn thiện · M/E · Web, Android, iOS  
Kiểm tra phiên mở, giờ vào và hạn ra, xác minh và ghi thời điểm kết thúc, trả kết quả.  
[`/attendance`](app/attendance.tsx) — work_schedules, attendance_sessions, private.attendance_requests, private.attendance_submit  
[`attendanceAction · src/phase4/checkIn.ts:99`](src/phase4/checkIn.ts#L99) · [`useAttendanceCapture · src/phase4/useAttendanceCapture.ts:47`](src/phase4/useAttendanceCapture.ts#L47) · [`submitMvpAttendance · src/phase4/enrollmentService.ts:195`](src/phase4/enrollmentService.ts#L195) · [`attendance_submit · supabase/migrations/202612150001_phase4_optional_wifi_ip_attendance.sql:6`](supabase/migrations/202612150001_phase4_optional_wifi_ip_attendance.sql#L6) · [`attendance_submit · supabase/migrations/202612150002_phase4_practical_gps_policy.sql:6`](supabase/migrations/202612150002_phase4_practical_gps_policy.sql#L6)

**62. Quá hạn hoặc thiếu công** · Hoàn thiện · M/E · Web, Android, iOS  
Nhận diện thiếu vào, ra hay cả hai, phân biệt đơn chờ và công đã điều chỉnh, dẫn tới bổ sung.  
[`/dashboard`](app/dashboard.tsx) · [`/attendance`](app/attendance.tsx) — attendance_sessions, employee_requests, private.attendance_close_overdue_locked  
[`missedCheckout · src/phase4/checkout.ts:5`](src/phase4/checkout.ts#L5) · [`resolveDashboardAttendance · src/phase4/dashboardAttendance.ts:12`](src/phase4/dashboardAttendance.ts#L12) · [`readUnresolvedCheckouts · src/phase4/checkoutService.ts:35`](src/phase4/checkoutService.ts#L35)

**63. Chấm công mô phỏng** · Chỉ có UI · M/E · Web, Android, iOS  
Ca mẫu và trạng thái trong bộ nhớ. Có logic mô phỏng nhưng không xác minh hoặc ghi công thật.  
[`/attendance-demo`](app/attendance-demo.tsx) — Không ghi DB  
[`AttendanceDemoScreen · src/phase4/AttendanceDemoScreen.tsx:53`](src/phase4/AttendanceDemoScreen.tsx#L53) · [`advanceDemo · src/phase4/attendanceDemo.ts:13`](src/phase4/attendanceDemo.ts#L13) · [`recordDemo · src/phase4/attendanceDemo.ts:18`](src/phase4/attendanceDemo.ts#L18)

### 12. Lịch sử chấm công

**Nguồn chung** · attendance_sessions, work_schedules, employee_requests, attendance_corrections, attendance_session_read · SQL 05, 08, 09, 19, 23, 24.

**64. Tra cứu phiên** · Hoàn thiện · A/M/E · Web, Android, iOS  
Chọn tháng, lọc trạng thái và bộ phận, quản lý lọc thêm chi nhánh và người, xem tổng hợp.  
[`/attendance-history`](app/attendance-history.tsx) — attendance_sessions, work_schedules, employee_requests, attendance_corrections, attendance_session_read  
[`AttendanceHistoryScreen · src/phase4/AttendanceHistoryScreen.tsx:209`](src/phase4/AttendanceHistoryScreen.tsx#L209) · [`listAttendanceHistory · src/phase4/historyService.ts:23`](src/phase4/historyService.ts#L23) · [`filterAttendance · src/phase4/history.ts:71`](src/phase4/history.ts#L71) · [`summarizeAttendance · src/phase4/history.ts:78`](src/phase4/history.ts#L78)

**65. Đối chiếu công** · Hoàn thiện · A/M/E · Web, Android, iOS  
Ghép phiên với dòng công và phần bổ sung không có phiên, tra bản bị thu hồi, mở chi tiết.  
[`/attendance-history`](app/attendance-history.tsx) — attendance_sessions, work_schedules, employee_requests, attendance_corrections, attendance_session_read  
[`AttendanceHistoryScreen · src/phase4/AttendanceHistoryScreen.tsx:209`](src/phase4/AttendanceHistoryScreen.tsx#L209) · [`loadTimesheet · src/phase5/service.ts:231`](src/phase5/service.ts#L231) · [`listAttendanceCorrections · src/phase5/attendanceCorrections.ts:46`](src/phase5/attendanceCorrections.ts#L46)

### 13. Đơn từ ca

**Nguồn chung** · employee_requests, work_schedules, employee_shift_request_options, employee_shift_request_create, employee_request_decide · SQL 13, 15, 16, 18, 19, 26.

**66. Xin nghỉ ca** · Hoàn thiện · M/E · Web, Android, iOS  
Gửi LEAVE kèm lý do, sau duyệt ngăn chấm công ca nghỉ.  
[`/shift-details/[id]`](app/shift-details/%5Bid%5D.tsx) · [`/shift-request/[id]/[kind]`](app/shift-request/%5Bid%5D/%5Bkind%5D.tsx) — employee_requests, work_schedules, employee_shift_request_options, employee_shift_request_create, employee_request_decide  
[`canRequest · src/phase5/requestPolicy.ts:26`](src/phase5/requestPolicy.ts#L26) · [`submitRequest · src/phase5/service.ts:103`](src/phase5/service.ts#L103) · [`attendance_reject_approved_leave · supabase/migrations/202612070004_phase5_shift_workflow.sql:335`](supabase/migrations/202612070004_phase5_shift_workflow.sql#L335)

**67. Xin đi muộn** · Hoàn thiện · M/E · Web, Android, iOS  
Khai thời điểm vào dự kiến và kiểm tra cửa sổ LATE.  
[`/shift-details/[id]`](app/shift-details/%5Bid%5D.tsx) · [`/shift-request/[id]/[kind]`](app/shift-request/%5Bid%5D/%5Bkind%5D.tsx) — employee_requests, work_schedules, employee_shift_request_options, employee_shift_request_create, employee_request_decide  
[`validateRequestTimes · src/phase5/requestPolicy.ts:35`](src/phase5/requestPolicy.ts#L35) · [`submitRequest · src/phase5/service.ts:103`](src/phase5/service.ts#L103)

**68. Xin về sớm** · Hoàn thiện · M/E · Web, Android, iOS  
Khai giờ ra dự kiến và kiểm tra EARLY trước khi hết ca.  
[`/shift-details/[id]`](app/shift-details/%5Bid%5D.tsx) · [`/shift-request/[id]/[kind]`](app/shift-request/%5Bid%5D/%5Bkind%5D.tsx) — employee_requests, work_schedules, employee_shift_request_options, employee_shift_request_create, employee_request_decide  
[`validateRequestTimes · src/phase5/requestPolicy.ts:35`](src/phase5/requestPolicy.ts#L35) · [`submitRequest · src/phase5/service.ts:103`](src/phase5/service.ts#L103)

**69. Ra ngoài trong ca** · Hoàn thiện · M/E · Web, Android, iOS  
Gửi khoảng đi và về TEMPORARY_LEAVE, xử lý thời gian duyệt trong công.  
[`/shift-details/[id]`](app/shift-details/%5Bid%5D.tsx) · [`/shift-request/[id]/[kind]`](app/shift-request/%5Bid%5D/%5Bkind%5D.tsx) — employee_requests, work_schedules, employee_shift_request_options, employee_shift_request_create, employee_request_decide  
[`submitRequest · src/phase5/service.ts:103`](src/phase5/service.ts#L103) · [`periodCreditMinutes · src/phase5/timesheet.ts:38`](src/phase5/timesheet.ts#L38)

**70. Đổi ca** · Hoàn thiện · M/E · Web, Android, iOS  
Chọn ca đối tác hợp lệ EXCHANGE, kiểm tra cùng bộ phận, chờ đồng thuận rồi duyệt.  
[`/shift-details/[id]`](app/shift-details/%5Bid%5D.tsx) · [`/shift-request/[id]/[kind]`](app/shift-request/%5Bid%5D/%5Bkind%5D.tsx) — employee_requests, work_schedules, employee_shift_request_options, employee_shift_request_create, employee_request_decide  
[`shiftRequestOptions · src/phase5/service.ts:118`](src/phase5/service.ts#L118) · [`submitRequest · src/phase5/service.ts:103`](src/phase5/service.ts#L103) · [`validate_shift_pair · supabase/migrations/202612100001_same_department_shift_requests.sql:41`](supabase/migrations/202612100001_same_department_shift_requests.sql#L41)

**71. Nhờ làm thay** · Hoàn thiện · M/E · Web, Android, iOS  
Chọn người đủ điều kiện REPLACEMENT, lấy đồng thuận và gửi quản lý.  
[`/shift-details/[id]`](app/shift-details/%5Bid%5D.tsx) · [`/shift-request/[id]/[kind]`](app/shift-request/%5Bid%5D/%5Bkind%5D.tsx) — employee_requests, work_schedules, employee_shift_request_options, employee_shift_request_create, employee_request_decide  
[`shiftRequestOptions · src/phase5/service.ts:118`](src/phase5/service.ts#L118) · [`submitRequest · src/phase5/service.ts:103`](src/phase5/service.ts#L103) · [`shift_pair_error · supabase/migrations/202612100001_same_department_shift_requests.sql:4`](supabase/migrations/202612100001_same_department_shift_requests.sql#L4)

**72. Xoay ca cùng ngày** · Hoàn thiện · M/E · Web, Android, iOS  
Chọn mẫu thay thế RESCHEDULE và đề xuất thay đổi sau duyệt.  
[`/shift-details/[id]`](app/shift-details/%5Bid%5D.tsx) · [`/shift-request/[id]/[kind]`](app/shift-request/%5Bid%5D/%5Bkind%5D.tsx) — employee_requests, work_schedules, employee_shift_request_options, employee_shift_request_create, employee_request_decide  
[`ShiftRequestScreen · src/phase5/ShiftRequestScreen.tsx:214`](src/phase5/ShiftRequestScreen.tsx#L214) · [`shiftRequestOptions · src/phase5/service.ts:118`](src/phase5/service.ts#L118) · [`submitRequest · src/phase5/service.ts:103`](src/phase5/service.ts#L103)

**73. Ảnh minh chứng** · Hoàn thiện · M/E · Web, Android, iOS  
Chuẩn bị, tải ảnh cho loại đơn hỗ trợ và xem theo quyền.  
[`/shift-request/[id]/[kind]`](app/shift-request/%5Bid%5D/%5Bkind%5D.tsx) · [`/supplemental-attendance`](app/supplemental-attendance.tsx) — storage.objects, request_attachment_upload, request_attachment_read  
[`prepareRequestImage · src/phase5/requestAttachments.ts:14`](src/phase5/requestAttachments.ts#L14) · [`uploadRequestImage · src/phase5/requestAttachments.ts:30`](src/phase5/requestAttachments.ts#L30) · [`readRequestImage · src/phase5/requestAttachments.ts:42`](src/phase5/requestAttachments.ts#L42)

**74. Phép năm theo quỹ ngày** · Chưa triển khai · — · Không có UI riêng  
Không thấy sổ phép, tích lũy, số dư hoặc phép nhiều ngày độc lập với ca.  
Không có route riêng — Không tìm thấy đối tượng riêng  
[`requestLabels · src/phase5/requestPolicy.ts:4`](src/phase5/requestPolicy.ts#L4)

### 14. Trung tâm yêu cầu

**Nguồn chung** · employee_requests, employee_request_read, employee_request_respond, employee_request_decide · SQL 13, 15, 16, 19, 20, 26.

**75. Đơn cá nhân** · Hoàn thiện · M/E · Web, Android, iOS  
Theo dõi đơn mình gửi hoặc là đối tác, kết quả và nội dung quyết định.  
[`/requests`](app/requests.tsx) · [`/request-details/[id]`](app/request-details/%5Bid%5D.tsx) — employee_requests, employee_request_read, employee_request_respond, employee_request_decide  
[`Requests · src/phase5/BusinessScreen.tsx:50`](src/phase5/BusinessScreen.tsx#L50) · [`listRequests · src/phase5/service.ts:32`](src/phase5/service.ts#L32) · [`RequestDetailContent · src/phase5/RequestDetailContent.tsx:37`](src/phase5/RequestDetailContent.tsx#L37)

**76. Hàng đợi duyệt** · Hoàn thiện · A/M · Web, Android, iOS  
Tách đơn theo phạm vi, đếm đơn chờ và xét trạng thái đồng thuận.  
[`/requests`](app/requests.tsx) · [`/request-details/[id]`](app/request-details/%5Bid%5D.tsx) — employee_requests, employee_request_read, employee_request_respond, employee_request_decide  
[`Requests · src/phase5/BusinessScreen.tsx:50`](src/phase5/BusinessScreen.tsx#L50) · [`listRequests · src/phase5/service.ts:32`](src/phase5/service.ts#L32) · [`RequestSummary · src/phase5/RequestDashboard.tsx:27`](src/phase5/RequestDashboard.tsx#L27)

**77. Tìm và mở đơn** · Hoàn thiện · A/M/E · Web, Android, iOS  
Tra tên hoặc mã, lọc ngày, loại, trạng thái và chi nhánh, mở hộp thoại hoặc trang chi tiết.  
[`/requests`](app/requests.tsx) · [`/request-details/[id]`](app/request-details/%5Bid%5D.tsx) — employee_requests, employee_request_read, employee_request_respond, employee_request_decide  
[`RequestTable · src/phase5/RequestDashboard.tsx:99`](src/phase5/RequestDashboard.tsx#L99) · [`RequestDialog · src/phase5/RequestDashboard.tsx:148`](src/phase5/RequestDashboard.tsx#L148) · [`RequestDetailContent · src/phase5/RequestDetailContent.tsx:37`](src/phase5/RequestDetailContent.tsx#L37)

**78. Phản hồi đồng nghiệp** · Hoàn thiện · M/E · Web, Android, iOS  
Đồng ý hoặc từ chối khi là đối tác, tách biệt với quyết định quản lý.  
[`/requests`](app/requests.tsx) · [`/request-details/[id]`](app/request-details/%5Bid%5D.tsx) — employee_requests, employee_request_read, employee_request_respond, employee_request_decide  
[`respondToRequest · src/phase5/service.ts:113`](src/phase5/service.ts#L113) · [`Requests · src/phase5/BusinessScreen.tsx:50`](src/phase5/BusinessScreen.tsx#L50)

**79. Duyệt hoặc từ chối đơn thường** · Hoàn thiện · A/M · Web, Android, iOS  
Không tự xử lý hoặc duyệt với tư cách đối tác. Kiểm tra lịch trước khi áp dụng.  
[`/requests`](app/requests.tsx) · [`/request-details/[id]`](app/request-details/%5Bid%5D.tsx) — employee_requests, employee_request_read, employee_request_respond, employee_request_decide  
[`decideRequest · src/phase5/service.ts:192`](src/phase5/service.ts#L192) · [`employee_request_decide · supabase/migrations/202612090002_supplemental_schedule_resolution.sql:141`](supabase/migrations/202612090002_supplemental_schedule_resolution.sql#L141) · [`employee_request_decide · supabase/migrations/202612100001_same_department_shift_requests.sql:241`](supabase/migrations/202612100001_same_department_shift_requests.sql#L241)

**80. Xét bổ sung của Employee** · Hoàn thiện · A/M · Web, Android, iOS  
Xem chứng cứ, chọn ca khi có nhiều ứng viên và quyết định kèm ghi chú.  
[`/requests`](app/requests.tsx) · [`/request-details/[id]`](app/request-details/%5Bid%5D.tsx) — employee_requests, employee_request_read, employee_request_respond, employee_request_decide  
[`decideRequest · src/phase5/service.ts:192`](src/phase5/service.ts#L192) · [`supplemental_schedule_candidates · supabase/migrations/202612090002_supplemental_schedule_resolution.sql:44`](supabase/migrations/202612090002_supplemental_schedule_resolution.sql#L44)

**81. Xét bổ sung của Manager** · Hoàn thiện · A · Web, Android, iOS  
Kiểm tra riêng vai trò người gửi đối với đơn có supplemental_type.  
[`/requests`](app/requests.tsx) · [`/request-details/[id]`](app/request-details/%5Bid%5D.tsx) — employee_requests, employee_request_read, employee_request_respond, employee_request_decide  
[`decideRequest · src/phase5/service.ts:192`](src/phase5/service.ts#L192) · [`employee_request_decide · supabase/migrations/202612090002_supplemental_schedule_resolution.sql:141`](supabase/migrations/202612090002_supplemental_schedule_resolution.sql#L141) · [`employee_request_decide · supabase/migrations/202612100001_same_department_shift_requests.sql:241`](supabase/migrations/202612100001_same_department_shift_requests.sql#L241)

### 15. Bổ sung công

**Nguồn chung** · employee_requests, attendance_sessions, work_schedules, employee_supplemental_request_create, employee_supplemental_checkout_options · SQL 19, 20, 23, 24.

**82. Bổ sung giờ vào** · Hoàn thiện · M/E · Web, Android, iOS  
Khai mốc thiếu MISSING_IN, đối chiếu với giờ ra.  
[`/supplemental-attendance`](app/supplemental-attendance.tsx) — employee_requests, attendance_sessions, work_schedules, employee_supplemental_request_create, employee_supplemental_checkout_options  
[`SupplementalAttendanceScreen · src/phase5/SupplementalAttendanceScreen.tsx:166`](src/phase5/SupplementalAttendanceScreen.tsx#L166) · [`submitSupplementalRequest · src/phase5/service.ts:83`](src/phase5/service.ts#L83)

**83. Bổ sung giờ ra** · Hoàn thiện · M/E · Web, Android, iOS  
Khai MISSING_OUT, chọn ca hoặc mở từ nhắc quá hạn.  
[`/supplemental-attendance`](app/supplemental-attendance.tsx) — employee_requests, attendance_sessions, work_schedules, employee_supplemental_request_create, employee_supplemental_checkout_options  
[`supplementalCheckoutOptions · src/phase5/service.ts:95`](src/phase5/service.ts#L95) · [`submitSupplementalRequest · src/phase5/service.ts:83`](src/phase5/service.ts#L83)

**84. Bổ sung hai mốc** · Hoàn thiện · M/E · Web, Android, iOS  
Khai khoảng chưa ghi nhận MISSING_BOTH.  
[`/supplemental-attendance`](app/supplemental-attendance.tsx) — employee_requests, attendance_sessions, work_schedules, employee_supplemental_request_create, employee_supplemental_checkout_options  
[`PeriodField · src/phase5/SupplementalAttendanceScreen.tsx:24`](src/phase5/SupplementalAttendanceScreen.tsx#L24) · [`submitSupplementalRequest · src/phase5/service.ts:83`](src/phase5/service.ts#L83)

**85. Xin điều chỉnh giờ** · Hoàn thiện · M/E · Web, Android, iOS  
Gửi CORRECTION với giờ đề xuất, lý do và minh chứng khi có.  
[`/supplemental-attendance`](app/supplemental-attendance.tsx) — employee_requests, attendance_sessions, work_schedules, employee_supplemental_request_create, employee_supplemental_checkout_options  
[`submitSupplementalRequest · src/phase5/service.ts:83`](src/phase5/service.ts#L83) · [`SupplementalAttendanceScreen · src/phase5/SupplementalAttendanceScreen.tsx:166`](src/phase5/SupplementalAttendanceScreen.tsx#L166)

**86. Bổ sung giờ làm thêm** · Hoàn thiện · M/E · Web, Android, iOS  
Gửi OVERTIME, kiểm tra chồng lấn và cộng giờ được duyệt.  
[`/supplemental-attendance`](app/supplemental-attendance.tsx) — employee_requests, attendance_sessions, work_schedules, employee_supplemental_request_create, employee_supplemental_checkout_options  
[`submitSupplementalRequest · src/phase5/service.ts:83`](src/phase5/service.ts#L83) · [`buildTimesheet · src/phase5/timesheet.ts:43`](src/phase5/timesheet.ts#L43)

**87. Ca ngoài lịch** · Hoàn thiện · M/E · Web, Android, iOS  
Chọn ngày, chi nhánh và thời gian UNASSIGNED, đọc ca bổ sung sau duyệt.  
[`/supplemental-attendance`](app/supplemental-attendance.tsx) — employee_requests, attendance_sessions, work_schedules, employee_supplemental_request_create, employee_supplemental_checkout_options  
[`supplementalBranches · src/phase5/service.ts:75`](src/phase5/service.ts#L75) · [`submitSupplementalRequest · src/phase5/service.ts:83`](src/phase5/service.ts#L83) · [`readSupplementalShift · src/phase5/service.ts:217`](src/phase5/service.ts#L217)

**88. Đăng ký tăng ca trước khi làm** · Chưa triển khai · — · Không có UI riêng  
Không thấy quy trình riêng duyệt kế hoạch rồi đối chiếu giờ thực tế. OVERTIME là bổ sung công.  
Không có route riêng — Không tìm thấy đối tượng riêng  
[`supplementalTypes · src/phase5/supplementalAttendance.ts:11`](src/phase5/supplementalAttendance.ts#L11) · [`requestKinds · src/phase5/requestPolicy.ts:16`](src/phase5/requestPolicy.ts#L16)

### 16. Điều chỉnh công trực tiếp

**Nguồn chung** · attendance_corrections, attendance_correction_branch_assignments, attendance_correction_apply, attendance_correction_revoke · SQL 23, 24.

**89. Ghi công thay nhân viên** · Hoàn thiện · A/M · Web, Android, iOS  
Chọn người, ngày, ca hoặc ca ngoài lịch, nhập giờ và lý do, kiểm tra phiên bản. Manager chỉ sửa cho Employee, không tự sửa.  
[`/attendance-overview`](app/attendance-overview.tsx) — attendance_corrections, attendance_correction_branch_assignments, attendance_correction_apply, attendance_correction_revoke  
[`AttendanceCorrectionForm · src/phase5/AttendanceCorrectionPanel.tsx:38`](src/phase5/AttendanceCorrectionPanel.tsx#L38) · [`correctionRevision · src/phase5/attendanceCorrections.ts:88`](src/phase5/attendanceCorrections.ts#L88) · [`applyAttendanceCorrection · src/phase5/attendanceCorrections.ts:97`](src/phase5/attendanceCorrections.ts#L97)

**90. Lịch sử điều chỉnh** · Hoàn thiện · A/M/E · Web, Android, iOS  
Đối chiếu trước sau, người thực hiện, lý do, bản thay thế hoặc thu hồi.  
[`/shift-details/[id]`](app/shift-details/%5Bid%5D.tsx) · [`/attendance-history`](app/attendance-history.tsx) — attendance_corrections, attendance_correction_branch_assignments, attendance_correction_apply, attendance_correction_revoke  
[`AttendanceCorrectionHistory · src/phase5/AttendanceCorrectionPanel.tsx:185`](src/phase5/AttendanceCorrectionPanel.tsx#L185) · [`listAttendanceCorrections · src/phase5/attendanceCorrections.ts:46`](src/phase5/attendanceCorrections.ts#L46)

**91. Thu hồi** · Hoàn thiện · A · Web, Android, iOS  
Nhập lý do và kiểm tra kỳ công, hiệu lực trước khi thu hồi.  
[`/attendance-overview`](app/attendance-overview.tsx) · [`/shift-details/[id]`](app/shift-details/%5Bid%5D.tsx) — attendance_corrections, attendance_correction_branch_assignments, attendance_correction_apply, attendance_correction_revoke  
[`revokeAttendanceCorrection · src/phase5/attendanceCorrections.ts:109`](src/phase5/attendanceCorrections.ts#L109) · [`AttendanceCorrectionHistory · src/phase5/AttendanceCorrectionPanel.tsx:185`](src/phase5/AttendanceCorrectionPanel.tsx#L185)

### 17. Bảng tuần

**Nguồn chung** · work_schedules, attendance_sessions, employee_requests, attendance_corrections, timesheet_snapshot_rows · SQL 08, 09, 17, 18, 19, 23, 24.

**92. Lưới công theo người và ngày** · Hoàn thiện · A/M · Web, Android, iOS  
Chuyển tuần, tìm tên hoặc mã, lọc chi nhánh và bộ phận, xem trạng thái và ca đêm.  
[`/attendance-overview`](app/attendance-overview.tsx) — work_schedules, attendance_sessions, employee_requests, attendance_corrections, timesheet_snapshot_rows  
[`AttendanceOverview · src/hrm/AttendanceOverview.tsx:477`](src/hrm/AttendanceOverview.tsx#L477) · [`attendanceDays · src/hrm/attendanceWeek.ts:26`](src/hrm/attendanceWeek.ts#L26) · [`attendanceEmployees · src/hrm/attendanceWeek.ts:62`](src/hrm/attendanceWeek.ts#L62) · [`attendanceBlock · src/hrm/attendanceWeek.ts:37`](src/hrm/attendanceWeek.ts#L37) · [`loadTimesheetRange · src/phase5/service.ts:236`](src/phase5/service.ts#L236)

**93. Xem liên chi nhánh** · Hoàn thiện · A · Web, Android, iOS  
Chọn tất cả chi nhánh đồng thời trong bảng tuần.  
[`/attendance-overview`](app/attendance-overview.tsx) — work_schedules, attendance_sessions, employee_requests, attendance_corrections, timesheet_snapshot_rows  
[`AttendanceOverview · src/hrm/AttendanceOverview.tsx:477`](src/hrm/AttendanceOverview.tsx#L477) · [`managementBranches · src/phase3/service.ts:63`](src/phase3/service.ts#L63)

**94. Thao tác từ ô** · Hoàn thiện · A/M · Web, Android, iOS  
Mở thông tin lịch và công, thêm lịch ở ô hợp lệ, hủy lịch có kiểm tra điều kiện.  
[`/attendance-overview`](app/attendance-overview.tsx) — work_schedules, attendance_sessions, employee_requests, attendance_corrections, timesheet_snapshot_rows  
[`attendanceActions · src/hrm/attendanceWeek.ts:83`](src/hrm/attendanceWeek.ts#L83) · [`AssignmentPanel · src/hrm/AssignmentScreen.tsx:387`](src/hrm/AssignmentScreen.tsx#L387) · [`cancelSchedule · src/phase3/service.ts:207`](src/phase3/service.ts#L207)

**95. Gửi đơn cá nhân từ bảng tuần** · Hoàn thiện · M · Web, Android, iOS  
Manager có cả bảng quản trị và ca cá nhân, mở đơn của mình thay vì tự ghi điều chỉnh.  
[`/attendance-overview`](app/attendance-overview.tsx) · [`/supplemental-attendance`](app/supplemental-attendance.tsx) — employee_supplemental_request_create  
[`attendanceActions · src/hrm/attendanceWeek.ts:83`](src/hrm/attendanceWeek.ts#L83) · [`AttendanceDetails · src/hrm/AttendanceOverview.tsx:145`](src/hrm/AttendanceOverview.tsx#L145)

### 18. Tổng hợp tháng và hiệu quả

**Nguồn chung** · work_schedules, attendance_sessions, employee_requests, attendance_corrections, timesheet_finalized_rows · SQL 09, 15, 18, 19, 23, 24.

**96. Giờ công cá nhân** · Hoàn thiện · M/E · Web, Android, iOS  
Chọn tháng và lọc bộ phận theo lịch, xem tổng và dòng công của mình.  
[`/timesheet`](app/timesheet.tsx) — work_schedules, attendance_sessions, employee_requests, attendance_corrections, timesheet_finalized_rows  
[`Timesheet · src/phase5/BusinessScreen.tsx:474`](src/phase5/BusinessScreen.tsx#L474) · [`MonthPicker · src/phase5/TimesheetDashboard.tsx:55`](src/phase5/TimesheetDashboard.tsx#L55) · [`loadTimesheet · src/phase5/service.ts:231`](src/phase5/service.ts#L231)

**97. Báo cáo chi nhánh** · Hoàn thiện · A/M · Web, Android, iOS  
Chọn chi nhánh, tháng và bộ phận lúc phân lịch, xem theo người.  
[`/timesheet`](app/timesheet.tsx) — work_schedules, attendance_sessions, employee_requests, attendance_corrections, timesheet_finalized_rows  
[`Timesheet · src/phase5/BusinessScreen.tsx:474`](src/phase5/BusinessScreen.tsx#L474) · [`managementBranches · src/phase3/service.ts:63`](src/phase3/service.ts#L63) · [`loadTimesheetRange · src/phase5/service.ts:236`](src/phase5/service.ts#L236)

**98. Đổi phạm vi báo cáo** · Hoàn thiện · M · Web, Android, iOS  
Chuyển Cá nhân và Chi nhánh trong cùng màn hình.  
[`/timesheet`](app/timesheet.tsx) — work_schedules, attendance_sessions, employee_requests, attendance_corrections, timesheet_finalized_rows  
[`Timesheet · src/phase5/BusinessScreen.tsx:474`](src/phase5/BusinessScreen.tsx#L474)

**99. Tính giờ** · Hoàn thiện · A/M/E · Web, Android, iOS  
Xử lý công gốc, nghỉ giữa ca, ra ngoài, bổ sung, điều chỉnh và làm thêm. Dùng dữ liệu chốt khi có.  
[`/timesheet`](app/timesheet.tsx) — work_schedules, attendance_sessions, employee_requests, attendance_corrections, timesheet_finalized_rows  
[`buildTimesheet · src/phase5/timesheet.ts:43`](src/phase5/timesheet.ts#L43) · [`periodCreditMinutes · src/phase5/timesheet.ts:38`](src/phase5/timesheet.ts#L38) · [`readFinalizedRows · src/phase5/timesheetClosing.ts:30`](src/phase5/timesheetClosing.ts#L30)

**100. Hiệu quả theo chuyên cần** · Hoàn thiện · A/M/E · Web, Android, iOS  
Giờ, ca, phút muộn hoặc sớm, nghỉ đã duyệt và thiếu giờ ra. Không thấy điểm năng suất độc lập.  
[`/timesheet`](app/timesheet.tsx) — work_schedules, attendance_sessions, employee_requests, attendance_corrections, timesheet_finalized_rows  
[`TimesheetSummary · src/phase5/TimesheetDashboard.tsx:91`](src/phase5/TimesheetDashboard.tsx#L91) · [`effectiveAttendanceTiming · src/phase5/timesheet.ts:165`](src/phase5/timesheet.ts#L165) · [`TimesheetEntry · src/phase5/TimesheetDashboard.tsx:147`](src/phase5/TimesheetDashboard.tsx#L147)

### 19. Chốt bảng công

**Nguồn chung** · timesheet_periods, timesheet_closing_history, timesheet_snapshot_rows, private.timesheet_zero_credit · SQL 24.

**101. Rà soát kỳ** · Hoàn thiện · A/M · Web, Android, iOS  
Phát hiện phiên mở, ca chưa xong, thiếu mốc, đơn chờ, giờ trùng. Mở bản ghi liên quan.  
[`/timesheet`](app/timesheet.tsx) — timesheet_review, private.timesheet_issues  
[`TimesheetClosingToolbar · src/phase5/TimesheetClosingToolbar.tsx:30`](src/phase5/TimesheetClosingToolbar.tsx#L30) · [`readClosingReview · src/phase5/timesheetClosing.ts:63`](src/phase5/timesheetClosing.ts#L63) · [`openIssue · src/phase5/TimesheetClosingToolbar.tsx:22`](src/phase5/TimesheetClosingToolbar.tsx#L22)

**102. Xác nhận không tính công** · Hoàn thiện · A · Web, Android, iOS  
Chọn ca thiếu và ghi lý do tính 0.  
[`/timesheet`](app/timesheet.tsx) — timesheet_confirm_zero  
[`confirmZeroCredit · src/phase5/timesheetClosing.ts:91`](src/phase5/timesheetClosing.ts#L91)

**103. Chốt tháng** · Hoàn thiện · A · Web, Android, iOS  
Kiểm tra vướng mắc và phiên bản, lưu ảnh chụp dòng công, khóa sửa.  
[`/timesheet`](app/timesheet.tsx) — timesheet_set_closed, timesheet_snapshot_rows  
[`setTimesheetClosed · src/phase5/timesheetClosing.ts:84`](src/phase5/timesheetClosing.ts#L84) · [`timesheet_guard_write · supabase/migrations/202612090006_monthly_timesheet_closing.sql:102`](supabase/migrations/202612090006_monthly_timesheet_closing.sql#L102)

**104. Mở khóa** · Hoàn thiện · A · Web, Android, iOS  
Xác nhận mở lại theo chi nhánh và tháng, ghi dấu vết.  
[`/timesheet`](app/timesheet.tsx) — timesheet_set_closed  
[`setTimesheetClosed · src/phase5/timesheetClosing.ts:84`](src/phase5/timesheetClosing.ts#L84) · [`TimesheetClosingToolbar · src/phase5/TimesheetClosingToolbar.tsx:30`](src/phase5/TimesheetClosingToolbar.tsx#L30)

**105. Lịch sử kỳ** · Hoàn thiện · A/M · Web, Android, iOS  
Đọc hành động chốt và mở lại theo phạm vi.  
[`/timesheet`](app/timesheet.tsx) — timesheet_closing_history  
[`readClosingEvents · src/phase5/timesheetClosing.ts:47`](src/phase5/timesheetClosing.ts#L47) · [`TimesheetClosingToolbar · src/phase5/TimesheetClosingToolbar.tsx:30`](src/phase5/TimesheetClosingToolbar.tsx#L30)

### 20. Excel

**Nguồn chung** · Dữ liệu công đã lọc, attendance_corrections, timesheet_closing_history. Tạo tệp tại client · SQL 09, 19, 23, 24.

**106. Xuất tuần** · Hoàn thiện · A/M · Web, Android, iOS  
Tập hợp tuần đang xem và lịch sử liên quan, xuất theo bộ lọc.  
[`/attendance-overview`](app/attendance-overview.tsx) — Dữ liệu công đã lọc, attendance_corrections, timesheet_closing_history. Tạo tệp tại client  
[`exportWeek · src/hrm/AttendanceOverview.tsx:320`](src/hrm/AttendanceOverview.tsx#L320) · [`buildAttendanceWorkbook · src/phase5/attendanceWorkbook.ts:136`](src/phase5/attendanceWorkbook.ts#L136) · [`exportWorkbook · src/phase5/export.native.ts:5`](src/phase5/export.native.ts#L5) · [`exportWorkbook · src/phase5/export.ts:3`](src/phase5/export.ts#L3)

**107. Xuất tháng** · Hoàn thiện · A/M · Web, Android, iOS  
Xuất tháng theo phạm vi, có xử lý kỳ chốt trống. Web tải tệp, thiết bị dùng chia sẻ.  
[`/timesheet`](app/timesheet.tsx) — Dữ liệu công đã lọc, attendance_corrections, timesheet_closing_history. Tạo tệp tại client  
[`Timesheet · src/phase5/BusinessScreen.tsx:474`](src/phase5/BusinessScreen.tsx#L474) · [`buildAttendanceWorkbook · src/phase5/attendanceWorkbook.ts:136`](src/phase5/attendanceWorkbook.ts#L136) · [`exportWorkbook · src/phase5/export.native.ts:5`](src/phase5/export.native.ts#L5) · [`exportWorkbook · src/phase5/export.ts:3`](src/phase5/export.ts#L3)

**108. Nội dung tệp** · Hoàn thiện · A/M · Web, Android, iOS  
Tạo ba sheet Tổng hợp công, Chi tiết chấm công, Lịch sử điều chỉnh, định dạng giá trị văn bản.  
[`/attendance-overview`](app/attendance-overview.tsx) · [`/timesheet`](app/timesheet.tsx) — Dữ liệu công đã lọc, attendance_corrections, timesheet_closing_history. Tạo tệp tại client  
[`buildAttendanceWorkbook · src/phase5/attendanceWorkbook.ts:136`](src/phase5/attendanceWorkbook.ts#L136) · [`literal · src/phase5/attendanceWorkbook.ts:25`](src/phase5/attendanceWorkbook.ts#L25)

### 21. Thông báo

**Nguồn chung** · employee_requests, shift_notification_events, announcement_notifications, AsyncStorage · SQL 15, 21, 22, 23, 25.

**109. Hộp thư** · Hoàn thiện · A/M/E · Web, Android, iOS  
Gộp đơn và sự kiện theo quyền, xếp mới nhất, nhóm ngày, lọc loại hoặc chưa đọc.  
[`/notifications`](app/notifications.tsx) — employee_requests, shift_notification_events, announcement_notifications, AsyncStorage  
[`NotificationCenter · src/notifications/NotificationCenter.tsx:19`](src/notifications/NotificationCenter.tsx#L19) · [`useInbox · src/notifications/inbox.ts:76`](src/notifications/inbox.ts#L76) · [`notificationRows · src/hrm/notificationRules.ts:3`](src/hrm/notificationRules.ts#L3) · [`listShiftNotifications · src/notifications/service.ts:203`](src/notifications/service.ts#L203)

**110. Đọc và điều hướng** · Hoàn thiện · A/M/E · Web, Android, iOS  
Mở đơn, ca, bổ sung, điều chỉnh hoặc bài viết, đánh dấu một hoặc tất cả, đồng bộ huy hiệu trong ứng dụng.  
[`/notifications`](app/notifications.tsx) — employee_requests, shift_notification_events, announcement_notifications, AsyncStorage  
[`markRead · src/notifications/inbox.ts:118`](src/notifications/inbox.ts#L118) · [`notificationVersion · src/hrm/notificationRules.ts:16`](src/hrm/notificationRules.ts#L16) · [`markShiftNotificationsRead · src/notifications/service.ts:222`](src/notifications/service.ts#L222) · [`AppShell · src/hrm/AppShell.tsx:36`](src/hrm/AppShell.tsx#L36)

**111. Đồng bộ đọc liên thiết bị** · Một phần · A/M/E · Web, Android, iOS  
Có lưu cục bộ theo tài khoản, chưa thấy API đồng bộ toàn hộp thư. Lượt đọc bài là dữ liệu khác.  
[`/notifications`](app/notifications.tsx) — employee_requests, shift_notification_events, announcement_notifications, AsyncStorage  
[`markRead · src/notifications/inbox.ts:118`](src/notifications/inbox.ts#L118) · [`markShiftNotificationsRead · src/notifications/service.ts:222`](src/notifications/service.ts#L222) · [`markNewsRead · src/newsfeed/service.ts:70`](src/newsfeed/service.ts#L70)

### 22. Nhắc ca và push

**Nguồn chung** · shift_notification_preferences, shift_notification_events, private.shift_push_devices, private.shift_push_deliveries · SQL 21, 22, 23.

**112. Tùy chọn** · Hoàn thiện · M/E · Web, Android, iOS  
Xin quyền, chọn trước 15, 30, 60 hoặc 120 phút, nhắc lại trước 5 phút, nhận thay đổi.  
[`/notification-settings`](app/notification-settings.tsx) · [`/notifications`](app/notifications.tsx) — shift_notification_preferences, shift_notification_events, private.shift_push_devices, private.shift_push_deliveries  
[`NotificationSettingsScreen · src/notifications/NotificationSettingsScreen.tsx:72`](src/notifications/NotificationSettingsScreen.tsx#L72) · [`loadPreferences · src/notifications/service.ts:35`](src/notifications/service.ts#L35) · [`savePreferences · src/notifications/service.ts:42`](src/notifications/service.ts#L42)

**113. Nhắc lịch** · Hoàn thiện · M/E · Web, Android, iOS  
Lập lịch và đồng bộ khi thay đổi ca, phiên hay tài khoản, bỏ ca không phù hợp.  
[`/notification-settings`](app/notification-settings.tsx) · [`/notifications`](app/notifications.tsx) — shift_notification_preferences, shift_notification_events, private.shift_push_devices, private.shift_push_deliveries  
[`buildReminders · src/notifications/reminders.ts:64`](src/notifications/reminders.ts#L64) · [`syncReminders · src/notifications/service.ts:144`](src/notifications/service.ts#L144) · [`ReminderRuntime · src/notifications/ReminderRuntime.tsx:10`](src/notifications/ReminderRuntime.tsx#L10)

**114. Nhắc ra ca** · Hoàn thiện · M/E · Web, Android, iOS  
Lúc hết ca, trước hạn 15 phút và khi thiếu giờ ra, mở yêu cầu bổ sung.  
[`/notification-settings`](app/notification-settings.tsx) · [`/notifications`](app/notifications.tsx) — shift_notification_preferences, shift_notification_events, private.shift_push_devices, private.shift_push_deliveries  
[`buildCheckoutReminders · src/notifications/reminders.ts:34`](src/notifications/reminders.ts#L34) · [`readUnresolvedCheckouts · src/phase4/checkoutService.ts:35`](src/phase4/checkoutService.ts#L35) · [`reminderTarget · src/notifications/reminders.ts:93`](src/notifications/reminders.ts#L93)

**115. Thông báo trình duyệt** · Hoàn thiện · M/E · Web  
Hiện Notification khi tab hoạt động và có quyền. Không thấy push khi đóng tab.  
[`/notification-settings`](app/notification-settings.tsx) · [`/notifications`](app/notifications.tsx) — shift_notification_preferences, shift_notification_events, private.shift_push_devices, private.shift_push_deliveries  
[`present · src/notifications/platform.native.ts:122`](src/notifications/platform.native.ts#L122) · [`present · src/notifications/platform.ts:30`](src/notifications/platform.ts#L30) · [`pushEnvironmentStatus · src/notifications/platform.native.ts:67`](src/notifications/platform.native.ts#L67) · [`pushEnvironmentStatus · src/notifications/platform.ts:10`](src/notifications/platform.ts#L10)

**116. Lịch nhắc thiết bị** · Hoàn thiện · M/E · Android, iOS  
Lập lịch, hủy và nhận chạm thông báo, xử lý kênh Android và quyền iOS.  
[`/notification-settings`](app/notification-settings.tsx) · [`/notifications`](app/notifications.tsx) — shift_notification_preferences, shift_notification_events, private.shift_push_devices, private.shift_push_deliveries  
[`schedule · src/notifications/platform.native.ts:42`](src/notifications/platform.native.ts#L42) · [`listen · src/notifications/platform.native.ts:106`](src/notifications/platform.native.ts#L106) · [`permission · src/notifications/platform.native.ts:11`](src/notifications/platform.native.ts#L11) · [`localPlan · src/notifications/reminders.ts:21`](src/notifications/reminders.ts#L21)

**117. Điều phối push** · Hoàn thiện · M/E · Android, iOS  
Đăng ký và thu hồi token, nhận lô, gửi Expo và theo dõi biên nhận. Cần cấu hình máy chủ.  
[`/notification-settings`](app/notification-settings.tsx) · [`/notifications`](app/notifications.tsx) — shift_push_register, shift_push_revoke, shift_push_claim, shift_push_result, shift_push_receipts  
[`remoteToken · src/notifications/platform.native.ts:93`](src/notifications/platform.native.ts#L93) · [`syncReminders · src/notifications/service.ts:144`](src/notifications/service.ts#L144) · [`send · supabase/functions/shift-reminder-dispatch/index.ts:41`](supabase/functions/shift-reminder-dispatch/index.ts#L41) · [`receipts · supabase/functions/shift-reminder-dispatch/index.ts:62`](supabase/functions/shift-reminder-dispatch/index.ts#L62)

**118. Giao push khi đóng app** · Chưa xác minh · M/E · Android, iOS chưa xác minh  
Chưa có bằng chứng vận hành Cron, FCM hoặc APNs và nhận trên thiết bị thật.  
[`/notification-settings`](app/notification-settings.tsx) · [`/notifications`](app/notifications.tsx) — shift-reminder-dispatch, shift_push_deliveries  
[`pushEnvironmentStatus · src/notifications/platform.native.ts:67`](src/notifications/platform.native.ts#L67) · [`pushEnvironmentStatus · src/notifications/platform.ts:10`](src/notifications/platform.ts#L10) · [`remoteToken · src/notifications/platform.native.ts:93`](src/notifications/platform.native.ts#L93)

### 23. Bảng tin nội bộ

**Nguồn chung** · internal_announcements, announcement_reads, storage.objects, private.news_recipient, private.news_manager · SQL 25.

**119. Danh sách bài** · Hoàn thiện · A/M/E · Web, Android, iOS  
Tìm theo tiêu đề và nội dung, lọc danh mục, ghim và phân trang theo đối tượng hoặc quyền quản trị.  
[`/newsfeed`](app/newsfeed/index.tsx) — news_feed  
[`NewsFeedScreen · src/newsfeed/NewsFeedScreen.tsx:245`](src/newsfeed/NewsFeedScreen.tsx#L245) · [`listNews · src/newsfeed/service.ts:55`](src/newsfeed/service.ts#L55)

**120. Đọc toàn bài** · Hoàn thiện · A/M/E · Web, Android, iOS  
Mở nội dung, tác giả, ngày và ảnh qua URL được cấp.  
[`/newsfeed/[id]`](app/newsfeed/%5Bid%5D.tsx) — internal_announcements, announcement_reads, storage.objects, private.news_recipient, private.news_manager  
[`NewsDetailsScreen · src/newsfeed/NewsDetailsScreen.tsx:91`](src/newsfeed/NewsDetailsScreen.tsx#L91) · [`readNews · src/newsfeed/service.ts:62`](src/newsfeed/service.ts#L62) · [`newsImageUrl · src/newsfeed/service.ts:118`](src/newsfeed/service.ts#L118)

**121. Lượt đọc cá nhân** · Hoàn thiện · M/E · Web, Android, iOS  
Ghi lần đầu khi thuộc tập người nhận, lọc và đếm tin chưa xem. Admin xem theo quyền quản lý.  
[`/newsfeed`](app/newsfeed/index.tsx) · [`/newsfeed/[id]`](app/newsfeed/%5Bid%5D.tsx) — news_mark_read, news_unread_count, announcement_reads  
[`markNewsRead · src/newsfeed/service.ts:70`](src/newsfeed/service.ts#L70) · [`unreadNewsCount · src/newsfeed/service.ts:46`](src/newsfeed/service.ts#L46) · [`listNews · src/newsfeed/service.ts:55`](src/newsfeed/service.ts#L55)

### 24. Quản lý bài viết

**Nguồn chung** · internal_announcements, announcement_history, announcement_notifications, private.news_manager · SQL 25.

**122. Tra cứu quản trị** · Hoàn thiện · A/M · Web, Android, iOS  
Lọc nháp, đã đăng hoặc đã gỡ, danh mục và từ khóa. Bảng desktop hoặc danh sách mobile.  
[`/newsfeed`](app/newsfeed/index.tsx) — news_feed với p_manage  
[`NewsFeedScreen · src/newsfeed/NewsFeedScreen.tsx:245`](src/newsfeed/NewsFeedScreen.tsx#L245) · [`listNews · src/newsfeed/service.ts:55`](src/newsfeed/service.ts#L55)

**123. Soạn và lưu nháp** · Hoàn thiện · A/M · Web, Android, iOS  
Nhập tiêu đề, nội dung, mức quan trọng, danh mục, phạm vi chi nhánh hoặc bộ phận.  
[`/newsfeed/compose`](app/newsfeed/compose.tsx) — news_save  
[`NewsComposeScreen · src/newsfeed/NewsComposeScreen.tsx:138`](src/newsfeed/NewsComposeScreen.tsx#L138) · [`saveNews · src/newsfeed/service.ts:89`](src/newsfeed/service.ts#L89)

**124. Phát toàn hệ thống** · Hoàn thiện · A · Web, Android, iOS  
SYSTEM không gắn chi nhánh, chỉ Admin qua private.news_manager(NULL).  
[`/newsfeed/compose`](app/newsfeed/compose.tsx) — news_save  
[`NewsComposeScreen · src/newsfeed/NewsComposeScreen.tsx:138`](src/newsfeed/NewsComposeScreen.tsx#L138) · [`saveNews · src/newsfeed/service.ts:89`](src/newsfeed/service.ts#L89)

**125. Đăng và chỉnh sửa** · Hoàn thiện · A/M · Web, Android, iOS  
Kiểm tra phiên bản và phạm vi sau đăng, tùy chọn tạo thông báo khi xuất bản lần đầu.  
[`/newsfeed/compose`](app/newsfeed/compose.tsx) — internal_announcements, announcement_history, announcement_notifications, private.news_manager  
[`saveNews · src/newsfeed/service.ts:89`](src/newsfeed/service.ts#L89) · [`news_save · supabase/migrations/202612090007_internal_newsfeed.sql:130`](supabase/migrations/202612090007_internal_newsfeed.sql#L130)

**126. Ảnh bài viết** · Hoàn thiện · A/M · Web, Android, iOS  
Tải ảnh và dọn tệp tạm không dùng.  
[`/newsfeed/compose`](app/newsfeed/compose.tsx) — storage.objects (announcement-images), news_stale_uploads  
[`uploadNewsImage · src/newsfeed/service.ts:108`](src/newsfeed/service.ts#L108) · [`cleanNewsUploads · src/newsfeed/service.ts:124`](src/newsfeed/service.ts#L124)

**127. Ghim hoặc bỏ ghim** · Hoàn thiện · A/M · Web, Android, iOS  
Đổi ưu tiên bài đã đăng theo trạng thái và phiên bản.  
[`/newsfeed`](app/newsfeed/index.tsx) — news_action PIN, UNPIN  
[`changeNews · src/newsfeed/service.ts:102`](src/newsfeed/service.ts#L102) · [`news_action · supabase/migrations/202612090007_internal_newsfeed.sql:210`](supabase/migrations/202612090007_internal_newsfeed.sql#L210)

**128. Gỡ bài** · Hoàn thiện · A/M · Web, Android, iOS  
Chuyển ARCHIVED, giữ lịch sử, không thấy xóa cứng qua UI.  
[`/newsfeed`](app/newsfeed/index.tsx) — news_action ARCHIVE  
[`changeNews · src/newsfeed/service.ts:102`](src/newsfeed/service.ts#L102) · [`news_action · supabase/migrations/202612090007_internal_newsfeed.sql:210`](supabase/migrations/202612090007_internal_newsfeed.sql#L210)

**129. Theo dõi người đọc** · Hoàn thiện · A/M · Web, Android, iOS  
Xem số người nhận, đã đọc, chưa đọc, từng người và thời điểm theo trang.  
[`/newsfeed/[id]`](app/newsfeed/%5Bid%5D.tsx) — news_readership, announcement_reads  
[`readNewsReaders · src/newsfeed/service.ts:83`](src/newsfeed/service.ts#L83) · [`NewsDetailsScreen · src/newsfeed/NewsDetailsScreen.tsx:91`](src/newsfeed/NewsDetailsScreen.tsx#L91)

**130. Lịch sử bài** · Hoàn thiện · A/M · Web, Android, iOS  
Tra thao tác tạo, sửa, xuất bản, ghim và gỡ.  
[`/newsfeed/[id]`](app/newsfeed/%5Bid%5D.tsx) — announcement_history  
[`readNewsHistory · src/newsfeed/service.ts:75`](src/newsfeed/service.ts#L75) · [`NewsDetailsScreen · src/newsfeed/NewsDetailsScreen.tsx:91`](src/newsfeed/NewsDetailsScreen.tsx#L91)

### 25. Kiểm soát truy cập và nhật ký

**Nguồn chung** · profiles, branch_assignments, work_schedules, private.attendance_requests, private.attendance_session_audit · SQL 01, 03, 05, 08, 09, 12, 15, 23, 24, 25, 27.

**131. Bảo vệ màn hình và dữ liệu** · Hoàn thiện · A/M/E · Web, Android, iOS  
Đối chiếu phiên và hồ sơ, chặn vai trò, phân biệt quyền quản lý và quyền của bản thân theo RLS hoặc RPC.  
[`/`](app/index.tsx) · [`/schedules`](app/schedules.tsx) · [`/requests`](app/requests.tsx) — profiles, branch_assignments, work_schedules, private.attendance_requests, private.attendance_session_audit  
[`ProtectedScreen · src/phase2/access.ts:10`](src/phase2/access.ts#L10) · [`AttendanceAccess · src/phase4/AttendanceAccess.tsx:6`](src/phase4/AttendanceAccess.tsx#L6) · [`has_role · supabase/migrations/202611300001_phase1_auth.sql:30`](supabase/migrations/202611300001_phase1_auth.sql#L30) · [`has_manager_scope · supabase/migrations/202612010002_phase2_branch_employee_management.sql:94`](supabase/migrations/202612010002_phase2_branch_employee_management.sql#L94) · [`has_manager_scope · supabase/migrations/202612010004_phase2_inactive_branch_directory_guard.sql:86`](supabase/migrations/202612010004_phase2_inactive_branch_directory_guard.sql#L86) · [`phase3_can_manage_branch · supabase/migrations/202612020002_phase3_shift_scheduling.sql:143`](supabase/migrations/202612020002_phase3_shift_scheduling.sql#L143)

**132. Dấu vết lịch** · Hoàn thiện · A/M · Web, Android, iOS  
Xem người thao tác, dữ liệu cập nhật hoặc hủy theo lịch.  
[`/schedules`](app/schedules.tsx) — work_schedules, phase3_branch_actor_labels  
[`resolveBranchActorLabels · src/phase3/service.ts:82`](src/phase3/service.ts#L82) · [`phase3_schedule_audit · supabase/migrations/202612020002_phase3_shift_scheduling.sql:103`](supabase/migrations/202612020002_phase3_shift_scheduling.sql#L103)

**133. Tra nhật ký giao dịch** · Một phần · A/M/E · Không có UI riêng  
Có RPC kết quả giao dịch và sự kiện phiên theo quyền, chưa thấy UI gọi trực tiếp.  
Không có route riêng — profiles, branch_assignments, work_schedules, private.attendance_requests, private.attendance_session_audit  
[`attendance_read_requests · supabase/migrations/202612040001_phase4a_attendance.sql:497`](supabase/migrations/202612040001_phase4a_attendance.sql#L497) · [`attendance_read_session_audit · supabase/migrations/202612040001_phase4a_attendance.sql:511`](supabase/migrations/202612040001_phase4a_attendance.sql#L511)

**134. Nhật ký toàn hệ thống** · Chưa triển khai · — · Không có UI riêng  
Chưa thấy kho hoặc màn hình hợp nhất tài khoản, nhân sự, lịch, công, đơn và bài viết.  
Không có route riêng — Không tìm thấy đối tượng riêng  
[`readClosingEvents · src/phase5/timesheetClosing.ts:47`](src/phase5/timesheetClosing.ts#L47) · [`readNewsHistory · src/newsfeed/service.ts:75`](src/newsfeed/service.ts#L75) · [`listAttendanceCorrections · src/phase5/attendanceCorrections.ts:46`](src/phase5/attendanceCorrections.ts#L46)

## 4. Đối chiếu quyền thực tế

Các kết luận dưới đây dựa trên mã được lưu trong dự án. RLS là chính sách giới hạn từng hàng. Một số hàm chạy với quyền chủ sở hữu (SECURITY DEFINER), vì vậy cần xét cả GRANT, điều kiện trong hàm và các phiên bản thay thế. Việc có tên một hàm trong schema public chưa chứng minh client được phép thực thi.

| Đối tượng | Điều kiện thực tế và ngoại lệ | Căn cứ |
|---|---|---|
| Auth và hồ sơ | SessionProvider tải profiles theo UID, kiểm tra vai trò và loại kết quả cũ. Người dùng đọc hồ sơ mình, Admin đọc toàn bộ. Quyền UPDATE cấp cho full_name và updated_at, không cấp tự đổi role. | src/auth/SessionProvider.tsx, src/auth/authState.ts, src/phase2/access.ts, SQL 01 |
| Danh bạ | list_employee_directory_departments bọc list_employee_directory. Có nhánh chính mình, Admin và Manager cùng chi nhánh còn hiệu lực. Employee có thể mở route chi tiết nhưng không có quyền xem tùy ý theo ID. CREATE nhân viên đi qua Edge xác thực Admin và RPC giới hạn service_role. | SQL 03–06, 18. src/phase2/service.ts |
| Quản lý chi nhánh | phase3_can_manage_branch cho Admin hoặc Manager có employee đang hoạt động, chi nhánh hoạt động và phân công chưa kết thúc, ngày bắt đầu không sau ngày Việt Nam. Điều kiện này không tự động thay thế các policy riêng của danh bạ. RPC có thể vẫn yêu cầu đích hoạt động. | SQL 05, 08 dòng 143–165 |
| Lịch và mẫu | authenticated có SELECT theo policy, ghi qua RPC. Employee đang hoạt động đọc lịch của mình nhưng không đọc trực tiếp toàn bộ mẫu. Manager có quyền qua phạm vi chi nhánh. Kiểm tra lại quyền sau khóa, bắt đầu tương lai, chặn chồng lịch bằng khoảng [đầu, cuối), giữ lịch sử sau hủy. | SQL 08, 09, 17, 18, 27 |
| Manager có ca cá nhân | UI cho M và E. Policy Phase3 permitted schedule reads và attendance_session_read có nhánh chủ sở hữu ghi rõ EMPLOYEE. Manager phụ thuộc nhánh quản lý với hai bảng này. Sau điều chuyển không nên mặc định Manager đọc được mọi phiên cũ. | SQL 08 dòng 564–568, 09 dòng 187–189, src/phase3/personal.ts |
| Đơn và đối tác | employee_request_read dành cho người gửi, đối tác hoặc người có quyền quản lý chi nhánh. Bộ lọc UI, hộp thư và khả năng ra quyết định khác nhau. RPC kiểm tra người trong cuộc, trạng thái, phạm vi và điều kiện đổi ca. Manager không tự duyệt. Bổ sung công của Manager cần Admin. | SQL 15–16, 19–20, 26. src/phase5/BusinessScreen.tsx, src/hrm/notificationRules.ts |
| Đổi hoặc thay ca | Cùng chi nhánh chưa đủ. Kiểm tra điều kiện bộ phận, phân công và hiệu lực ở bước tìm lựa chọn, gửi, phản hồi và duyệt. Route shift-request có ADMIN trong lớp bảo vệ nhưng hàm tạo yêu cầu kiểm tra chủ ca và private.employee_shift_eligible. | SQL 15, 18, 26. src/phase5/ShiftRequestScreen.tsx |
| Ghi chấm công | Client không ghi thẳng attendance_sessions. SQL 12 chuyển attendance_submit sang private. Máy chủ kiểm tra người, lịch, phiên, khóa chống xử lý lặp và bằng chứng. Ràng buộc attendance_one_open giới hạn một phiên mở mỗi người. | SQL 09, 12, 14, 28–29 |
| Dữ liệu khuôn mặt | Schema biometric_private không cung cấp quyền đọc mẫu hàng loạt cho ứng dụng. App lấy trạng thái và xóa mẫu của mình. SQL 10 cho phép chủ mẫu xóa kể cả khi tình trạng nhân viên thay đổi, trong khi màn đăng ký giới hạn M/E. | SQL 10–11, ai-service/app/enrollment.py |
| Điều chỉnh và chốt | Người được điều chỉnh hoặc người quản lý đúng phạm vi đọc lịch sử. RPC apply chặn tự sửa, Manager chỉ sửa cho Employee, Admin có thể sửa cho Manager. Chỉ Admin thu hồi, xác nhận không tính công và đổi khóa kỳ. Manager có thể rà soát. Snapshot cho chính người lao động hoặc quản lý, lịch sử chốt chỉ cho quản lý. | SQL 23 dòng 44, 179–188, 287 và SQL 24 dòng 65–78, 254, 272, 306 |
| Bảng tin | private.news_manager kiểm tra Admin hoặc quyền quản lý với chi nhánh khác NULL. private.news_eligible giới hạn người nhận là M/E hoạt động, đã đến ngày làm và phù hợp bộ phận, chi nhánh nếu chỉ định. Admin quản trị bài nhưng không tự trở thành người nhận. | SQL 25 dòng 63–102 và 231–256 |
| Tệp | avatars là bucket public, đọc URL và quyền liệt kê là hai việc khác nhau. Các policy ghi gắn thư mục UID. Ảnh đơn và bài dùng policy riêng, không coi URL avatar là ảnh minh chứng hoặc mẫu khuôn mặt. | SQL 16, 23, 25, 27. src/auth/accountService.ts |
| Nhật ký | attendance_read_requests trả kết quả không còn chờ cho chủ giao dịch M/E, Admin hoặc quản lý đúng phạm vi. attendance_read_session_audit kiểm tra quyền quản lý hoặc chủ phiên có vai trò Employee. Các bảng lịch sử khác có phạm vi riêng. | SQL 09 dòng 497–523, 23–25 |

## 5. Khác biệt Web, Android và iOS

| Hạng mục | Web | Android | iOS |
|---|---|---|---|
| Điều hướng | Sidebar và header ở desktop, thanh dưới ở khổ nhỏ | Thanh dưới và safe area | Thanh dưới và safe area |
| Lịch và danh sách | Ma trận tuần, bảng, popover và hộp thoại khi đủ rộng | Danh sách ngày, modal, bộ chọn native | Danh sách ngày, modal, bộ chọn native |
| Camera | CameraPreview.web.tsx, cần quyền trình duyệt và ngữ cảnh phù hợp | CameraPreview.tsx, expo-camera | CameraPreview.tsx, expo-camera |
| GPS | Web có nhánh lấy mẫu thay cho theo dõi vị trí native | Xử lý quyền coarse và trạng thái tiền cảnh | Xử lý quyền reduced accuracy và trạng thái tiền cảnh |
| Địa điểm và IP | BranchMap.web.tsx, cho phép thử tra IP khi loại mạng chưa rõ nếu không offline hay cellular | BranchMap.native.tsx, tự phát hiện IP khi nhận diện Wi-Fi | Cùng nhánh native, phụ thuộc tín hiệu quyền và mạng |
| Excel | src/phase5/export.ts tải tệp | export.native.ts ghi cache rồi chia sẻ nếu hỗ trợ | Như Android qua giao diện chia sẻ iOS |
| Nhắc việc | Notification khi tab mở. schedule và cancel Web không lập lịch nền | Expo Notifications, kênh Android và cấu hình FCM cho push | Expo Notifications, quyền provisional và cấu hình APNs cho push |

Dẫn chứng bổ sung gồm src/hrm/AppShell.tsx, src/hrm/AttendanceGridViewport.web.tsx, src/components/scheduling/FilterPopover.web.tsx, src/phase5/RequestPicker.tsx, src/phase4/location.ts, src/components/branches/WifiIpInput.tsx và src/notifications/platform.native.ts. Các nhánh native dùng chung không chứng minh mọi phiên bản hệ điều hành đã chạy thành công.

## 6. Luồng kỹ thuật ngoài màn hình

- **Chấm công thực** đi từ src/phase4/AttendanceScreen.tsx qua useAttendanceCapture, issueLiveness, submitLiveness và submitMvpAttendance tới ai-service/app/enrollment.py. Các endpoint /attendance-mvp phát thử thách, xác minh ảnh và nhận submit. FaceService.verify_liveness ở ai-service/app/face_service.py đối chiếu mẫu. SQL 29 yêu cầu GPS, FACE_1_TO_1 và LIVENESS. Kiểm tra tại attendance_mvp_finish bao gồm sai số dương không vượt 200 m, độ mới 30 giây, cho phép lệch tương lai tối đa 5 giây và khoảng cách trong bán kính chi nhánh. 200 m là ngưỡng sai số, không phải bán kính mặc định.
- **Dịch vụ AI khác** có /health và /verify trong ai-service/app/main.py, /enrollment, /face-verification, /face-liveness và /attendance-finalize trong ai-service/app/enrollment.py. Xem thêm ai-service/app/liveness.py, attendance_ingress.py và direct_https.py. cloudflare/attendance-ingress/worker.mjs có fetch, allowedIpv4 và signature cho đường ingress. Có mã xử lý riêng chưa đủ để kết luận lưu lượng MVP đi qua Worker.
- **Công cụ vận hành** gồm scripts/bootstrap-admin.mjs, reset-admin-password.mjs, reset-employee-password.mjs, script fixture, kiểm thử và dọn tài khoản. Đây là công cụ vận hành ngoài ứng dụng. Không cộng vào quyền Admin trong UI. Không thực thi các script đó.
- **Nhắc ca** có supabase/shift-reminder-cron.sql riêng ngoài thư mục migration, gọi Edge theo lịch. Token, gửi và nhận biên nhận là các bước khác với ghi trạng thái đã đọc trên máy. Không suy ra công việc định kỳ đang chạy từ sự hiện diện của file.
- **Nhất quán dữ liệu** dùng snapshot tên, mã, nghỉ và bộ phận lúc xếp lịch. Giờ gốc, đơn đã duyệt, điều chỉnh hành chính và kỳ đã chốt có nguồn riêng. Không cộng trực tiếp tất cả bản ghi lịch sử. Đối chiếu src/phase5/timesheet.ts, attendanceCorrections.ts và timesheetClosing.ts.

### Mã có sẵn nhưng chưa thấy nối vào UI chính

1. Hai RPC đọc nhật ký giao dịch ở SQL 09 và policy tự sửa tên ở SQL 01. Hồ sơ cá nhân chỉ hiển thị tên.
2. requestFaceVerification trong src/phase4/enrollmentService.ts và previewAttendanceEvidence trong src/phase4/verificationService.ts. Không thấy lời gọi từ màn hình chấm công hiện hành. Còn có GpsVerification và FaceVerification tách riêng, cần phân biệt với hook useAttendanceCapture đang dùng.
3. /attendance-demo tồn tại nhưng không có trong taskGroupsFor. Chỉ mô phỏng. scheduleTestReminder có thao tác thử riêng khi __DEV__ trong NotificationSettingsScreen.
4. cleanNewsUploads gọi news_stale_uploads khi mở soạn bài. Đây là xử lý nền đã nối UI, không phải nút quản trị dọn tệp.

### Có UI nhưng cần lưu ý khi đánh giá

- Chỉ xếp /attendance-demo vào nhóm UI đối với mục tiêu ghi công thực. Không tìm thấy căn cứ để gán nhãn nút giả cho toàn bộ luồng chấm công.
- Có thiết lập Wi-Fi ở chi nhánh và PUBLIC_IPV4 trong danh sách minh họa. Đường submit_mvp_attendance trả ipv4_evidence_source là NOT_REQUIRED. Đừng dùng việc bật công tắc như bằng chứng IP đã được cưỡng chế.
- Khi thiếu origin hợp lệ, FaceEnrollmentScreen có thể mở camera nhưng không gắn thao tác gửi đăng ký. Chưa xác minh môi trường hiện tại thiếu hay đủ origin. Tương tự, Expo Go không thay thế bản native đã cấu hình push.
- Đọc thông báo không đồng nghĩa đã đọc bài. Hộp thư dùng AsyncStorage theo UID trên máy, còn news_mark_read ghi announcement_reads tại máy chủ. listShiftNotifications chỉ giữ tối đa 100 mục hợp nhất của nhắc ca và tin, không phải kho toàn bộ lịch sử.
- Tab Lịch sử của hồ sơ dẫn tới lịch sử chấm công. Không có căn cứ xem đây là danh sách các lần sửa hồ sơ. “Hiệu quả làm việc” là tổng hợp công và chuyên cần, không thấy mô hình đánh giá KPI riêng.

## 7. Kiểm thử và mức độ tin cậy

| Hạng mục | Kết quả của lần kiểm kê | Giới hạn |
|---|---|---|
| npm run typecheck | Đạt, tsc --noEmit | Kiểu TypeScript, không kiểm tra vận hành Supabase |
| npm test -- --silent --no-cache --testPathIgnorePatterns=integration.test.ts | **420/420** trong **42/42** bộ đạt | Chủ động loại 6 file integration để không ghi dữ liệu live. Có unit test, kiểm tra hợp đồng SQL và UI mô phỏng |
| node --test cloudflare/attendance-ingress/worker.test.mjs | **4/4** đạt | Chỉ kiểm tra Worker cục bộ |
| Python AI, SQL local, Supabase live, EAS, Edge triển khai và thiết bị | Chưa chạy trong đợt này | Không xác nhận migration đã áp dụng, chính sách live, dữ liệu thật, model, push hoặc GPS thật |
| Web, Android và iOS | Phân tích route, component và các nhánh nền tảng | Không duyệt thủ công mọi màn hình hoặc chạy E2E thiết bị trong lần kiểm kê |

Đối chiếu tests/auth-state.test.ts và rbac.test.ts cho phiên và vai trò. Các nhóm phase2 kiểm tra nhân sự và chi nhánh. phase3a-scheduling kiểm tra hợp đồng SQL, phase3c-ui bao gồm lịch, bảng tuần và Dashboard. phase4-check-in, phase4-history, phase4b và phase4-verification kiểm tra điều kiện và xử lý bằng chứng. phase5-shift-workflow bao gồm yêu cầu và điều hướng thông báo. phase5-timesheet và attendance-export-native kiểm tra tính công và xuất tệp. Các test SQL riêng cho bảng tin, chốt công và điều chỉnh nằm dưới tests/sql. Một bộ đạt không có nghĩa mọi thao tác trong module đã được kiểm thử đầu cuối.

Tài liệu docs/PHASE4_ACCEPTANCE.md có mốc cũ ghi real attendance disabled. Bản lưu trong docs/archive không nằm trong chuỗi migration hiện hành. Kết luận về code dựa thêm vào SQL 12, 14, 28, 29 và endpoint MVP. Các biên bản cũ của dự án có giá trị lịch sử, không thay cho kiểm thử lại trên mã hiện tại.

## 8. Đề xuất theo thứ tự ưu tiên

| Ưu tiên | Việc nên làm | Điều kiện đánh giá |
|---|---|---|
| P0 | Xác minh triển khai thật trước khi bảo vệ | Trên môi trường kiểm thử được phép, đối chiếu phiên bản SQL, chạy ca ngày và qua đêm, chấm đúng hoặc ngoài vùng, thử mất mạng và gửi lại. Chỉ có một phiên hợp lệ và giờ công khớp |
| P0 | Kiểm chứng quyền theo vòng đời nhân viên | Kiểm tra Manager chuyển chi nhánh, ngừng hoạt động, yêu cầu có đối tác, tự duyệt, điều chỉnh cho Manager và sửa kỳ đã chốt. Ghi rõ phạm vi mong đợi trước khi đổi policy |
| P1 | Làm rõ trạng thái IPv4 và hướng dẫn cấu hình | UI và tài liệu nói đúng yếu tố nào bắt buộc, yếu tố nào chỉ dùng tham khảo. Không bật thêm rào cản nếu chưa có yêu cầu |
| P1 | Kiểm tra nhắc và nhất quán dữ liệu | Chứng minh giao nhận push thật trên hai nền tảng. Nếu cần dùng nhiều máy, đồng bộ cờ đọc theo phiên bản đơn. Kiểm tra lỗi xóa ảnh cũ vì avatar của người khác đang lấy tệp mới nhất |
| P1 | Hoàn thiện bằng chứng kiểm thử | Bổ sung kịch bản xuyên suốt từ lịch → chấm → đơn → duyệt → chốt → Excel và đối chiếu ba sheet với snapshot. Ưu tiên UI bảng tin và chốt công |
| P2 | Đăng ký lịch rảnh | Nếu môn học cần, cho nhân viên khai khoảng theo tuần và hiển thị khi phân ca, giữ kiểm tra trùng hiện có |
| P2 | Phục hồi tài khoản và tra cứu audit | Cân nhắc quên mật khẩu qua email và màn hình tra cứu dùng lại các RPC nhật ký theo quyền, trước khi xây kho log mới |
| P3 | Phép năm và duyệt tăng ca trước ca | Chỉ mở rộng nếu quy định yêu cầu hạn mức, số dư, kế hoạch và đối soát. Tách khỏi nghỉ ca và bổ sung giờ đã làm |

Không cần thêm Dashboard thứ hai, màn hình “Hiệu quả” trùng bảng tháng, một hộp thư riêng cho từng nguồn, hay một bộ tính giờ mới cho Excel. Giữ phân biệt giữa người lao động gửi đơn và người quản lý ghi điều chỉnh trực tiếp. Có thể gom điểm vào các luồng cùng mục đích và tách demo khỏi bản trình diễn thực. Chưa có lý do nghiệp vụ để thêm bảng lương, chấm điểm KPI hoặc tìm khuôn mặt trong toàn bộ nhân sự chỉ để tăng số chức năng.

## Phụ lục A. Bản đồ route

Các file index tương ứng đường dẫn thư mục. _layout là khung ứng dụng, không tính vào 34 route. Các tên dưới đây chỉ module đích trực tiếp, phần chi tiết đã truy tiếp service và hàm xử lý.

| Route | File | Điểm vào hoặc phụ thuộc trực tiếp |
| --- | --- | --- |
| `/_layout` | [`app/_layout.tsx`](app/_layout.tsx) | [`src/auth/SessionProvider.tsx`](src/auth/SessionProvider.tsx), [`src/hrm/AppShell.tsx`](src/hrm/AppShell.tsx), [`src/notifications/ReminderRuntime.tsx`](src/notifications/ReminderRuntime.tsx) |
| `/account` | [`app/account.tsx`](app/account.tsx) | [`src/hrm/AccountScreen.tsx`](src/hrm/AccountScreen.tsx) |
| `/assign-employees` | [`app/assign-employees.tsx`](app/assign-employees.tsx) | [`src/hrm/AssignmentScreen.tsx`](src/hrm/AssignmentScreen.tsx) |
| `/attendance-demo` | [`app/attendance-demo.tsx`](app/attendance-demo.tsx) | [`src/phase4/AttendanceDemoScreen.tsx`](src/phase4/AttendanceDemoScreen.tsx) |
| `/attendance-history` | [`app/attendance-history.tsx`](app/attendance-history.tsx) | [`src/phase4/AttendanceHistoryScreen.tsx`](src/phase4/AttendanceHistoryScreen.tsx) |
| `/attendance-overview` | [`app/attendance-overview.tsx`](app/attendance-overview.tsx) | [`src/hrm/AttendanceOverview.tsx`](src/hrm/AttendanceOverview.tsx) |
| `/attendance` | [`app/attendance.tsx`](app/attendance.tsx) | [`src/phase4/AttendanceScreen.tsx`](src/phase4/AttendanceScreen.tsx) |
| `/branches/[id]` | [`app/branches/[id].tsx`](app/branches/%5Bid%5D.tsx) | [`src/components/branches/BranchDetailScreen.tsx`](src/components/branches/BranchDetailScreen.tsx) |
| `/branches` | [`app/branches/index.tsx`](app/branches/index.tsx) | [`src/components/branches/BranchListScreen.tsx`](src/components/branches/BranchListScreen.tsx) |
| `/branches/new` | [`app/branches/new.tsx`](app/branches/new.tsx) | [`src/components/branches/NewBranchScreen.tsx`](src/components/branches/NewBranchScreen.tsx) |
| `/dashboard` | [`app/dashboard.tsx`](app/dashboard.tsx) | [`src/hrm/HomeScreen.tsx`](src/hrm/HomeScreen.tsx) |
| `/departments` | [`app/departments.tsx`](app/departments.tsx) | [`src/hrm/DepartmentsScreen.tsx`](src/hrm/DepartmentsScreen.tsx) |
| `/employees/[id]` | [`app/employees/[id].tsx`](app/employees/%5Bid%5D.tsx) | [`src/hrm/EmployeeDetailScreen.tsx`](src/hrm/EmployeeDetailScreen.tsx) |
| `/employees` | [`app/employees/index.tsx`](app/employees/index.tsx) | [`src/hrm/EmployeeListScreen.tsx`](src/hrm/EmployeeListScreen.tsx) |
| `/employees/new` | [`app/employees/new.tsx`](app/employees/new.tsx) | [`src/hrm/NewEmployeeScreen.tsx`](src/hrm/NewEmployeeScreen.tsx) |
| `/face-enrollment` | [`app/face-enrollment.tsx`](app/face-enrollment.tsx) | [`src/phase4/FaceEnrollmentScreen.tsx`](src/phase4/FaceEnrollmentScreen.tsx) |
| `/` | [`app/index.tsx`](app/index.tsx) | [`src/auth/SessionProvider.tsx`](src/auth/SessionProvider.tsx) |
| `/login` | [`app/login.tsx`](app/login.tsx) | [`src/auth/SessionProvider.tsx`](src/auth/SessionProvider.tsx), [`src/components/scheduling/Workspace.tsx`](src/components/scheduling/Workspace.tsx) |
| `/my-schedule` | [`app/my-schedule.tsx`](app/my-schedule.tsx) | [`src/components/scheduling/PersonalScheduleScreen.tsx`](src/components/scheduling/PersonalScheduleScreen.tsx) |
| `/my-tasks` | [`app/my-tasks.tsx`](app/my-tasks.tsx) | [`src/hrm/HomeScreen.tsx`](src/hrm/HomeScreen.tsx) |
| `/newsfeed/[id]` | [`app/newsfeed/[id].tsx`](app/newsfeed/%5Bid%5D.tsx) | [`src/newsfeed/NewsDetailsScreen.tsx`](src/newsfeed/NewsDetailsScreen.tsx) |
| `/newsfeed/compose` | [`app/newsfeed/compose.tsx`](app/newsfeed/compose.tsx) | [`src/newsfeed/NewsComposeScreen.tsx`](src/newsfeed/NewsComposeScreen.tsx) |
| `/newsfeed` | [`app/newsfeed/index.tsx`](app/newsfeed/index.tsx) | [`src/newsfeed/NewsFeedScreen.tsx`](src/newsfeed/NewsFeedScreen.tsx) |
| `/notification-settings` | [`app/notification-settings.tsx`](app/notification-settings.tsx) | [`src/notifications/NotificationSettingsScreen.tsx`](src/notifications/NotificationSettingsScreen.tsx) |
| `/notifications` | [`app/notifications.tsx`](app/notifications.tsx) | [`src/phase5/BusinessScreen.tsx`](src/phase5/BusinessScreen.tsx) |
| `/personal-profile` | [`app/personal-profile.tsx`](app/personal-profile.tsx) | [`src/hrm/AccountScreen.tsx`](src/hrm/AccountScreen.tsx) |
| `/request-details/[id]` | [`app/request-details/[id].tsx`](app/request-details/%5Bid%5D.tsx) | [`src/phase5/BusinessScreen.tsx`](src/phase5/BusinessScreen.tsx) |
| `/requests` | [`app/requests.tsx`](app/requests.tsx) | [`src/phase5/BusinessScreen.tsx`](src/phase5/BusinessScreen.tsx) |
| `/schedules` | [`app/schedules.tsx`](app/schedules.tsx) | [`src/components/scheduling/ScheduleScreen.tsx`](src/components/scheduling/ScheduleScreen.tsx) |
| `/shift-details/[id]` | [`app/shift-details/[id].tsx`](app/shift-details/%5Bid%5D.tsx) | [`src/phase5/ShiftDetailsScreen.tsx`](src/phase5/ShiftDetailsScreen.tsx) |
| `/shift-request/[id]/[kind]` | [`app/shift-request/[id]/[kind].tsx`](app/shift-request/%5Bid%5D/%5Bkind%5D.tsx) | [`src/phase5/ShiftRequestScreen.tsx`](src/phase5/ShiftRequestScreen.tsx) |
| `/shifts` | [`app/shifts.tsx`](app/shifts.tsx) | [`src/components/scheduling/ShiftScreen.tsx`](src/components/scheduling/ShiftScreen.tsx) |
| `/supplemental-attendance` | [`app/supplemental-attendance.tsx`](app/supplemental-attendance.tsx) | [`src/phase5/SupplementalAttendanceScreen.tsx`](src/phase5/SupplementalAttendanceScreen.tsx) |
| `/task-center` | [`app/task-center.tsx`](app/task-center.tsx) | [`src/hrm/TaskCenter.tsx`](src/hrm/TaskCenter.tsx) |
| `/timesheet` | [`app/timesheet.tsx`](app/timesheet.tsx) | [`src/phase5/BusinessScreen.tsx`](src/phase5/BusinessScreen.tsx) |

## Phụ lục B. Edge Functions

| Hàm | Mục đích và giới hạn | Đối tượng truy cập |
| --- | --- | --- |
| [`supabase/functions/admin-create-employee/index.ts`](supabase/functions/admin-create-employee/index.ts) | Admin tạo tài khoản và hồ sơ, có xử lý bù | `profiles`, `employees`, `admin_create_employee_record` |
| [`supabase/functions/admin-map-tiles/index.ts`](supabase/functions/admin-map-tiles/index.ts) | Kiểm tra Admin hoặc Manager và phân công chi nhánh cho ticket, tạo mới chỉ Admin | `profiles`, `branches`, `branch_assignments` |
| [`supabase/functions/admin-places-proxy/index.ts`](supabase/functions/admin-places-proxy/index.ts) | Admin tra địa điểm qua proxy | `profiles` |
| [`supabase/functions/admin-reset-password/index.ts`](supabase/functions/admin-reset-password/index.ts) | Admin đổi mật khẩu của Manager hoặc Employee | `profiles` |
| [`supabase/functions/attendance-verify/index.ts`](supabase/functions/attendance-verify/index.ts) | Đánh giá trước GPS và IPv4 cho M/E theo lịch, không ghi phiên thay endpoint MVP | `profiles`, `employees`, `work_schedules`, `branches` |
| [`supabase/functions/shift-reminder-dispatch/index.ts`](supabase/functions/shift-reminder-dispatch/index.ts) | Tác vụ máy chủ được xác thực, gửi và nhận biên nhận, không phải nút của một vai trò app | `shift_push_result`, `shift_push_claim`, `shift_push_receipts`, `shift_push_prune` |

## Phụ lục C. Chuỗi migration và chính sách

Mã số SQL ở các module tương ứng thứ tự dưới đây. Danh mục ghi các khai báo trong file, kể cả các lần định nghĩa lại và overload. Không coi tổng số khai báo là số RPC được phép gọi. Bản đầu và bản thay thế phải được đọc cùng các lệnh ALTER, GRANT và REVOKE. Số sau tên là dòng mã nguồn.

**SQL 01** · [`supabase/migrations/202611300001_phase1_auth.sql`](supabase/migrations/202611300001_phase1_auth.sql)

- Bảng và view · `public.profiles` L3
- Hàm · `public.handle_new_user` L13, `public.has_role` L30
- RLS · `"Users can read their own profile"` L47, `"Admins can read all profiles"` L51, `"Admins can update all profiles"` L55, `"Users can update their own name"` L60
- Trigger · `on_auth_user_created` L26

**SQL 02** · [`supabase/migrations/202612010001_phase1_fix_service_role_grants.sql`](supabase/migrations/202612010001_phase1_fix_service_role_grants.sql)

Quyền service_role cho hồ sơ.

**SQL 03** · [`supabase/migrations/202612010002_phase2_branch_employee_management.sql`](supabase/migrations/202612010002_phase2_branch_employee_management.sql)

- Bảng và view · `public.branches` L3, `public.employees` L23, `public.branch_assignments` L39
- Hàm · `public.set_updated_at` L57, `public.has_active_branch_assignment` L75, `public.has_manager_scope` L94, `public.list_employee_directory` L169, `public.admin_assign_user_to_branch` L225, `public.admin_create_employee_record` L252
- RLS · `"Admins manage branches"` L128, `"Users read assigned active branches"` L133, `"Admins manage employees"` L143, `"Users read permitted employee rows"` L148, `"Admins manage branch assignments"` L156, `"Users read permitted assignments"` L161
- Trigger · `branches_set_updated_at` L68, `employees_set_updated_at` L71

**SQL 04** · [`supabase/migrations/202612010003_phase2_fix_service_role_grants.sql`](supabase/migrations/202612010003_phase2_fix_service_role_grants.sql)

Điều chỉnh quyền dịch vụ cho dữ liệu nhân sự.

**SQL 05** · [`supabase/migrations/202612010004_phase2_inactive_branch_directory_guard.sql`](supabase/migrations/202612010004_phase2_inactive_branch_directory_guard.sql)

- Hàm · `public.has_active_branch_assignment` L5, `public.list_employee_directory` L27, `public.has_manager_scope` L86

**SQL 06** · [`supabase/migrations/202612010005_phase2_employee_update_rpc.sql`](supabase/migrations/202612010005_phase2_employee_update_rpc.sql)

- Hàm · `public.admin_update_employee_record` L4

**SQL 07** · [`supabase/migrations/202612020001_phase2_branch_location_network_config.sql`](supabase/migrations/202612020001_phase2_branch_location_network_config.sql)

Cấu hình vị trí và mạng trên branches.

**SQL 08** · [`supabase/migrations/202612020002_phase3_shift_scheduling.sql`](supabase/migrations/202612020002_phase3_shift_scheduling.sql)

- Bảng và view · `public.shifts` L20, `public.work_schedules` L62
- Hàm · `public.phase3_shift_duration_minutes` L8, `public.phase3_normalize_shift` L43, `public.phase3_schedule_audit` L103, `public.phase3_is_admin` L131, `public.phase3_can_manage_branch` L143, `public.phase3_lock_mutation` L170, `public.admin_assign_user_to_branch` L190, `public.phase3_shift_create` L217, `public.phase3_shift_update` L247, `public.phase3_shift_set_active` L278, `public.phase3_schedule_times` L299, `public.phase3_validate_schedule_target` L326, `public.phase3_work_schedule_create` L351, `public.phase3_work_schedule_bulk_create` L379, `public.phase3_work_schedule_update` L432, `public.phase3_work_schedule_cancel` L491, `public.phase3_list_schedule_validity` L529
- RLS · `"Phase3 permitted shift reads"` L561, `"Phase3 permitted schedule reads"` L564
- Trigger · `shifts_normalize_values` L58, `shifts_phase3_audit` L124, `work_schedules_phase3_audit` L127

**SQL 09** · [`supabase/migrations/202612040001_phase4a_attendance.sql`](supabase/migrations/202612040001_phase4a_attendance.sql)

- Bảng và view · `private.attendance_policy_versions` L11, `public.attendance_sessions` L29, `private.attendance_requests` L67, `private.attendance_challenges` L98, `private.attendance_trusted_verifiers` L117, `private.attendance_provider_transactions` L123, `private.attendance_verification_results` L130, `private.attendance_session_audit` L157
- Hàm · `private.attendance_preserve_history` L191, `private.attendance_lock_actor` L225, `private.attendance_context_digest` L234, `private.attendance_close_overdue_locked` L248, `public.attendance_close_overdue` L263, `private.attendance_response` L272, `public.attendance_submit` L286, `public.attendance_read_requests` L497, `public.attendance_read_session_audit` L511, `private.attendance_protect_schedule` L523, `public.phase3_work_schedule_update` L553, `public.phase3_work_schedule_cancel` L615
- RLS · `attendance_session_read` L187
- Trigger · `attendance_session_history` L216, `attendance_request_history` L218, `attendance_audit_history` L220, `attendance_policy_history` L222, `attendance_protect_schedule` L534

**SQL 10** · [`supabase/migrations/202612050002_phase4_face_enrollment_foundation.sql`](supabase/migrations/202612050002_phase4_face_enrollment_foundation.sql)

- Bảng và view · `biometric_private.face_enrollments` L6, `biometric_private.enrollment_revisions` L30
- Hàm · `public.my_face_enrollment_status` L37, `public.delete_my_face_enrollment` L55, `biometric_private.enrollment_state` L79, `biometric_private.insert_enrollment` L93

**SQL 11** · [`supabase/migrations/202612060001_phase4_face_verification_template_read.sql`](supabase/migrations/202612060001_phase4_face_verification_template_read.sql)

- Hàm · `biometric_private.read_verification_template` L5

**SQL 12** · [`supabase/migrations/202612070001_phase45_private_attendance_transaction.sql`](supabase/migrations/202612070001_phase45_private_attendance_transaction.sql)

- Hàm · `private.attendance_finalize_with_peer` L18

**SQL 13** · [`supabase/migrations/202612070002_phase5_employee_requests.sql`](supabase/migrations/202612070002_phase5_employee_requests.sql)

- Bảng và view · `public.employee_requests` L3
- Hàm · `public.employee_request_create` L34, `public.employee_request_decide` L62
- RLS · `employee_request_read` L31

**SQL 14** · [`supabase/migrations/202612070003_phase4_limited_assurance_mvp.sql`](supabase/migrations/202612070003_phase4_limited_assurance_mvp.sql)

- Hàm · `biometric_private.attendance_mvp_begin` L16, `biometric_private.attendance_mvp_finish` L23

**SQL 15** · [`supabase/migrations/202612070004_phase5_shift_workflow.sql`](supabase/migrations/202612070004_phase5_shift_workflow.sql)

- Bảng và view · `public.shift_tasks` L210
- Hàm · `private.employee_shift_eligible` L45, `private.employee_request_validate_window` L57, `public.employee_shift_request_options` L80, `public.employee_shift_request_create` L109, `public.employee_request_create` L176, `public.employee_request_respond` L182, `public.shift_task_save` L232, `public.employee_request_decide` L262, `private.attendance_reject_approved_leave` L335
- RLS · `employee_request_read` L42, `shift_tasks_read` L227
- Trigger · `attendance_approved_leave` L346

**SQL 16** · [`supabase/migrations/202612070005_phase5_request_forms.sql`](supabase/migrations/202612070005_phase5_request_forms.sql)

- Hàm · `public.employee_shift_request_options` L30, `public.employee_shift_request_create` L77, `public.employee_request_decide` L145, `public.employee_shift_request_create` L219
- RLS · `request_attachment_upload` L20, `request_attachment_read` L26

**SQL 17** · [`supabase/migrations/202612080001_weekly_cell_assignments.sql`](supabase/migrations/202612080001_weekly_cell_assignments.sql)

- Hàm · `public.phase3_save_schedule_cell` L3

**SQL 18** · [`supabase/migrations/202612080002_departments.sql`](supabase/migrations/202612080002_departments.sql)

- Bảng và view · `public.departments` L3, `public.shift_departments` L26
- Hàm · `private.employee_department_active` L37, `public.list_employee_directory_departments` L50, `public.admin_update_employee_record` L67, `public.admin_create_employee_record` L78, `public.phase3_shift_save_with_departments` L91, `private.shift_department_eligible` L117, `private.capture_schedule_department` L128, `public.employee_shift_request_options` L148, `public.employee_shift_request_create` L199
- RLS · `department_catalogue` L16, `department_create` L17, `department_edit` L18, `shift_department_read` L34
- Trigger · `departments_set_updated_at` L20, `employee_department_active` L47, `work_schedule_department` L145

**SQL 19** · [`supabase/migrations/202612090001_supplemental_attendance.sql`](supabase/migrations/202612090001_supplemental_attendance.sql)

- Hàm · `private.validate_supplemental_overlap` L25, `private.guard_supplemental_overlap` L47, `public.employee_supplemental_request_create` L66, `public.employee_request_decide` L151, `public.employee_request_decide` L195
- Trigger · `guard_supplemental_overlap` L63

**SQL 20** · [`supabase/migrations/202612090002_supplemental_schedule_resolution.sql`](supabase/migrations/202612090002_supplemental_schedule_resolution.sql)

- Hàm · `private.guard_supplemental_overlap` L26, `private.supplemental_schedule_candidates` L44, `public.employee_supplemental_request_create` L81, `public.employee_request_decide` L141, `public.employee_supplemental_checkout_options` L184

**SQL 21** · [`supabase/migrations/202612090003_shift_notifications.sql`](supabase/migrations/202612090003_shift_notifications.sql)

- Bảng và view · `public.shift_notification_preferences` L3, `public.shift_notification_events` L19, `private.shift_push_devices` L40, `private.shift_push_deliveries` L49, `private.shift_notification_eligible` L96
- Hàm · `public.shift_push_register` L68, `public.shift_push_revoke` L87, `public.shift_push_claim` L111, `public.shift_push_receipts` L170, `public.shift_push_result` L181, `public.shift_push_prune` L206
- RLS · `own_shift_notification_preferences` L13, `own_shift_notification_events` L37

**SQL 22** · [`supabase/migrations/202612090004_checkout_reminders.sql`](supabase/migrations/202612090004_checkout_reminders.sql)

- Bảng và view · `private.checkout_reminder_candidates` L7
- Hàm · `public.shift_push_claim` L36

**SQL 23** · [`supabase/migrations/202612090005_administrative_attendance.sql`](supabase/migrations/202612090005_administrative_attendance.sql)

- Bảng và view · `public.attendance_corrections` L3, `private.checkout_reminder_candidates` L358
- Hàm · `public.attendance_correction_branch_assignments` L50, `private.correction_regular` L69, `private.correction_period_conflicts` L84, `private.correction_credit_minutes` L112, `private.correction_total` L121, `private.notify_attendance_correction` L135, `public.attendance_correction_apply` L158, `public.attendance_correction_revoke` L276, `private.guard_requests_against_corrections` L320, `private.guard_schedule_against_corrections` L338, `public.shift_push_claim` L367
- RLS · `attendance_corrections_read` L43, `attendance_correction_attachment_read` L45
- Trigger · `guard_requests_against_corrections` L335, `guard_schedule_against_corrections` L354

**SQL 24** · [`supabase/migrations/202612090006_monthly_timesheet_closing.sql`](supabase/migrations/202612090006_monthly_timesheet_closing.sql)

- Bảng và view · `public.timesheet_periods` L3, `public.timesheet_closing_history` L11, `public.timesheet_snapshot_rows` L26, `private.timesheet_zero_credit` L50, `public.timesheet_finalized_rows` L74
- Hàm · `private.timesheet_write_lock` L82, `private.timesheet_assert_open` L87, `private.timesheet_assert_schedule_open` L97, `private.timesheet_guard_write` L102, `private.timesheet_zero_state` L160, `private.timesheet_inputs` L168, `private.timesheet_issues` L219, `public.timesheet_review` L250, `public.timesheet_confirm_zero` L265, `public.timesheet_set_closed` L297
- RLS · `timesheet_snapshot_read` L64, `timesheet_period_read` L66, `timesheet_history_read` L71
- Trigger · `timesheet_guard_schedule` L151, `timesheet_guard_session` L153, `timesheet_guard_request` L155, `timesheet_guard_correction` L157

**SQL 25** · [`supabase/migrations/202612090007_internal_newsfeed.sql`](supabase/migrations/202612090007_internal_newsfeed.sql)

- Bảng và view · `public.internal_announcements` L3, `public.announcement_reads` L34, `public.announcement_history` L41, `public.announcement_notifications` L53
- Hàm · `private.news_manager` L63, `private.news_eligible` L68, `private.news_recipient` L82, `private.news_unused_image` L110, `public.news_save` L130, `public.news_action` L210, `public.news_mark_read` L229, `public.news_unread_count` L238, `public.news_feed` L245, `public.news_readership` L273, `public.news_stale_uploads` L288
- RLS · `internal_announcements_view` L94, `announcement_reads_own` L96, `announcement_history_management` L99, `announcement_notifications_own` L102, `announcement_images_upload` L116, `announcement_images_read` L122, `announcement_images_cleanup` L126

**SQL 26** · [`supabase/migrations/202612100001_same_department_shift_requests.sql`](supabase/migrations/202612100001_same_department_shift_requests.sql)

- Hàm · `private.shift_pair_error` L4, `private.validate_shift_pair` L41, `public.employee_shift_request_options` L64, `public.employee_shift_request_create` L117, `public.employee_request_respond` L194, `private.employee_request_decide` L241

**SQL 27** · [`supabase/migrations/202612110001_group2_account_and_scheduling_hardening.sql`](supabase/migrations/202612110001_group2_account_and_scheduling_hardening.sql)

- Hàm · `public.phase3_branch_actor_labels` L39, `public.phase3_work_schedule_create_checked` L92, `public.phase3_work_schedule_bulk_create_checked` L162
- RLS · `avatars_authenticated_read` L8, `avatars_own_upload` L12, `avatars_own_update` L20, `avatars_own_delete` L31

**SQL 28** · [`supabase/migrations/202612150001_phase4_optional_wifi_ip_attendance.sql`](supabase/migrations/202612150001_phase4_optional_wifi_ip_attendance.sql)

- Hàm · `private.attendance_submit` L6, `biometric_private.attendance_mvp_finish` L220

**SQL 29** · [`supabase/migrations/202612150002_phase4_practical_gps_policy.sql`](supabase/migrations/202612150002_phase4_practical_gps_policy.sql)

- Hàm · `private.attendance_submit` L6, `biometric_private.attendance_mvp_finish` L220

## Phụ lục D. Nguồn kiểm kê và chỉ mục test

Đã quét nội dung 401 tệp văn bản mã nguồn, cấu hình, kiểm thử và tài liệu theo phạm vi bên dưới. Đọc theo luồng và truy vết ký hiệu, không phải kiểm toán thủ công từng dòng. Không kiểm tra secret, tệp .env, dependency cài sẵn, cache, file nhị phân hoặc bản sao lưu. Không kết luận hệ thống live giống hoàn toàn mã SQL trên đĩa.

| Phạm vi | Số tệp |
| --- | --- |
| Gốc | 11 |
| ai-service | 20 |
| app | 35 |
| cloudflare | 4 |
| docs | 20 |
| scripts | 30 |
| src | 169 |
| supabase | 45 |
| tests | 67 |

### Jest cục bộ đã chạy (42)

- [`tests/attendance-export-native.test.ts`](tests/attendance-export-native.test.ts)
- [`tests/attendance-week.test.ts`](tests/attendance-week.test.ts)
- [`tests/auth-state.test.ts`](tests/auth-state.test.ts)
- [`tests/bootstrap-admin.test.ts`](tests/bootstrap-admin.test.ts)
- [`tests/checkout-reminders.test.ts`](tests/checkout-reminders.test.ts)
- [`tests/group2-ux-hardening.test.ts`](tests/group2-ux-hardening.test.ts)
- [`tests/notification-platform-native.test.ts`](tests/notification-platform-native.test.ts)
- [`tests/notification-rules.test.ts`](tests/notification-rules.test.ts)
- [`tests/phase1-rls-runner.test.ts`](tests/phase1-rls-runner.test.ts)
- [`tests/phase2-admin-reset-password.test.ts`](tests/phase2-admin-reset-password.test.ts)
- [`tests/phase2-branch-location.test.ts`](tests/phase2-branch-location.test.ts)
- [`tests/phase2-employee-crud.test.ts`](tests/phase2-employee-crud.test.ts)
- [`tests/phase2-fixture-validation.test.ts`](tests/phase2-fixture-validation.test.ts)
- [`tests/phase2-recovery-lifecycle.test.ts`](tests/phase2-recovery-lifecycle.test.ts)
- [`tests/phase2-rules.test.ts`](tests/phase2-rules.test.ts)
- [`tests/phase2-security-review.test.ts`](tests/phase2-security-review.test.ts)
- [`tests/phase2-ui-actions.test.ts`](tests/phase2-ui-actions.test.ts)
- [`tests/phase3a-scheduling.test.ts`](tests/phase3a-scheduling.test.ts)
- [`tests/phase3b-domain.test.ts`](tests/phase3b-domain.test.ts)
- [`tests/phase3b-schedule-form-render.test.ts`](tests/phase3b-schedule-form-render.test.ts)
- [`tests/phase3b-service.test.ts`](tests/phase3b-service.test.ts)
- [`tests/phase3c-domain.test.ts`](tests/phase3c-domain.test.ts)
- [`tests/phase3c-service.test.ts`](tests/phase3c-service.test.ts)
- [`tests/phase3c-ui.test.ts`](tests/phase3c-ui.test.ts)
- [`tests/phase4-check-in-ui.test.ts`](tests/phase4-check-in-ui.test.ts)
- [`tests/phase4-check-in.test.ts`](tests/phase4-check-in.test.ts)
- [`tests/phase4-enrollment-upload.test.ts`](tests/phase4-enrollment-upload.test.ts)
- [`tests/phase4-face-capture.test.ts`](tests/phase4-face-capture.test.ts)
- [`tests/phase4-face-enrollment-ui.test.ts`](tests/phase4-face-enrollment-ui.test.ts)
- [`tests/phase4-history-ui.test.ts`](tests/phase4-history-ui.test.ts)
- [`tests/phase4-history.test.ts`](tests/phase4-history.test.ts)
- [`tests/phase4-verification.test.ts`](tests/phase4-verification.test.ts)
- [`tests/phase4a.migration.test.ts`](tests/phase4a.migration.test.ts)
- [`tests/phase4b.gps.test.ts`](tests/phase4b.gps.test.ts)
- [`tests/phase4b.location.test.ts`](tests/phase4b.location.test.ts)
- [`tests/phase4b4b.migration.test.ts`](tests/phase4b4b.migration.test.ts)
- [`tests/phase4c.contract.test.ts`](tests/phase4c.contract.test.ts)
- [`tests/phase5-shift-workflow.test.ts`](tests/phase5-shift-workflow.test.ts)
- [`tests/phase5-timesheet.test.ts`](tests/phase5-timesheet.test.ts)
- [`tests/rbac.test.ts`](tests/rbac.test.ts)
- [`tests/shift-reminder-reconciliation.test.ts`](tests/shift-reminder-reconciliation.test.ts)
- [`tests/shift-reminders.test.ts`](tests/shift-reminders.test.ts)

### Tích hợp không chạy (6)

- [`tests/supabase.integration.test.ts`](tests/supabase.integration.test.ts)
- [`tests/supabase.phase2.integration.test.ts`](tests/supabase.phase2.integration.test.ts)
- [`tests/supabase.phase3a.integration.test.ts`](tests/supabase.phase3a.integration.test.ts)
- [`tests/supabase.phase4a.integration.test.ts`](tests/supabase.phase4a.integration.test.ts)
- [`tests/supabase.phase4a.negative.integration.test.ts`](tests/supabase.phase4a.negative.integration.test.ts)
- [`tests/supabase.rls.integration.test.ts`](tests/supabase.rls.integration.test.ts)

### SQL và trình chạy riêng chưa chạy (19)

- [`tests/sql/attendance-corrections.local.sql`](tests/sql/attendance-corrections.local.sql)
- [`tests/sql/attendance-mvp.local.sql`](tests/sql/attendance-mvp.local.sql)
- [`tests/sql/internal-newsfeed.local.sql`](tests/sql/internal-newsfeed.local.sql)
- [`tests/sql/phase45.local.sql`](tests/sql/phase45.local.sql)
- [`tests/sql/phase4a.bootstrap.sql`](tests/sql/phase4a.bootstrap.sql)
- [`tests/sql/phase4a.concurrency.mjs`](tests/sql/phase4a.concurrency.mjs)
- [`tests/sql/phase4a.fail-closed.rollback.sql`](tests/sql/phase4a.fail-closed.rollback.sql)
- [`tests/sql/phase4a.fresh.sql`](tests/sql/phase4a.fresh.sql)
- [`tests/sql/phase4a.local.sql`](tests/sql/phase4a.local.sql)
- [`tests/sql/phase4a.target.sql`](tests/sql/phase4a.target.sql)
- [`tests/sql/phase4b4b.boundary.rollback.sql`](tests/sql/phase4b4b.boundary.rollback.sql)
- [`tests/sql/phase4b4b.hosted.preflight.read-only.sql`](tests/sql/phase4b4b.hosted.preflight.read-only.sql)
- [`tests/sql/phase4b4b.ownership.pg17.rollback.sql`](tests/sql/phase4b4b.ownership.pg17.rollback.sql)
- [`tests/sql/phase4b4b.pg17.prepare.sql`](tests/sql/phase4b4b.pg17.prepare.sql)
- [`tests/sql/phase4b4b.pg17.target.sql`](tests/sql/phase4b4b.pg17.target.sql)
- [`tests/sql/run-attendance-local.mjs`](tests/sql/run-attendance-local.mjs)
- [`tests/sql/shift-notifications.local.sql`](tests/sql/shift-notifications.local.sql)
- [`tests/sql/shift-workflow.local.sql`](tests/sql/shift-workflow.local.sql)
- [`tests/sql/timesheet-closing.local.sql`](tests/sql/timesheet-closing.local.sql)

### AI chưa chạy (7)

- [`ai-service/tests/test_attendance_ingress.py`](ai-service/tests/test_attendance_ingress.py)
- [`ai-service/tests/test_enrollment_api.py`](ai-service/tests/test_enrollment_api.py)
- [`ai-service/tests/test_face_verification_template.py`](ai-service/tests/test_face_verification_template.py)
- [`ai-service/tests/test_health.py`](ai-service/tests/test_health.py)
- [`ai-service/tests/test_liveness.py`](ai-service/tests/test_liveness.py)
- [`ai-service/tests/test_setup_enrollment.py`](ai-service/tests/test_setup_enrollment.py)
- [`ai-service/tests/test_verify.py`](ai-service/tests/test_verify.py)

### Tài liệu và hướng dẫn (24)

- [`AGENTS.md`](AGENTS.md)
- [`FUNCTIONAL_REPORT.md`](FUNCTIONAL_REPORT.md)
- [`README.md`](README.md)
- [`ai-service/README.md`](ai-service/README.md)
- [`cloudflare/attendance-ingress/README.md`](cloudflare/attendance-ingress/README.md)
- [`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md)
- [`docs/PHASE1_ACCEPTANCE.md`](docs/PHASE1_ACCEPTANCE.md)
- [`docs/PHASE2_ACCEPTANCE.md`](docs/PHASE2_ACCEPTANCE.md)
- [`docs/PHASE2_BRANCH_LOCATION_RUNBOOK.md`](docs/PHASE2_BRANCH_LOCATION_RUNBOOK.md)
- [`docs/PHASE2_DESIGN.md`](docs/PHASE2_DESIGN.md)
- [`docs/PHASE2_SECURITY_AUDIT.md`](docs/PHASE2_SECURITY_AUDIT.md)
- [`docs/PHASE2_TEST_REPORT.md`](docs/PHASE2_TEST_REPORT.md)
- [`docs/PHASE3_ACCEPTANCE.md`](docs/PHASE3_ACCEPTANCE.md)
- [`docs/PHASE3_DESIGN.md`](docs/PHASE3_DESIGN.md)
- [`docs/PHASE4C_CONTRACT.md`](docs/PHASE4C_CONTRACT.md)
- [`docs/PHASE4_ACCEPTANCE.md`](docs/PHASE4_ACCEPTANCE.md)
- [`docs/PHASE4_DESIGN.md`](docs/PHASE4_DESIGN.md)
- [`docs/PROGRESS.md`](docs/PROGRESS.md)
- [`docs/PROJECT.md`](docs/PROJECT.md)
- [`docs/PROJECT_DEMO_RUNBOOK.md`](docs/PROJECT_DEMO_RUNBOOK.md)
- [`docs/SHIFT_NOTIFICATIONS.md`](docs/SHIFT_NOTIFICATIONS.md)
- [`docs/SUPABASE.md`](docs/SUPABASE.md)
- [`docs/USER_GUIDE_VI.md`](docs/USER_GUIDE_VI.md)
- [`docs/archive/phase4b3/ingress-probe/README.md`](docs/archive/phase4b3/ingress-probe/README.md)
