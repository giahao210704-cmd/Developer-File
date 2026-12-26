# Workspace và phiên bản ứng dụng

## Điều hướng giữa 11 phân hệ

Trên trang chủ, chọn **Browse modules** để tìm theo tên hoặc chức năng. Chọn **Close** để quay lại ô nhập yêu cầu. Trên điện thoại, nút menu ở góc trên mở cùng danh sách điều hướng.

Các trang danh mục giữ tiêu đề, ngôn ngữ và ô tìm kiếm ở phía trên. **Templates & models** mở thư viện ngay trong trang. Marketplace hiển thị trực tiếp thư viện đó. Thanh công cụ dưới màn hình làm việc thao tác với ứng dụng đang mở. Để sửa một bản ghi cụ thể, chọn tên hoặc nút chỉnh sửa trên hàng của bản ghi đó.

| Phân hệ | Đường dẫn | Thao tác chính |
| --- | --- | --- |
| AI Agent Studio | `/` | Tạo từ yêu cầu, chọn ngữ cảnh hoặc duyệt các phân hệ |
| Applications | `/apps/` | Mở ứng dụng, tạo mới, nhập JSON và lưu phiên bản |
| Workflows | `/workflows/` | Chọn quy trình để mở canvas hoặc chọn Agent Teams để sao chép và cấu hình nhóm |
| Resources | `/resources/` | Lọc ERP, SCM, HCM, CX và mở cấu hình của từng agent |
| Connectors | `/connectors/` | Quản lý kết nối và kiểm tra nguồn dữ liệu đang hoạt động |
| Document Templates | `/documents/` | Tạo, sao chép và sửa mẫu trình bày hoặc gửi thông tin |
| Policy | `/policy/` | Tìm nhiệm vụ, vai trò, chính sách và kiểm tra điều kiện triển khai |
| Approvals | `/approvals/` | Xem các bước đã chạy rồi phê duyệt hoặc từ chối yêu cầu trong DEV |
| Credentials | `/credentials/` | Xem tham chiếu xác thực và mở quy trình hoặc mẫu nhóm liên quan |
| Monitoring and Evaluation | `/monitor/` | Chạy đánh giá, tìm lượt thực thi và mở chi tiết từng bước |
| Marketplace | `/marketplace/` | Lọc mẫu theo loại, phân hệ hoặc sản phẩm, chọn model rồi dùng mẫu |

Các đường dẫn trực tiếp tới trình soạn thảo vẫn hoạt động. `/agents/` mở chi tiết agent trong Resources. `/teams/`, `/designer/` và `/actions/` thuộc Workflows. Thay đổi tên Policy ở thanh bên không ảnh hưởng đến trình sửa Policy Models tại `/policies/`.

## Dùng thử trên DEV

1. Vào **Applications → My applications** (`/apps/`). Chọn **Executive Advisor App**, sau đó **Preview** để xem nhân sự, cơ hội bán hàng, vận hành và tài chính. Chọn một hàng để xem chi tiết. Cột phải có Priority Actions và Communications.
2. Từ **New application** (`/generate/`), nhập yêu cầu, chọn một ví dụ hoặc **Start from scratch**. Trong Builder (`/applications/`), kéo agent vào slot. Chọn một thẻ để chỉnh cấu hình và dùng nút chuyển trang trong từng vùng nếu không đủ chỗ. Trên màn hình nhỏ, chuyển giữa các tab. Trang tạo và vùng thiết kế giữ nguyên chiều cao cửa sổ. Tài liệu dài, bảng chi tiết và hộp thoại có thể cuộn bên trong.
3. Mở **Templates & models** ngay tại trang đang làm việc. Lọc theo loại, phân hệ hoặc sản phẩm. Chọn cấu hình model rồi **Use Template** để tạo bản riêng. **Open workflow** mở luồng tương ứng. Oracle Fusion Business Systems, Team Management Agent và Models dùng chung thư viện trên nền trắng.
4. Ở các trang nghiệp vụ, mở biểu tượng ngăn ứng dụng trên thanh công cụ phía dưới. Trong **Templates → New Template**, chọn PowerPoint, PDF, Email hoặc Text. Có thể sửa, xem trước và lưu cấu hình mẫu. Màn hình tạo và Builder có thanh điều khiển riêng.
5. Mở **Application versions → Save version** để lưu một bản trên máy chủ. Mở bản đã lưu để làm việc trên bản sao. Bản nháp tự lưu và thao tác Publish của nguyên mẫu vẫn thuộc trình duyệt. Dùng cùng trình duyệt và phiên DEV để xem lại lịch sử. Bản HTML ngoại tuyến dùng dữ liệu đóng gói và không có kho phiên bản trên máy chủ.

Các lựa chọn GPT-OSS-120B, Gemini và OCI Generative AI lưu cấu hình cho agent. Logic DEV chạy bằng quy tắc và dữ liệu mẫu. Thao tác duyệt, soạn tài liệu và gửi thông báo trong bản này không phát sinh giao dịch Fusion hay gửi thư thật.

## Dữ liệu và phạm vi truy cập

| API | Nguồn | Phạm vi khi bật gateway |
| --- | --- | --- |
| GET /api/fusion/retail?source=Vietnam%20retail%20network | STUDIO_RETAIL_SAMPLE, 6 quận và khu vực, doanh thu tính bằng tỷ VND | Nhóm Studio với Studio Designer hoặc Studio Explorer. Nhóm Payables với Payables Designer hoặc Payables Explorer cũng đọc được mẫu. |
| GET và POST /api/fusion/applications | STUDIO_APPLICATION, một bản JSON bất biến cho mỗi lần lưu | Studio Designer thuộc nhóm Studio. GET với snapshot chỉ trả về bản của đúng chủ sở hữu. |
| /api/fusion/workflows | STUDIO_WORKFLOW_RUN, trạng thái và lịch sử chạy | Nhóm Payables theo [quy tắc Workflow Control](Workflow-Control.md). |

Tên quyền trên là ánh xạ của ứng dụng. Gateway phải xác thực người dùng và thay thế toàn bộ header X-Studio bằng giá trị tin cậy. Định danh chủ sở hữu phiên bản dựa trên subject ổn định của người dùng trong một miền IAM. DEV không có gateway dùng cookie phiên HttpOnly. Chỉ dùng DEV trong mạng riêng với dữ liệu mẫu. Bản lưu gồm toàn bộ định nghĩa ứng dụng và có thể bao gồm dữ liệu xem trước đã nhập. Tránh đưa bí mật hoặc dữ liệu cá nhân vào định nghĩa.

Luồng [Team Management](Identity-Propagation.md) tách riêng quyền truy cập HCM. Bảng dữ liệu mẫu và lựa chọn model không cấp thêm quyền đọc nhân viên. Quyền với worker REST phải do Fusion quyết định.

## Kích hoạt Autonomous AI Database

- Cấu hình [wallet, mạng và gateway](Workflow-Control.md#chuẩn-bị-autonomous-ai-database). Tiến trình dùng `python-oracledb` Thin và hai tệp `tnsnames.ora`, `ewallet.pem` ở ngoài kho mã. Cần DNS và kết nối TCPS tới cổng của alias đã chọn. Wallet xác thực máy khách. Đăng nhập cơ sở dữ liệu còn cần tài khoản và mật khẩu do DBA cấp.
- Nhờ chủ schema áp dụng [control/schema.sql](../control/schema.sql) một lần trong môi trường DEV. Nếu đã có STUDIO_WORKFLOW_RUN và chỉ thiếu hai bảng mới, chạy phần bắt đầu từ dòng chú thích `Existing deployments`. Kiểm tra trước khi chạy để tránh tạo trùng bảng hoặc chèn trùng dữ liệu. Dùng bộ ký tự hỗ trợ tiếng Việt.
- Runtime cần CREATE SESSION, SELECT/INSERT/UPDATE trên STUDIO_WORKFLOW_RUN, SELECT/INSERT trên STUDIO_APPLICATION và SELECT trên STUDIO_RETAIL_SAMPLE. Cấu hình phân giải tên bảng cho runtime nếu dùng schema riêng. Máy chủ không tự tạo bảng trên Oracle.
- Đặt `ADB_USER`, `ADB_PASSWORD`, `ADB_WALLET_PASSWORD` trong kho bí mật. Đặt `ADB_DSN` theo alias, `ADB_WALLET_DIR` theo đường dẫn tuyệt đối. Chạy `python -m control.check` để kiểm tra mTLS và quyền đọc cấu trúc cả ba bảng. Lệnh này không thử ghi.
- Khi triển khai, đặt `STUDIO_PROXY_SECRET` trùng gateway, `WORKFLOW_STORE=adb`, `ADB_WALLET_HOST_DIR` trỏ đến thư mục wallet trên Docker host. Thư mục được gắn chỉ đọc tại /run/adb. Nếu cần khớp chủ thư mục trên Cloud, đặt `STUDIO_UID=1000` sau khi xác nhận UID thực tế. Giá trị mặc định là 65534. Chọn tên container, cổng và volume mới, giữ nguyên dịch vụ DEV trước khi xác minh. Chỉ cho gateway truy cập cổng này.
- Sau khi preflight thành công, chạy `RUN_TESTS=1 bash deploy/runbook.sh docker`. Kiểm tra **Connectors → Autonomous Database → Test connection**, đọc dữ liệu mẫu và lưu rồi mở lại một phiên bản qua gateway. Đối chiếu trường `storage` của API với `adb`. Khi kết nối lỗi, API báo lỗi và không tự chuyển sang SQLite. Dữ liệu SQLite cũ không được tự động chuyển đi.
