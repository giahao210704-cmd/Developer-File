# Fusion Agent MVP · DevOps

Bản DEV có thể chạy hoàn toàn bằng dữ liệu tổng hợp. Mở **Applications → Retail Executive Workspace**. Dùng thẻ ở cạnh trái để mở điều hướng hoặc nút đỏ ở góc dưới bên phải để vào **Operations console**. Trong **Ask Oracle**, chọn **OpenAI · GLM** để mở hội thoại. **Local rules** đọc các chỉ số hiện có. Khi chọn nhà cung cấp, ứng dụng chỉ gọi mô hình sau khi máy chủ đã cấu hình khóa và kiểm tra mã truy cập.

## Kiến trúc

```mermaid
flowchart LR
 U[React] --> N[NGINX]
 N --> B[Node.js Blue]
 N --> G[Node.js Green]
 B & G --> A[Studio API]
 B & G --> L[OpenAI Responses / GLM Chat]
 A --> DB[SQLite DEV / Oracle ADB]
 P[Prometheus] -->|scrape| B & G
 P --> M[Alertmanager]
```

## Chạy trên DEV

Từ gốc repository trên Linux với Docker Compose v2, Node 22.15+ và Python 3.12. Thiết lập Chromium qua biến CHROMIUM nếu đường dẫn khác /usr/bin/chromium.

```sh
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements-dev.txt
RUN_TESTS=1 bash deploy/runbook.sh build
npm run check:ops
npm run test:gateway
export STUDIO_IMAGE=fusion-studio:dev COMPOSE_PROJECT_NAME=fusion-lab
docker build -t "$STUDIO_IMAGE" -f deploy/Containerfile .
docker build -t fusion-node:dev fusion-agent-mvp/gateway
bash fusion-agent-mvp/ops/release.sh start
npm run studio -- status
npm run studio -- accept
```

- Mở http://127.0.0.1:3010. Prometheus nghe tại http://127.0.0.1:19090. Các cổng metrics và Alertmanager của container ở trong mạng Docker. Chỉ sử dụng trên máy DEV tin cậy. Log dạng JSON gắn mã yêu cầu, phân loại đường dẫn, thời gian và trạng thái. Dùng `bash fusion-agent-mvp/ops/release.sh logs` để tập hợp log từ proxy và hai gateway.
- PromQL gồm `studio:throughput`, `studio:p95_seconds`, `studio_http_errors_total`, `studio_model_requests_total`. Kiểm tra Alerts cho tình trạng mất gateway, lỗi mô hình, tỉ lệ lỗi và độ trễ. Receiver dev-inbox chỉ lưu cảnh báo trong Alertmanager, chưa gửi ra ngoài.
- Đặt BLUE_IMAGE và GREEN_IMAGE thành hai tham chiếu image Node đã duyệt, chạy start trước khi đổi tỉ lệ. Cả hai mặc định dùng cùng bản dựng. Dùng `bash fusion-agent-mvp/ops/release.sh canary 10`, `promote`, `rollback` hoặc `stop`. Phân luồng theo request, kiểm tra readiness, chạy acceptance và tự trả về Blue nếu bước chuyển thất bại. Khởi động lại edge đặt lại Blue. API Python và kho dữ liệu dùng chung, cần tương thích với cả hai phiên bản. Lệnh stop giữ volume.
- `bash fusion-agent-mvp/ops/ephemeral.sh` tạo stack cách ly với cổng và volume tạm, bỏ thông tin xác thực thực, thử di chuyển schema, chuyển lưu lượng, kiểm tra scrape rồi thu hồi stack. Chỉ chạy trên runner tạm. Khi runner bị ngắt cưỡng bức, hủy máy runner cùng các volume tạm của nó.

## Điểm kết nối và bí mật

Tệp **gateway/Thiết kế.json** là cấu hình mặc định được tạo trong dự án. Chỉ dùng URL chính thức của từng nhà cung cấp, chặn chuyển hướng và không nhận URL từ trình duyệt. Cung cấp biến qua secret store vào máy chủ, không ghi khóa vào Git, file JSON, localStorage, lệnh CLI hoặc log. Sau khi đổi cấu hình, chạy lại start để tạo lại gateway.

| Biến | Mục đích |
| --- | --- |
| STUDIO_ACCESS_TOKEN | Mã DEV riêng tối thiểu 32 ký tự ngẫu nhiên, độc lập với khóa mô hình. Nhập vào Gateway access token khi dùng mô hình. Giá trị chỉ ở ô nhập cho tới khi đóng bảng. |
| OPENAI_API_KEY, OPENAI_MODEL | OpenAI Responses, mặc định gpt-4.1-mini |
| GLM_API_KEY, GLM_MODEL | Z.ai Chat Completions quốc tế, mặc định glm-4.5-flash |
| STUDIO_SHARE_AGGREGATES | Mặc định tắt. Giá trị true cho phép gửi tổng doanh thu và rủi ro tồn kho toàn mạng khi dùng ngữ cảnh Retail. Chỉ bật với nguồn đã được phép chia sẻ. |
| SUPABASE_URL, SUPABASE_ANON_KEY | Probe tình trạng Auth của dự án |
| GMAIL_ACCESS_TOKEN | Probe hồ sơ OAuth hiện tại |
| PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET | Kiểm tra khả năng cấp token trong Sandbox |

Các probe là công cụ chạy từ máy quản trị. Dùng `npm run studio -- probe openai`, thay openai bằng glm, supabase, gmail, paypal hoặc pubmed. Probe chỉ đọc trạng thái HTTP và bỏ nội dung. PubMed kiểm tra metadata danh mục công khai. Lệnh `npm run studio -- ask glm` đọc prompt từ stdin. Các kết nối ra ngoài có thể phát sinh phí. Không gửi dữ liệu cá nhân hay bí mật. Nội dung trả về hiển thị dưới dạng văn bản. Mô hình không tự thực thi lệnh. Dùng HTTPS, IAM và hạn mức theo danh tính trước khi mở cho nhiều người dùng. Gateway DEV giới hạn 30 yêu cầu mô hình mỗi phút trên từng tiến trình. Cờ enabled chỉ biểu thị đã cấu hình, không xác nhận tài khoản có quyền dùng model.

CLI Node của dự án nằm trong cli/studio.mjs. Nếu tổ chức có bộ CLI Oracle đã xác minh, đặt FUSION_CLI_PATH trỏ tới tệp thực thi tuyệt đối và gọi `npm run studio -- oracle --help`. Gói không chứa phần mềm Oracle cần giấy phép riêng.

## CI, review và triển khai

1. Tách nhánh feat/* hoặc feature/* từ nhánh mặc định. Kho hiện dùng main, các pipeline cũng hỗ trợ master. Viết kiểm thử thất bại trước, hoàn thiện code rồi chạy lại. `npm run format:ops` áp dụng Prettier. CI chạy check, lint, TypeScript, build, thử giao diện Chromium, kiểm tra Terraform, đo coverage và chạy môi trường tạm. Tệp coverage/gateway.json chỉ đo gateway/server.mjs. Line coverage = 100 × số dòng có câu lệnh đã chạy / tổng số dòng có câu lệnh. Branch coverage = 100 × số nhánh đã chạy / tổng số nhánh. Ngưỡng lần lượt 75% và 65%.
2. Tiền tố **NIT** dành cho góp ý nhỏ như tên hoặc bố cục, không chặn hợp nhất. Sai quyền, lộ dữ liệu, lỗi kiểm thử, thiếu migration hoặc rollback là lỗi chặn. Không tự hợp nhất.
3. Sau khi workflow có trên nhánh mặc định, đặt biến GitHub STUDIO_AUTO_DRAFT=true và cho phép Actions tạo PR để bật draft PR sau CI thành công. Job không checkout mã nhánh vào ngữ cảnh có quyền ghi. Cũng có thể chạy `bash fusion-agent-mvp/ops/request.sh plan` rồi dùng github hoặc gitlab để tạo yêu cầu bằng gh/glab trên máy quản trị. Trên GitLab, dùng `git push -o merge_request.create -o merge_request.draft -o merge_request.target=main origin HEAD` để tự mở MR khi đẩy. Dùng runner GitLab riêng biệt mang tag studio-disposable-linux với Node, npm, Terraform 1.12.2, Chromium, Python và Docker. Không cấp bí mật production cho pipeline nhánh.
4. Migration `python -m control.migrate` thêm chỉ mục, chạy lặp lại được. DEV áp dụng trước khởi động. Với ADB, chuẩn bị schema theo control/schema.sql và docs/Jupyter-ADB.md, sao lưu và chạy bằng tài khoản sở hữu schema trong job bảo vệ với WORKFLOW_STORE=adb và STUDIO_ADB_MIGRATE=approved. Job phải có wallet và biến ADB từ kho bí mật. DDL Oracle tự commit. Quay lui ứng dụng vẫn giữ được chỉ mục. Chờ phê duyệt DBA nếu cần bỏ chỉ mục.
5. Hạ tầng trong infra dùng OKE và OCI DNS, yêu cầu sẵn namespace, Metrics Server, Gateway API có listener https, chính sách xác thực, Secret studio-gateway và dịch vụ studio:3000. Không cấp quyền truy cập trực tiếp cổng metrics từ Internet. Cấu hình backend Terraform lưu trạng thái từ xa và khóa trước khi áp dụng. Đặt biến kubeconfig, context, namespace, gateway, host, images.blue và images.green dạng digest. dns mặc định null. Chỉ đặt zone_id và ipv4 cho tên miền đã duyệt. Nhập RRset hiện có vào state trước khi sửa. Chạy terraform init, validate và plan trong thư mục infra. HPA giữ 2–10 pod mỗi màu ở mức CPU mục tiêu 65%. green_percent điều khiển HTTPRoute. Chỉ áp dụng plan đã duyệt sau acceptance, giám sát SLO và đưa trọng số về 0 khi cần quay lui. Không chạy apply trong CI nhánh.
