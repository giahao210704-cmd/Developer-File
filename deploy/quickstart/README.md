# Fusion Agent Studio · Bản DEV

## Dùng thử ngay

Giải nén toàn bộ gói. Mở **Fusion-Modules.html** bằng Chrome hoặc Edge để dùng bản ngoại tuyến. Bản này chạy các mẫu cục bộ. Hãy dùng Docker để thử API, lưu phiên bản trên máy chủ và xem lịch sử thực thi.

## Khởi động frontend và backend

Máy cần Docker với Compose v2 hỗ trợ `up --wait` và container Linux AMD64. Máy ARM cần bật giả lập AMD64. Bản phát hành đã có image và thư viện chạy ứng dụng.

1. Mở Docker Desktop hoặc khởi động Docker Engine.
2. Trên Windows chạy **start.cmd**. Trên macOS hoặc Linux, mở terminal tại thư mục vừa giải nén và chạy `sh start.sh`.
3. Khi container báo sẵn sàng, mở [AI Agent Studio](http://127.0.0.1:3004/). Chọn **Browse modules** để duyệt 11 phân hệ. Dùng menu ngôn ngữ để chọn **VN**.
4. Mở **Marketplace**, chọn loại **Application** và dùng **Executive Advisor App**. Mở **Preview** để xem dữ liệu mẫu. Để thử quy trình, mở **Workflows → Invoice Inquiry** rồi chọn **Run**.

Ứng dụng chỉ lắng nghe trên máy cục bộ. Nếu cổng 3004 đã được dùng, trên macOS hoặc Linux chạy `STUDIO_PORT=3104 sh start.sh`. Trong Windows Command Prompt, chạy `set STUDIO_PORT=3104` rồi `start.cmd`. Truy cập cổng đã chọn. Trình duyệt lưu bản nháp theo địa chỉ và cổng.

## Vận hành bản DEV

| Thao tác | Lệnh chạy tại thư mục gói |
| --- | --- |
| Xem trạng thái | `docker compose ps` |
| Xem 50 dòng nhật ký gần nhất | `docker compose logs --tail 50 studio` |
| Dừng, giữ dữ liệu | `docker compose stop` |
| Chạy lại | `docker compose start` |

Ứng dụng dùng dữ liệu bán lẻ tổng hợp và logic mô phỏng. SQLite ghi các phiên bản và lịch sử chạy vào volume riêng. Phiên DEV phân tách người dùng theo cookie. Hãy xuất JSON nếu cần bản sao lưu lâu dài. Gói không chứa dữ liệu phiên của máy build, wallet, mật khẩu hay khóa truy cập.

## Các tệp đi kèm

- **Source/** chứa dự án Next.js, TypeScript, Python, kiểm thử và tài liệu để chỉnh sửa trong VS Code.
- [Hướng dẫn phân hệ, phiên bản và ADB](Source/docs/Application-Workspace.md) mô tả cấu hình Oracle. Kết nối ADB thật cần mạng TCPS, gateway, tài khoản, wallet và schema riêng.
- **fusion-studio-linux-amd64.tar.gz** dùng với Docker image load. **Runtime/fusion-studio.tar.gz** là ứng dụng đã biên dịch kèm backend Python để triển khai bằng công cụ riêng.
- **Screens/** chứa ảnh giao diện. **RELEASE.json** ghi phiên bản và kết quả kiểm thử. **SHA256SUMS** chứa mã kiểm tra từng tệp.
