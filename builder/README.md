# Agentic App Builder cho Oracle Fusion Applications

Giao diện React + TypeScript strict, Tailwind CSS và React Flow. Đường dẫn `/builder/` mở Invoice Approval với các nhánh lấy hóa đơn và tra chính sách cùng đi vào bước phê duyệt. Thư viện HCM trước đây ở `/hcm/`. Giao diện Builder dùng nhãn tiếng Anh theo đặc tả.

| Thành phần | Vai trò |
| --- | --- |
| Library · 260 px | Tìm kiếm và lọc agent theo ERP, SCM, HCM, CX. Bấm New Agent để tạo workflow trống. Các skill dùng chung cho mọi module. |
| Canvas · linh hoạt | Kéo skill vào canvas hoặc nhấp để thêm. Nối cổng dưới của node nguồn vào cổng trên của node đích. Chọn node để sửa binding. |
| Inspector · 380 px | Prompt & System cấu hình model và prompt. Tool Binding đặt nhãn, endpoint hoặc người duyệt. Guardrails kiểm soát phê duyệt và che email. Test Runner nhận JSON mẫu. |
| Validate Schema | Kiểm tra trigger, kết nối, chu trình, cấu hình và điều kiện phê duyệt. |
| Simulate Run | Duyệt đồ thị theo thứ tự phụ thuộc, chờ quyết định tại HITL. Reject dừng mô phỏng. Approve cho chạy các bước phụ thuộc. |
| Export Manifest | JSON và YAML mô tả cùng một workflow theo schema nội bộ phiên bản 1. Tệp gồm cấu hình và tọa độ, bỏ dữ liệu chạy thử. |
| Lưu trữ | Trình duyệt tự lưu theo origin. Cả DEV, STAGE và PROD là nhãn môi trường của manifest. Đổi nhãn giữ cùng workflow. |

Mô phỏng chạy cục bộ. REST, vector index và Writeback dùng dữ liệu mẫu. Model, nhiệt độ và system prompt được xuất vào manifest. Test Runner thay biến trong user prompt và hiển thị các bước mô phỏng. Endpoint minh họa cần ánh xạ lại theo tenant khi tích hợp thực tế. Trên màn hình hẹp, các nút hai bên canvas mở ngăn Library và Inspector.

## HCM và OCI Generative AI

Thư viện HCM có sáu tác vụ về đánh giá, tuyển dụng, mục tiêu, phúc lợi và ca trực. Bản mặc định chạy mẫu, API trạng thái trả `{"ai":false}`. Để dùng Generic Chat trên trang HCM, build image với `--build-arg INSTALL_OCI=true`, cấu hình instance principal có quyền dùng Generative AI, và đặt OCI_MODEL_ID, OCI_COMPARTMENT_ID, OCI_REGION qua Environment trong mục [Container] của Quadlet. Tải lại systemd và khởi động lại dịch vụ. Phần tích hợp này chỉ áp dụng cho /hcm/.

## Phím tắt

`/` tìm kiếm, `Alt+N` tạo agent, `Ctrl+S` kiểm tra schema, `Ctrl+Enter` mô phỏng, `Ctrl+Z` hoàn tác, `Ctrl+Shift+Z` làm lại, `Delete` xóa lựa chọn, `0` căn vừa canvas và `Esc` thoát chế độ tập trung.
