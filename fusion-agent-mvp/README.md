# Fusion Agent MVP · DevOps

Mở biểu tượng robot cạnh **Ask Oracle** để chạy [hội thoại, 6 khối ứng dụng và dịch vụ OCI](RUNTIME.md). Hướng dẫn có hợp đồng API, cách thử trên DEV và cấu hình ADB sau proxy IAM.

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
bash fusion-agent-mvp/cli/install-oracle.sh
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

## Rainbow Deployment trên Cloud DEV

Ba màu có ba thư mục frontend bất biến và ba gateway Node.js. Các gateway có thể dùng cùng image. Chúng dùng chung Studio API và dữ liệu nên phải giữ API, schema và định dạng bản nháp tương thích với mọi phiên bản còn phục vụ. Chuyển màu không hoàn tác thao tác ghi dữ liệu. Phần này dùng Docker Compose trên một máy DEV. Không cần quyền OCI, ADB hay Fusion thật.

Sau khi build hai image ở phần trên, đứng tại gốc dự án. Chuẩn bị ba thư mục dist tĩnh đã kiểm duyệt, khác nhau, theo thứ tự Blue, Green và Violet. Ví dụ bên dưới dùng các đường dẫn trong gói Rainbow. Đặt RAINBOW_DIR ở nơi lưu trữ bền vững ngoài Git, chỉ tài khoản vận hành có quyền ghi. Dùng cùng biến môi trường và cùng project Compose cho mọi lệnh. Khi nâng cấp stack có sẵn, giữ nguyên tên project, volume, cổng và các file override riêng.

```sh
export STUDIO_IMAGE=fusion-studio:dev COMPOSE_PROJECT_NAME=fusion-lab
export BLUE_IMAGE=fusion-node:dev GREEN_IMAGE=fusion-node:dev VIOLET_IMAGE=fusion-node:dev
export COMPOSE_FILE="$PWD/fusion-agent-mvp/compose.yaml:$PWD/fusion-agent-mvp/compose.rainbow.yaml"
export RAINBOW_DIR="$HOME/.local/share/studio-rainbow"
ops=fusion-agent-mvp/ops
# init chỉ chạy lần đầu, thư mục đích phải trống
python3 "$ops/rainbow.py" init builds/blue builds/green builds/violet
docker compose config --quiet
bash "$ops/release.sh" start
python3 "$ops/rainbow.py" check
python3 "$ops/rainbow.py" split 50 30 20
python3 "$ops/verify_rainbow.py"
python3 "$ops/rainbow.py" promote violet
python3 "$ops/rainbow.py" status
```

- NGINX chia **phiên mới** theo tỷ lệ phần trăm nguyên tổng bằng 100. Phiên cũ giữ màu và mã bản dựng trong cookie HttpOnly, SameSite=Lax tối đa 60 phút, không tự gia hạn. Cookie chỉ định tuyến. Vai trò và phạm vi dữ liệu vẫn do API kiểm tra. Chỉ dùng các bản đã duyệt vì người dùng có thể tự chọn một cookie còn hiệu lực.
- Xem **Operations console → Rainbow deployment** trên bản mới. Tỷ lệ là cấu hình cho phiên mới. Màu được tô sáng là phiên hiện tại. Đường dẫn GET /api/devops/deployment chỉ đọc. Các thao tác đổi tuyến yêu cầu quyền Docker trên máy. Tránh dùng lệnh Blue/Green khi đã bật Rainbow.
- Lệnh đổi tuyến khóa thư mục, kiểm tra mã bản dựng và readiness, thay file nguyên tử, chạy nginx -t rồi tải lại. Nếu kiểm thử các tuyến sau khi chuyển thất bại, công cụ khôi phục cấu hình trước. Kiểm tra lịch sử chuyển thành công ở changes.jsonl và log qua docker compose logs edge. Khi khởi động lại, edge đọc lại cấu hình đang lưu.
- **Rút khẩn cấp** bằng `python3 "$ops/rainbow.py" rollback blue`. Các cookie khác mất hiệu lực ở yêu cầu tiếp theo. Tải lại tab để nhận giao diện Blue. Khi thay bình thường, đợi 60 phút từ lúc màu Green về 0%, chạy `python3 "$ops/rainbow.py" retire green`, sau đó `python3 "$ops/rainbow.py" replace green /path/to/approved/dist`. Kiểm tra lại trước khi tăng tỷ lệ. Thao tác này chỉ thay thư mục frontend, giữ nguyên image gateway.
- Prometheus thu thập từng gateway với nhãn track. Truy vấn studio:gateway_rate_by_track và studio:gateway_p95_by_track. Cảnh báo RainbowTrackErrors theo dõi tỷ lệ lỗi trên 2% trong hai phút. CI GitHub và GitLab dùng cùng ephemeral.sh để thử Blue/Green, Rainbow, đổi phiên bản và rollback. CI dùng ba bản sao có tệp đánh dấu khác nhau từ một lần build. Khi triển khai dùng ba bản dựng độc lập.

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

## Application delivery và Oracle CLI

Từ **Applications → New application**, chọn **Exec Command Center** hoặc nhập yêu cầu. Trong **Build chat**, thử “What workflows are experts in finance?”, chọn **Clone Financial Planning** và xem trước khi bấm **Apply changes**. Trình diễn DEV dùng quy tắc cục bộ và dữ liệu bán lẻ tổng hợp. Không đưa bí mật vào prompt hay file đính kèm.

- **Review changes** đối chiếu với bản phát hành, xem các thay đổi và xác nhận trước khi lưu phiên bản. **Version history** giữ tối đa sáu phiên bản cục bộ để phục hồi dưới dạng bản nháp. Xuất JSON để lưu toàn bộ cấu hình. Publish ở đây chỉ cập nhật bộ nhớ trình duyệt, không tạo PR hoặc phát hành vào Fusion.
- **Orchestration** kiểm tra các agent, công cụ, dữ liệu, quyền và workflow liên quan. **Test team** chạy thử trên dữ liệu DEV, không ghi vào hệ thống nghiệp vụ.
- **Oracle CLI → Validate & export .app** gọi gateway Node, dùng CLI chính thức [Oracle Fusion AI Studio](https://github.com/oracle/fusion-ai-studio/tree/e60b14fa19590809bcf15c706d17e9ea1e1a9cba) bản 26D để kiểm tra và xuất ứng dụng nháp. Gateway chỉ nhận cấu hình đã kiểm tra, chạy danh sách lệnh cố định trong thư mục tạm và không chuyển biến bí mật cho tiến trình CLI. Nếu bật STUDIO_ACCESS_TOKEN, cần nhập mã riêng của gateway. Bản HTML độc lập không có gateway.
- Phạm vi xuất gồm tên, tiêu đề phụ, tóm tắt, bố cục 1–2 cột và tối đa 16 vị trí agent với kiểu widget và prompt. Thay mã XX_ bằng agent team có thật của tenant và xác minh quyền, policy, workflow, template trước khi nhập. Tệp .app không chuyển toàn bộ quy trình và quyền của Studio DEV sang Fusion. Chạy validate-app cục bộ không xác nhận quyền và tương thích tenant.

Chạy các lệnh sau tại gốc dự án, trước khi dựng image gateway. Tập lệnh lấy mã Oracle theo commit đã ghim, kiểm tra SHA-256 cho CLI và gói VS Code, giữ tài liệu và giấy phép trong fusion-agent-mvp/oracle. Cần git, tar, unzip và Node. Có thể đặt ORACLE_SOURCE trỏ tới bản clone nội bộ có commit này. VSIX có thể cài qua **Extensions → Install from VSIX** từ thư mục oracle/extensions. FUSION_CLI_PATH chỉ dùng khi quản trị viên muốn thay tệp thực thi của CLI dòng lệnh, không thay được CLI được phép của gateway.

```sh
bash fusion-agent-mvp/cli/install-oracle.sh
node fusion-agent-mvp/cli/studio.mjs oracle version
node --test fusion-agent-mvp/test/oracle.test.mjs
```

## Phân quyền theo vai trò

Mở **Policy → Persona access** để thử một tình huống và xuất payables-access.json. **Security setup** chứa kế hoạch thiết lập Fusion. Cả hai đều là bản nháp trên thiết bị. Không có endpoint nhận chính sách từ người dùng để tự cấp quyền.

| Phạm vi | Điều kiện của backend có proxy xác thực |
| --- | --- |
| Builder | Studio Designer và nhóm Studio cho cấu hình ứng dụng. Quyền theo phân hệ ERP, HCM, CX, SCM và từng loại tài nguyên. Payables Designer cần ERP để kiểm tra quy trình. |
| Run access | Nhóm Payables và một role được bật riêng cho Employee, Manager hoặc Administrator tương ứng với Payables Explorer, Payables Manager, Payables Administrator. Người chỉ chạy được dùng quy trình chuẩn. Duyệt cần thêm Payables Approver. |
| Service account | Đúng subject đã đăng ký, nhóm Payables, Payables Automation, X-Studio-Actor bằng Service và X-Studio-Trigger thuộc REST, Email, Schedule đã cho phép. Schedule cần cả cờ lập lịch và ORA_DR_BATCH_JOB_MANAGER_DUTY trong X-Fusion-Privileges. Bộ kiểm tra quyền không tự khởi chạy lịch hay hộp thư. |
| Giám sát | Mặc định đọc lịch sử phiên riêng. All runs và Payables Monitor cho phép Payables Designer xem tổng số và thời điểm cập nhật của cả nhóm, không lộ nội dung phiên khác. |

Máy chủ Python đọc tệp đã duyệt do quản trị viên gắn chỉ đọc qua STUDIO_ACCESS_POLICY, mặc định control/personas.json. Tệp lỗi hoặc thiếu khi đã cấu hình sẽ chặn truy cập. Read và Update kiểm soát tải và lưu snapshot theo tài nguyên tham chiếu. Delete độc lập, chưa có API xóa tài nguyên Fusion. Bản DEV Compose không có IAM và dùng dữ liệu giả lập. Gateway DEV bỏ các header danh tính từ trình duyệt.

Khi tích hợp, đặt API Python sau proxy SSO tin cậy, khóa truy cập trực tiếp và đặt STUDIO_PROXY_SECRET ở cả hai phía. Proxy phải loại bỏ mọi X-Studio-* và X-Fusion-* từ ngoài, tự xác thực và tạo lại các header Secret, Subject, Teams, Roles, Actor và Trigger thuộc X-Studio-*. Luồng HCM Team Management còn đòi hỏi token ủy quyền của chính người dùng, đối chiếu subject, manager role, đặc quyền và phạm vi. Fusion quyết định quyền trên từng hàng. Không dùng token dịch vụ thay người dùng. Chính sách Payables không điều khiển quyền của toàn bộ tenant.

## Kiểm tra trước khi triển khai trong VCN

Trên chính máy OCI Compute Linux đích, cấp VCN_PRIVATE_IP, VCN_SUBNET dạng CIDR và OCI_VNIC_OCID lấy từ VNIC đã duyệt. Dùng Python 3.10+, iproute2, IMDSv2, Node 22.15+ và Docker Compose v2 cục bộ. Không suy IP riêng từ địa chỉ công cộng. Không đưa thông tin máy thật vào Git.

```sh
python3 fusion-agent-mvp/ops/vcn.py check
# Sau khi duyệt các image và sao lưu volume
python3 fusion-agent-mvp/ops/vcn.py deploy
```

Lệnh check đối chiếu IPv4 riêng RFC1918, subnet, OCID VNIC với IMDSv2 và địa chỉ đang hoạt động trên máy. Deploy lặp lại kiểm tra rồi dùng STUDIO_IMAGE, BLUE_IMAGE và GREEN_IMAGE dạng registry/repository@sha256:<digest> đã được cấp quyền đọc trên máy. Dịch vụ DEV chỉ nghe trên loopback. Dùng đường hầm SSH đã xác thực `ssh -N -L 3010:127.0.0.1:3010 <alias-oci>` qua Bastion hoặc đường mạng đã có. Không mở cổng công cộng, không tự thay đổi NSG, route, DNS, IAM hoặc tạo tài nguyên OCI. Kiểm tra bản sao lưu, phiên bản image và quyền riêng của môi trường trước khi đưa lên production.

## CI, review và triển khai

1. Tách nhánh feat/* hoặc feature/* từ nhánh mặc định. Kho hiện dùng main, các pipeline cũng hỗ trợ master. Viết kiểm thử thất bại trước, hoàn thiện code rồi chạy lại. `npm run format:ops` áp dụng Prettier. CI chạy check, lint, TypeScript, build, thử giao diện Chromium, kiểm tra Terraform, đo coverage và chạy môi trường tạm. Tệp coverage/gateway.json chỉ đo gateway/server.mjs. Line coverage = 100 × số dòng có câu lệnh đã chạy / tổng số dòng có câu lệnh. Branch coverage = 100 × số nhánh đã chạy / tổng số nhánh. Ngưỡng lần lượt 75% và 65%.
2. Tiền tố **NIT** dành cho góp ý nhỏ như tên hoặc bố cục, không chặn hợp nhất. Sai quyền, lộ dữ liệu, lỗi kiểm thử, thiếu migration hoặc rollback là lỗi chặn. Không tự hợp nhất.
3. Sau khi workflow có trên nhánh mặc định, đặt biến GitHub STUDIO_AUTO_DRAFT=true và cho phép Actions tạo PR để bật draft PR sau CI thành công. Job không checkout mã nhánh vào ngữ cảnh có quyền ghi. Cũng có thể chạy `bash fusion-agent-mvp/ops/request.sh plan` rồi dùng github hoặc gitlab để tạo yêu cầu bằng gh/glab trên máy quản trị. Trên GitLab, dùng `git push -o merge_request.create -o merge_request.draft -o merge_request.target=main origin HEAD` để tự mở MR khi đẩy. Dùng runner GitLab riêng biệt mang tag studio-disposable-linux với Node, npm, Terraform 1.12.2, Chromium, Python và Docker. Không cấp bí mật production cho pipeline nhánh.
4. Migration `python -m control.migrate` thêm chỉ mục, chạy lặp lại được. DEV áp dụng trước khởi động. Với ADB, chuẩn bị schema theo control/schema.sql và docs/Jupyter-ADB.md, sao lưu và chạy bằng tài khoản sở hữu schema trong job bảo vệ với WORKFLOW_STORE=adb và STUDIO_ADB_MIGRATE=approved. Job phải có wallet và biến ADB từ kho bí mật. DDL Oracle tự commit. Quay lui ứng dụng vẫn giữ được chỉ mục. Chờ phê duyệt DBA nếu cần bỏ chỉ mục.
5. Hạ tầng trong infra dùng OKE và OCI DNS, yêu cầu sẵn namespace, Metrics Server, Gateway API có listener https, chính sách xác thực, Secret studio-gateway và dịch vụ studio:3000. Không cấp quyền truy cập trực tiếp cổng metrics từ Internet. Cấu hình backend Terraform lưu trạng thái từ xa và khóa trước khi áp dụng. Đặt biến kubeconfig, context, namespace, gateway, host, images.blue và images.green dạng digest. dns mặc định null. Chỉ đặt zone_id và ipv4 cho tên miền đã duyệt. Nhập RRset hiện có vào state trước khi sửa. Chạy terraform init, validate và plan trong thư mục infra. HPA giữ 2–10 pod mỗi màu ở mức CPU mục tiêu 65%. green_percent điều khiển HTTPRoute. Chỉ áp dụng plan đã duyệt sau acceptance, giám sát SLO và đưa trọng số về 0 khi cần quay lui. Không chạy apply trong CI nhánh.

## Tài nguyên Linux và cập nhật cuốn chiếu

Trên Linux có cgroup v2, khởi tạo Rainbow và giữ các biến của phiên vận hành. Thực hiện các lệnh sau từ thư mục gốc. Nếu edge được tạo từ bản cũ, kiểm tra đang gắn đúng tệp rainbow.conf mới, chạy nginx -t và nạp lại trước khi đổi gateway.

```sh
export COMPOSE_FILE="$COMPOSE_FILE:$PWD/fusion-agent-mvp/compose.linux.yaml"
python3 "$ops/linux_metrics.py" inventory
docker compose up -d --no-deps --wait telemetry
docker build -t "fusion-node:dev-$(git rev-parse --short HEAD)" fusion-agent-mvp/gateway
python3 "$ops/rolling.py" "fusion-node:dev-$(git rev-parse --short HEAD)"
export BLUE_IMAGE="fusion-node:dev-$(git rev-parse --short HEAD)"
export GREEN_IMAGE="$BLUE_IMAGE" VIOLET_IMAGE="$BLUE_IMAGE"
python3 "$ops/rainbow.py" check
curl -fsS "http://127.0.0.1:${STUDIO_PORT:-3010}/api/devops/system"
```

Ghi ba biến image mới vào cấu hình của lần khởi động tiếp theo sau khi thành công. Để quay lại, chạy rolling.py với tag cục bộ của bản ổn định trước đó. Không ghi đè tag đã sử dụng. Script cập nhật từng gateway, ưu tiên màu có ít phiên mới nhất. Nó chuyển tạm yêu cầu API sang một gateway đã qua kiểm tra, giữ nguyên cookie và giao diện, chờ worker cũ kết thúc rồi thay container. Lỗi sau khi thay sẽ kích hoạt khôi phục theo thứ tự ngược. Cần ít nhất hai màu được phép phục vụ phiên. Khóa vận hành dùng chung với Rainbow. Nếu mất điện hoặc nhận trạng thái attention, giữ tuyến tạm, kiểm tra image và sức khỏe gateway đích, khôi phục bản cũ, sau đó bỏ drain-active.conf, kiểm tra nginx -t, nạp lại và chạy check. Cập nhật này không thay cơ sở dữ liệu hoặc Studio API dùng chung.

Mở **Monitoring and Evaluation → Infrastructure** hoặc **Operations console → Infrastructure**. CPU được tính theo chênh lệch thời gian xử lý chia cho hạn mức cgroup. RAM loại trừ inactive_file. Đĩa đo hệ thống tệp chứa bản phát hành, phần trống dành cho tài khoản thường có thể thấp hơn tổng trừ đã dùng. Hypervisor và số lượng thiết bị lấy tại thời điểm chạy inventory. Chạy lại khi cấu hình máy thay đổi. Dịch vụ nội bộ lấy mẫu mỗi ba giây, gateway bỏ mẫu quá 15 giây. Không cấp Docker socket hoặc quyền ghi lên máy chủ cho dịch vụ đo. Chỉ dùng trong DEV tin cậy, giới hạn quyền xem trước khi cho truy cập từ mạng ngoài.

Notepad mở và lưu tệp .txt cục bộ. Open Builder mở tab trên trình duyệt hiện tại. Spotify Web là liên kết ngoài, cần quyền mạng riêng và tài khoản của người dùng. Không có điều khiển máy tính từ xa trong HTTP API. Terraform OKE cấu hình RollingUpdate với tối đa một pod bổ sung và yêu cầu đủ replica sẵn sàng khi cập nhật. Triển khai Terraform cần một cụm được cấp quyền riêng.
