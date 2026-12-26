# Smart Allocation

Ứng dụng DEV cho VP of Operations, dùng React, TypeScript strict, Tailwind CSS, React Flow, Python và SQLite. Mỗi kịch bản áp dụng cho một SKU, một kho, một business unit và một dòng nhu cầu đã tổng hợp cho mỗi khách hàng. Màn hình dùng tiếng Anh theo Builder hiện có.

- `/allocation/` mở tổng quan, Workflow và Activity. Chọn tên khách hàng để xem căn cứ và điểm. Chọn khu vực để so với mức cung trước đó.
- `/builder/` mở [Agentic App Builder](../builder/README.md). Workflow của Smart Allocation được định nghĩa trong [definition.json](../allocation/definition.json) và hiển thị trong tab Workflow. Builder mẫu có schema riêng.
- `/hcm/` mở sáu tác vụ HCM.
- [Bản HTML ngoại tuyến](../reports/Smart-Allocation.html) cho phép chuyển giữa bốn kịch bản đã tính sẵn và tải báo cáo của từng kịch bản. Dùng máy chủ để nhập số lượng bất kỳ và ghi quyết định.

## Dòng dữ liệu

| Lớp | Tệp | Hoạt động |
|---|---|---|
| Dữ liệu | allocation/demo.json, connectors.py | Ghép stock, accounts, orders, contracts, sales theo cùng phiên bản. Kiểm tra business unit và ID. |
| Chính sách | allocation/definition.json | Trọng số, mã chính sách, vai trò và mô tả 10 node. |
| Phân bổ | allocation/engine.py | Tính quota tối thiểu, điểm ưu tiên, phân bổ số nguyên, đánh giá thiếu hụt và tổng hợp khu vực. |
| Khuyến nghị | allocation/advisor.py | Kiểm tra hành động và số lượng do mô hình trả về. Dùng kết quả theo quy tắc khi mô hình lỗi hoặc khác chính sách. |
| Kiểm duyệt | allocation/service.py | Phê duyệt hoặc từ chối có ghi chú. SQLite giữ lịch sử. Mỗi quyết định cần phiên bản hiện hành. Activity hiển thị 100 sự kiện gần nhất. |
| Báo cáo | allocation/reports.py | PDF ba trang cho mẫu 12 tài khoản, Excel bốn sheet và PowerPoint ba slide. |
| Giao diện | src/allocation/ | Màn hình vận hành, sơ đồ React Flow, giải thích và lịch sử. |

Định nghĩa chính sách ALLOC-01 ưu tiên cam kết hợp đồng trước. Khi nguồn cung nhỏ hơn tổng cam kết, dùng tỷ lệ theo cam kết, làm tròn xuống và chia các đơn vị lẻ theo phần dư lớn nhất. Kịch bản này cần bổ sung nguồn cung trước khi duyệt. Khi đủ hàng cho cam kết, phân bổ lần lượt theo điểm giảm dần đến khi đủ nhu cầu hoặc hết tồn kho. Điểm bằng nhau được xếp theo ngày giao gần nhất rồi ID. Giữ lượng dư khi vượt nhu cầu.

| Yếu tố | Điểm tối đa | Chuẩn hóa mặc định |
|---|---:|---|
| Chiến lược | 30 | Có hoặc không |
| Doanh thu | 25 | Tuyến tính đến 5 triệu USD |
| SLA | 20 | Độ ưu tiên hợp đồng trên 100 |
| Xác suất chốt | 15 | Phần trăm trên 100 |
| Khẩn cấp | 10 | Giảm tuyến tính từ 100% hôm nay đến 0% sau 30 ngày |

Ngưỡng doanh thu và thời hạn là giả định DEV, có thể chỉnh trong JSON. Trường priorAvailable là kịch bản đối chiếu với cùng nhu cầu. Tỷ lệ khu vực lấy lượng đã phân bổ của vùng chia cho lượng đã cấp toàn bộ. Chênh lệch hiển thị theo điểm phần trăm. Nhu cầu vượt cung được trình bày riêng. Snapshot mẫu có 13.000 đơn vị nhu cầu, 10.000 khả dụng, 6.440 cam kết và 3.000 chưa đáp ứng.

## Runbook

Dùng Node.js 22.12+ hoặc 24, npm, Python 3.12 và Chromium. Từ thư mục gốc, chạy ứng dụng và kiểm thử bằng các lệnh sau trong môi trường Python riêng.

```sh
python3 -m pip install -r requirements-dev.txt
npm ci
npm run build
python3 -m unittest discover -s tests -v
python3 server.py
```

Mở http://127.0.0.1:3000/allocation/. Đặt CHROMIUM trỏ đến trình duyệt nếu đường dẫn khác /usr/bin/chromium. Nếu cổng 3000 đã dùng, đặt PORT khi chạy server. Để phát triển với hot reload, chạy `PORT=3013 python3 server.py` rồi `npm run dev -- --port 5173` trong cửa sổ khác. Để tạo lại HTML và tài liệu từ dữ liệu mẫu, chạy theo thứ tự `python3 -m tools.pack_demo` và `node tools/standalone.mjs`.

### Docker DEV

```sh
RUN_TESTS=1 bash deploy/runbook.sh docker
docker inspect --format '{{.State.Health.Status}}' fusion-studio-dev
```

Runbook đóng gói fusion-studio.tar.gz và khởi chạy fusion-studio-dev trên cổng 3003. Volume fusion-studio-dev-data lưu SQLite. Dùng PORT và CONTAINER_NAME mới để chạy song song khi nâng cấp. Mỗi bản triển khai sử dụng volume tương ứng với tên container. Nếu build trong môi trường hạn chế, có thể dùng pip download để đưa các wheel Python tương thích với Linux và Python 3.12 của container vào thư mục .wheels trước khi chạy runbook.

### Oracle Linux 9 trên OCI Compute

Dùng Bash và SSH từ máy có quyền vào VM. Script cần sudo không mật khẩu, Podman hỗ trợ Quadlet và kết nối từ VM đến registry và PyPI. Gói release có sẵn trong bản ZIP. Để tạo lại gói, chạy `bash deploy/runbook.sh build`.

```sh
bash deploy/oci.sh opc@HOST 22 fusion-studio.tar.gz
ssh -N -L 3010:127.0.0.1:3000 opc@HOST
```

Đặt OCI_SSH_KEY thành đường dẫn khóa cục bộ khi cần. Script tạo dịch vụ fusion-studio.service, lưu trạng thái vào volume, lắng nghe loopback tại VM và kiểm tra trang chính cùng API. Khi nâng cấp thất bại, script khởi động lại image trước nếu có. Truy cập http://127.0.0.1:3010 qua tunnel. Xem nhật ký bằng `sudo journalctl -u fusion-studio.service -n 30`.

## Phân quyền và nguồn dữ liệu

Bản DEV dành cho một người dùng trong môi trường riêng. Server lấy ALLOCATION_ROLE và ALLOCATION_ACTOR từ cấu hình triển khai, mặc định admin và DEV Admin. Viewer đọc và xuất báo cáo. Planner có thể tính lại. Reviewer có thể quyết định. Admin có cả hai quyền. Đây là phân quyền theo tiến trình. Cần tích hợp đăng nhập và ánh xạ danh tính trước khi phục vụ nhiều người dùng. Dùng một ALLOCATION_DB riêng cho từng business unit và nguồn dữ liệu. Cấu hình mới áp dụng khi tính lại hoặc khởi tạo DB. Bản đã lưu giữ dữ liệu gốc cho mục đích kiểm toán.

- Mặc định dùng dữ liệu giả lập. Có thể đặt ALLOCATION_SNAPSHOT thành đường dẫn JSON có các trường snapshotId, businessUnit và data theo mẫu allocation/demo.json.
- ALLOCATION_GATEWAY là URL HTTPS của lớp tích hợp tùy chỉnh. Đặt ALLOCATION_SNAPSHOT_ID và ALLOCATION_TOKEN_FILE trỏ đến tệp được mount từ kho bí mật. Gateway nhận GET /snapshots/{snapshotId}/{binding}, trả về snapshotId, businessUnit và data theo binding. Năm projection phải theo đúng cấu trúc trong demo.json. Việc ánh xạ API Fusion gốc do lớp tích hợp của tenant đảm nhiệm.
- Thiếu tồn kho, hợp đồng, đơn hàng hoặc danh mục khách hàng sẽ dừng tính. Thiếu CX làm hai điểm liên quan về 0 và chặn phê duyệt. Sai phạm vi nguồn dữ liệu sẽ dừng yêu cầu. Tác vụ ghi chỉ áp dụng vào SQLite DEV. Không có lệnh ghi ngược vào Fusion.
- Verify next action dùng chính sách tại chỗ, hoặc gửi các số tổng hợp và cờ thiếu CX tới OCI Generic Chat khi đặt OCI_REGION, OCI_COMPARTMENT_ID và OCI_MODEL_ID. Dùng image build với --build-arg INSTALL_OCI=true và instance principal được cấp quyền phù hợp. Khóa kết quả vào mã hành động và số lượng đã kiểm tra. Chính sách trong JSON được tra cứu trực tiếp. Kết nối Oracle AI Studio, Vault và Vector Search trong tenancy chưa được xác minh.

## Đánh giá mô hình

`python3 -m tools.benchmark` đo engine cục bộ trên 4 kịch bản × 100 vòng và ghi reports/baseline.json. Đây là thời gian xử lý của hàm, tách khỏi mạng, UI, SQLite và tạo tài liệu. Xem [kết quả và giới hạn](../reports/evaluation.md). Có thể chạy sweep trên máy OCI đã cấu hình instance principal, SDK Python, region và compartment.

```sh
python3 -m tools.benchmark --models prices.json --repeats 3
```

prices.json ánh xạ từng model ID hỗ trợ Generic Chat vào object có inputPerMillion và outputPerMillion theo bảng giá USD của tenancy. Dùng null nếu giá chưa biết. Mỗi lần lặp thực hiện 20 yêu cầu có thể tính phí cho mỗi model. Sweep so sánh đúng số liệu, p50, p95, token và chi phí ước tính khi có usage. Công cụ chỉ đề xuất model đạt đủ mọi câu hỏi trong node theo chi phí rồi đến p95. Nếu thiếu giá hoặc kết quả chính xác, lựa chọn để trống. AI units cần lấy từ hệ thống đo lường của tenant.
