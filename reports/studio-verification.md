# Kiểm tra bản DEV của Agentic App Builder

| Hạng mục | Kết quả | Phạm vi |
| --- | --- | --- |
| Runbook | 30/30 kiểm thử đạt | Python unittest, HTTP và Chromium, gồm 9 kiểm thử Studio và 21 kiểm thử Smart Allocation |
| TypeScript strict và Vite | Đạt | Trang Studio, React Flow Builder, Smart Allocation và tài nguyên HCM |
| Docker | Healthy | fusion-studio-dev, cổng 3003, đã kiểm tra trang chính, trạng thái API, Smart Allocation và HCM |
| Build và Preview | Đạt | Kéo thẻ, clone, undo, nhiều trang, chọn module, chặn publish khi thiếu agent, duyệt ưu tiên, sửa nháp và mở lại bản đã xuất bản |
| Template Editor | Đạt | Kiểm tra cấu trúc tệp PPTX, chữ ký PDF, nội dung Text và kịch bản Podcast. Mở nháp Email, không gửi nội dung |
| SSE và kiểm soát dữ liệu | Đạt với dịch vụ giả lập | Giao thức chat/completions, sự kiện start và result, lọc agent lạ, lỗi dữ liệu Fusion, kiểm tra vai trò, vector context và xử lý lỗi |
| Tệp HTML độc lập | Đạt | Nạp tài nguyên nội tuyến và xuất PowerPoint trong Chromium |
| Vercel | Build cục bộ đạt | Kiểm tra dist, Smart Allocation tĩnh và import handler Python. Chưa triển khai lên Vercel |
| Terraform | Đọc được cú pháp HCL | Chưa chạy validate với nhà cung cấp, plan hay apply |
| Dịch vụ thực | Chưa kết nối | Mô hình, Fusion, OCI Vector Search, IAM proxy và Sentry thiếu cấu hình. Chưa đo chất lượng, latency hoặc AI units trên LLM thật |

Bộ dữ liệu mẫu của Executive Command Center có nhu cầu 112 nghìn đơn vị, công suất 90 nghìn, thiếu 22 nghìn. Pipeline là 120 triệu USD. Nhân sự sẵn sàng ở mức 92%. Doanh thu kỳ cuối là 81 triệu USD so với kế hoạch 75 triệu, cao hơn 8%.

Các lệnh tái kiểm tra nằm trong [runbook](../README.md). Không dùng số liệu mẫu để phê duyệt nghiệp vụ thực.
