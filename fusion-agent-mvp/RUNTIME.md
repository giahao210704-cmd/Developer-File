# Vận hành agent trong ứng dụng Fusion

Mở **Applications → Retail Executive Workspace → biểu tượng robot cạnh Ask Oracle**. Có thể mở cùng hộp thoại từ App framework, Playground và Operations console. Chọn vị trí agent trước khi chọn tác vụ. Đổi vị trí, công cụ, API hay mô hình sẽ tách lịch sử để tránh lẫn dữ liệu.

```mermaid
flowchart LR
  App[React · Agent runtime] --> Edge[Gateway Node]
  Edge --> State[Responses · Bộ nhớ phiên]
  Edge --> Chat[Chat Completions · Lịch sử do client gửi]
  State & Chat --> Tools[Công cụ được phép]
  Tools --> Retail[Studio API · Kiểm tra quyền và phiên bản]
  Retail --> SQLite[(SQLite DEV)]
  Retail --> ADB[(Autonomous Database · mTLS)]
  Edge --> Models[OpenAI hoặc GLM]
  Edge --> Private[Python · OCI SDK]
  Private --> Services[Language · Speech · Vision · Document]
  App --> Review[Kiểm tra bản nháp và thử workflow]
  Review --> Draft[Oracle AI Agent Studio CLI · DRAFT]
```

| Khối | Dữ liệu và hành vi |
|---|---|
| Ask Oracle | Nhận câu hỏi theo locale, hiển thị số liệu, công cụ và nguồn |
| Executive Summary | Tổng hợp rủi ro và bước tiếp theo từ dữ liệu của ứng dụng |
| Agent slots | Giới hạn danh sách theo vai trò và cấu hình, hiển thị agent chính và thành viên |
| Widgets | Dùng renderer và loại widget của vị trí đã chọn |
| Actions | Mở luồng thử nghiệm theo cấu hình ứng dụng. Bước có tác động cần được phê duyệt |
| Communications | Mở nội dung đề xuất trong màn hình duyệt. Không gửi thư tự động |

Thẻ **API trace** hiển thị endpoint, ID, công cụ và số token nếu nhà cung cấp trả về. Giao diện hỗ trợ tiếng Việt, Anh, Nhật và Ả Rập. **Local rules** chỉ tính toán và truy xuất bằng quy tắc. Tính năng này không cần kết nối mô hình.

## Chạy DEV

Nếu dùng gói ZIP có sẵn `dist/` và `fusion-agent-mvp/gateway/vendor/`, giải nén rồi chạy từ thư mục gốc với Docker Compose v2. Lần đầu cần Internet để tải image nền và thư viện Python. Bản này chỉ mở cổng loopback, dùng dữ liệu tổng hợp, không nhận khóa từ máy chủ.

```sh
docker compose -f fusion-agent-mvp/compose.runtime.yaml up -d --build --wait
```

Mở [Applications](http://127.0.0.1:3012/applications/). Để dừng và giữ dữ liệu, chạy `docker compose -f fusion-agent-mvp/compose.runtime.yaml stop`.

## Chạy với NGINX và hai gateway

Chạy từ gốc repo sau khi cài các phụ thuộc theo [README](README.md). Dùng một tên dự án Compose riêng để tách dữ liệu. Giữ các biến bí mật và cấu hình đám mây trống khi thử với dữ liệu tổng hợp.

```sh
npm run build
bash fusion-agent-mvp/cli/install-oracle.sh
docker build -f deploy/Containerfile -t fusion-studio:runtime .
docker build -t fusion-node:runtime fusion-agent-mvp/gateway
export STUDIO_IMAGE=fusion-studio:runtime BLUE_IMAGE=fusion-node:runtime GREEN_IMAGE=fusion-node:runtime
export STUDIO_LOCAL_RUNTIME=1 STUDIO_PORT=3012 COMPOSE_PROJECT_NAME=studio-runtime
export COMPOSE_FILE=fusion-agent-mvp/compose.yaml
docker compose up -d --wait studio blue green edge
curl -fsS http://127.0.0.1:3012/api/devops/capabilities
```

Mở `http://127.0.0.1:3012/applications/`. Bản tĩnh và lệnh `python server.py` riêng chỉ có một phần của ứng dụng. Hai API hội thoại đi qua Node.

## Hợp đồng HTTP

Gateway cung cấp tập con của API Responses và Chat Completions. Dùng JSON, tối đa 64.000 byte cho hội thoại. Chỉ nhận vai trò user và assistant. Không chấp nhận chỉ dẫn hệ thống, URL, lệnh shell hoặc SQL từ trình duyệt. Trên môi trường bảo vệ, gửi mã gateway qua Authorization Bearer. Không dùng API key của mô hình cho trình duyệt.

```sh
base=http://127.0.0.1:3012
curl -fsS "$base/v1/responses" -H 'Content-Type: application/json' \
  -d '{"input":"Tồn kho","locale":"vi-VN","agent":"Inventory","block":"widgets","tools":["retail_metrics"]}'
curl -fsS "$base/v1/chat/completions" -H 'Content-Type: application/json' \
  -d '{"messages":[{"role":"user","content":"125 * 48"}],"tools":["calculate"]}'
```

- **Responses** nhận `input` và `previous_response_id`. Giữ cookie `studio_runtime` hoặc dùng cùng UUID trong `X-Studio-Session`. Bộ nhớ trong từng tiến trình giữ tối đa 100 phản hồi, 16 tin nhắn mỗi phản hồi và hiệu lực 15 phút. `store:false` tắt lưu. Mô hình OpenAI nhận `store:false`. Chọn định tuyến cố định theo phiên nếu có nhiều bản sao. Khởi động lại gateway có thể trả 404, khi đó mở cuộc trò chuyện mới.
- **Chat Completions** nhận `messages`, không lưu lịch sử trên gateway. Trình duyệt gửi tối đa 6 lượt trước và giảm theo dung lượng. Dùng `model` trùng tên được bật trong capabilities. Với GLM, cả hai chế độ đều dùng Chat Completions ở phía nhà cung cấp.
- **Công cụ** gồm `retail_metrics` gọi API chỉ đọc, `file_search` tìm tối đa ba dòng phù hợp trong `document` văn bản UTF-8, `calculate` chỉ nhận hai số và một phép tính. Không chạy mã do LLM sinh. Với kết nối từ xa, nội dung chat và kết quả công cụ được chuyển tới nhà cung cấp đã chọn. Chỉ chia sẻ số liệu tổng hợp khi bật `STUDIO_SHARE_AGGREGATES=true`. Gateway giới hạn bốn vòng mô hình, không lặp công cụ trong cùng lượt. Giới hạn 30 yêu cầu mỗi phút trên một gateway.
- **MCP** chỉ dùng trên OpenAI Responses. Cấu hình `STUDIO_MCP_URL` HTTPS và `STUDIO_MCP_READ_TOOL` cho một hàm đã kiểm tra chỉ đọc. OpenAI gọi công cụ đó tự động khi người dùng chọn MCP. Không đặt thông tin xác thực trong URL.
- **Dữ liệu** dùng `source` và `revision` lấy từ `GET /api/fusion/retail?source=Vietnam%20retail%20network`. Phiên bản thay đổi trả 409. Quyền trên dữ liệu do máy chủ kiểm tra. Tên agent, app hoặc block không cấp quyền.
- **Khóa** đặt `STUDIO_ACCESS_TOKEN` ít nhất 32 ký tự, `OPENAI_API_KEY` hoặc `GLM_API_KEY`, tùy chọn `OPENAI_MODEL` hoặc `GLM_MODEL` trong kho bí mật máy chủ. Tắt `STUDIO_LOCAL_RUNTIME` khi dùng dữ liệu thật. Dùng HTTPS, IAM, giới hạn truy cập mạng và khóa riêng cho từng dịch vụ.

## Dịch vụ OCI

Đóng gói Python với `docker build --build-arg INSTALL_OCI=true -f deploy/Containerfile -t fusion-studio:oci .` và trỏ STUDIO_IMAGE tới image đó. Trên Compute, cấu hình instance principal có quyền tối thiểu trong compartment, đặt `OCI_REGION`, `OCI_AI_COMPARTMENT_ID`, mã gateway và một `STUDIO_OCI_SECRET` riêng dài ít nhất 32 ký tự trên Node và Python. Chỉ bật tên thao tác trong `STUDIO_OCI_OPERATIONS`, cách nhau bằng dấu phẩy. Danh sách capabilities thể hiện cấu hình cho phép, chưa xác nhận hạn mức hay quyền IAM.

Gửi `POST /api/devops/oci` với JSON như `{"operation":"translation","text":"Hello","target":"vi"}`. Endpoint nội bộ `/internal/oci` chỉ dành cho gateway. Không mở cổng 3000 ra Internet.

| Nhóm | Tên thao tác | Đầu vào và giới hạn |
|---|---|---|
| Language | language_detection, sentiment_analysis, key_phrase_extraction, named_entity_recognition, text_classification, translation, custom_model, health_nlp, pii_phi_detection | text tối đa 5.000 ký tự. Chọn target khi dịch. Custom classifier cần OCI_CLASSIFIER_ENDPOINT |
| Speech | live_transcribe, profanity_filter | Live nhận mic qua HTTPS hoặc localhost, WebSocket OCI với token ngắn hạn tối đa hai phút cho mỗi lần thu. Lọc ngôn từ là job che từ riêng cho WAV, MP3, M4A, FLAC |
| Vision | image_analysis, video_analysis | Ảnh PNG/JPEG dạng file base64 tối đa 3 MB trước mã hóa. Video MP4/MOV qua job |
| Document Understanding | text_extraction, table_extraction, key_value_extraction, document_classification | PDF, PNG hoặc JPEG dạng file base64 tối đa 3 MB |

Job bất đồng bộ nhận `object` là tên tệp trong `studio-input/` ở bucket đã duyệt. Cấu hình `OCI_STORAGE_NAMESPACE`, `OCI_MEDIA_BUCKET`, `OCI_RESULT_BUCKET`. Kết quả trả ID job, trạng thái ban đầu và tiền tố lưu trữ. Kiểm tra hoàn tất trong OCI. Phân quyền riêng cho các bucket theo nhóm. Ngôn ngữ, miền hỗ trợ, chi phí và giới hạn phụ thuộc dịch vụ OCI. Không thử bằng dữ liệu sức khỏe thật. Kết quả PII/PHI chỉ chứa loại, điểm và vị trí. Tắt chuyển nhanh Health NLP và PII/PHI sang chat.

## Autonomous Database và Oracle CLI

Dùng [quy trình tạo bảng và đồng bộ dữ liệu](../docs/Jupyter-ADB.md). Đưa wallet ngoài repo, chỉ đọc được bởi UID của dịch vụ. Cần `tnsnames.ora`, `ewallet.pem`, `ADB_DSN` là TNS alias TCPS, `ADB_WALLET_DIR`, `ADB_USER`, `ADB_PASSWORD`, `ADB_WALLET_PASSWORD`, `STUDIO_ACCESS_TOKEN` và `STUDIO_PROXY_SECRET` riêng dài ít nhất 32 ký tự. Đặt `STUDIO_RETAIL_SOURCE=jupyter` nếu đã nhập dữ liệu tổng hợp theo phiên bản. Proxy IAM phải xác thực người dùng, loại bỏ header do client tự gửi và đặt lại danh tính, vai trò, nhóm, actor và trigger như [hướng dẫn](README.md). Dùng một deployment riêng với ingress IAM trỏ vào loopback cổng 3011.

```sh
export COMPOSE_PROJECT_NAME=studio-adb
export COMPOSE_FILE=fusion-agent-mvp/compose.yaml:fusion-agent-mvp/compose.adb.yaml
docker compose config --quiet
docker compose run --rm --no-deps studio python -m control.check
docker compose up -d --wait studio blue
```

Compose kiểm tra kết nối và bảng trước khi chạy Python, không chuyển sang SQLite khi ADB lỗi. Kiểm tra này chỉ đọc. CLI Oracle có nhiệm vụ tạo bản DRAFT từ cấu hình đã kiểm tra qua `/api/devops/oracle`. Truy cập ADB đi qua python-oracledb. Lịch sử hội thoại tạm không ghi vào bảng nghiệp vụ.

## Kiểm thử

```sh
npm run lint
npm run typecheck
npm run check:ops
npm run test:gateway
node --test fusion-agent-mvp/test/oracle.test.mjs
python -m unittest discover -s tests
```

Cài thêm `oci==2.195.1` trong môi trường kiểm thử để chạy cả kiểm tra kiểu yêu cầu cho 17 thao tác. Bộ kiểm thử sử dụng SDK ngoại tuyến, máy chủ thử cho mô hình và dữ liệu tổng hợp. Kiểm tra kết nối dịch vụ thật riêng trên tenant được cấp quyền.
