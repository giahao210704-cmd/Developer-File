# Workflow Control và Payables Agent

Bản DEV chạy trong dự án Developer-File, dùng chung kho ứng dụng, chỉnh sửa, Undo/Redo, Ask Oracle, kiểm tra Zod, nhập và xuất JSON với Builder. Thiết kế độc lập dựa trên mô tả và ảnh tham chiếu 26C. Chưa xác nhận tương thích với manifest hoặc hệ thống quyền của tenant Oracle.

## Thử từ trang chủ

1. Ở `/`, đổi **Applications** trong ô Ask Oracle sang **Workflows**, chọn **Invoice inquiry** rồi gửi. Thêm cụm “human approval” hoặc “phê duyệt” để chèn một bước duyệt trước khi gọi chuyên viên. Trang **Workflows** cũng có thể mở trực tiếp qua `/workflows/` trong ứng dụng hiện tại.
2. Bấm node **Classify request**. Bật **Breakpoint** và chạy **Run**. Kiểm tra ba bước đầu, sau đó bấm **Step** để chạy bước thứ tư và **Continue** để đi tới câu trả lời. Mở **Context** trong từng kết quả. Tắt breakpoint sau khi thử nghiệm. **Run history** dùng để xem lại hoặc tiếp tục phiên tạm dừng.
3. Đặt **Mock output** trên **Payables specialist**, chạy lại và xem trường Mock trong Debugger. Xóa giá trị để về dữ liệu mẫu. Dùng **Validate** sau khi thay đổi nhánh. Nút **Save** gắn quy trình vào ứng dụng. Dữ liệu nháp lưu tự động trong trình duyệt.
4. Vào **Applications** hoặc **Preview**, chọn **Payables Agent** trong danh sách phạm vi của Ask Oracle. Thử “Hóa đơn INV-1024 đã thanh toán chưa?”. Với giao diện tĩnh độc lập, chạy duyệt và tiếp tục ngay trong Debugger. Lịch sử phía máy chủ, quản lý phê duyệt giữa các trang và ADB cần bản Python.
5. Mở **Monitoring and Evaluation → Evaluate workflow** để chạy lại sáu ca kiểm thử. Thiết kế có breakpoint hoặc phê duyệt có thể hiển thị Review vì cần thao tác thủ công. **Approvals** hiển thị các lần chạy đang chờ duyệt trong lịch sử phiên.
6. Có thể nhập [cấu hình mẫu](../reports/Payables-Invoice-Inquiry.json) qua **My applications → Import application**.

## Ánh xạ nghiệp vụ

| Bước chính | Chức năng | Kiểm soát |
| --- | --- | --- |
| Set Variable | Lưu câu hỏi vào ngữ cảnh | Tối đa 1.000 ký tự |
| Code | Trích xuất mã INV và 4 chữ số | Hàm định sẵn, không chạy mã từ người dùng |
| Switch | Kiểm tra có đúng một mã | Sai thì Return yêu cầu bổ sung |
| LLM | Mô phỏng phân loại theo từ khóa | Không gọi mô hình thật |
| If Condition | Kiểm tra ý định và chính sách đọc | Yêu cầu thanh toán theo từ khóa bị từ chối |
| Workflow | Tra cứu chuyên viên công nợ | Tự kiểm tra lại mã và ý định tại điểm đọc |
| Code | Định dạng dữ liệu đã truy xuất | Không tự tạo số liệu nếu thiếu bản ghi |
| Return | Trả lời bằng dữ liệu mẫu | Kết thúc lần chạy |

Có tám bước trên nhánh hợp lệ, hai node Return bổ sung xử lý ngoại lệ. Danh mục `data/workflow.json` có 25 loại node. DEV hỗ trợ thực thi có điều kiện, tạm dừng, tính toán theo hàm định trước, kiểm thử, duyệt và tra cứu mẫu. Các node mô hình, RAG, xử lý tài liệu, vòng lặp, song song, tham chiếu và công cụ bên ngoài dùng quy tắc mô phỏng giới hạn. Wait chờ thao tác tiếp tục. Không gửi email, ghi vector, gọi hệ thống ngoài hoặc chuyển tiền. Chỉ dùng dữ liệu mẫu cho đầu vào và kết quả ghi đè.

| Cấu phần | Mã nguồn | Dữ liệu |
| --- | --- | --- |
| Trang chủ và điều hướng | fusion/Home.tsx, Navigation.tsx, Backdrop.tsx, redwood.css | Tên hiển thị và lịch sử mở gần đây ở localStorage |
| Tạo ứng dụng | fusion/Generate.tsx, generation_api.py | SSE qua POST /api/fusion/generate. Từ khóa và mẫu cấu hình, kiểm tra lại trước khi đưa vào Builder |
| Canvas và Inspector | fusion/Designer.tsx, control.ts, designer.css | React Flow, cổng True/False, trình kiểm tra đồ thị, app.control |
| Xử lý yêu cầu | server.py, control/http.py, engine.py | GET /api/fusion/workflows lấy tối đa 12 lần chạy gần nhất, POST kiểm tra, chạy hoặc tiếp tục |
| Lưu phiên | control/storage.py | run_id, định danh phiên đã băm, revision, JSON chứa graph, câu hỏi, kết quả và trace |
| Quản trị | fusion/OperatingModel.tsx | Checklist DEV và kế hoạch phân quyền cục bộ, tách biệt cấu hình IAM |

Cookie HttpOnly SameSite Strict hết hạn sau 8 giờ. Session không thay thế đăng nhập doanh nghiệp. Mỗi lần tiếp tục kiểm tra phiên và revision để ngăn ghi đè trạng thái mới. Bản ghi thử nghiệm không tự xóa khi cookie hết hạn. Cần quy định lưu giữ và dọn dữ liệu của tổ chức trước khi sử dụng ngoài DEV.

## Chuẩn bị Autonomous AI Database

Mặc định `WORKFLOW_STORE=sqlite` lưu các phiên vào `/data/studio-runs.sqlite3` trong Docker. Xem **Connectors → Autonomous Database → Test connection** để kiểm tra kho đang hoạt động. ADB lưu trạng thái điều phối, lịch sử, phiên bản ứng dụng và dữ liệu bán lẻ mẫu. Xem [hướng dẫn nâng cấp schema và quyền theo bảng](Application-Workspace.md#kích-hoạt-autonomous-ai-database). Dữ liệu hóa đơn vẫn là mẫu tách biệt.

1. Dùng schema dành cho dịch vụ. Kiểm tra [DDL](../control/schema.sql) trước khi chạy một lần trên ADB. Tài khoản ứng dụng cần CREATE SESSION, SELECT, INSERT và UPDATE trên STUDIO_WORKFLOW_RUN, SELECT và INSERT trên STUDIO_APPLICATION, SELECT trên STUDIO_RETAIL_SAMPLE. Nếu dùng tài khoản runtime riêng, DBA cần cấu hình synonym hoặc phân giải schema phù hợp. Tránh quyền DDL cho runtime.
2. Dùng `python-oracledb` trong requirements.txt, bí danh từ tnsnames.ora và wallet mTLS chứa ewallet.pem. Gắn thư mục wallet chỉ đọc cho UID của dịch vụ trong container (mặc định 65534, có thể đặt STUDIO_UID khi build). Đặt biến trong kho bí mật máy chủ, không đưa vào Git, prompt hoặc manifest.
3. Cấu hình năm biến `ADB_USER`, `ADB_PASSWORD`, `ADB_DSN`, `ADB_WALLET_PASSWORD` và `ADB_WALLET_DIR` trong môi trường của tiến trình. Lệnh `python -m control.check` kiểm tra bí danh TNS, buộc dùng TCPS và đối chiếu danh tính máy chủ. Lệnh kiểm tra cấu trúc bằng SELECT không trả dữ liệu. Lệnh này không tạo bảng hay kiểm tra ghi. Khi triển khai, cần thêm `STUDIO_PROXY_SECRET` để xác thực gateway.
4. Sau khi xác minh máy chủ, đặt `WORKFLOW_STORE=adb`. Khi chạy runbook Docker, đặt `STUDIO_ENV_FILE` tới tệp ngoài repo và `ADB_WALLET_HOST_DIR` tới thư mục wallet trên Docker host. Runbook đưa wallet vào /run/adb. Cho phép mạng tới dịch vụ ADB đã chọn. Lỗi ADB chặn thao tác. Dữ liệu SQLite cũ không tự di chuyển sang ADB.
5. Đặt dịch vụ sau HTTPS proxy xác thực. Chặn truy cập trực tiếp origin. Proxy xóa rồi gán lại X-Studio-Secret, X-Studio-Subject, X-Studio-Roles, X-Studio-Teams từ nguồn tin cậy. Khi dùng ADB, API từ chối nếu thiếu proxy secret. Vai trò ứng dụng mẫu Payables Explorer chỉ chạy nguyên mẫu, Payables Designer với phạm vi ERP kiểm tra cấu hình, cần thêm vai trò chạy để thực thi. Xem [phân quyền theo vai trò](../fusion-agent-mvp/README.md) để cấu hình riêng tài khoản dịch vụ, lịch chạy và giám sát. Cả hai đều cần nhóm Payables. Duyệt cần thêm Payables Approver và đúng phiên sở hữu. Đây là mô phỏng duyệt trong một phiên, chưa hỗ trợ tách người lập và người duyệt giữa hai tài khoản.

### Kết nối từ Cloud DEV

- Cấu hình biến trực tiếp cho tiến trình Python. Giá trị `ADB_DSN` là tên alias từ `tnsnames.ora`. Đặt thư mục wallet trong vùng bảo mật ngoài Git. Tệp `tnsnames.ora` và `ewallet.pem` phải đọc được bởi tiến trình chạy Studio. Mount thư mục ở chế độ chỉ đọc. Không đưa tệp wallet vào gói phát hành hoặc ảnh Docker.
- Cho phép kết nối mạng **TCPS** đến đúng máy chủ và cổng ghi trong TNS. Với private endpoint, dùng mạng riêng có định tuyến tới ADB. Danh sách cho phép HTTP của trình duyệt không xác nhận kết nối Oracle Net. Nếu Cloud DEV chỉ có HTTP proxy, sử dụng máy tính toán OCI trong VCN được cấp quyền.
- Trong cài đặt Cloud, áp dụng cấu hình cho phiên đang chạy. Lưu và phát hành cấu hình để dùng lại. Kiểm tra `python -m control.check` trong chính môi trường triển khai. Mã thoát 2 báo thiếu cấu hình. Mã 1 báo bước kết nối mTLS hoặc kiểm tra bảng gặp lỗi.
- Đặt `WORKFLOW_STORE=adb` và thiết lập `STUDIO_PROXY_SECRET` riêng cho proxy sau khi xác minh. `bash deploy/runbook.sh docker` có thể dùng các biến này trực tiếp. Nếu dùng tệp môi trường, cung cấp `STUDIO_ENV_FILE` và `ADB_WALLET_HOST_DIR`. Chỉ chạy sau gateway bảo mật. Tách container thử nghiệm khỏi bản đang chạy bằng `CONTAINER_NAME`, `PORT` và volume riêng.
- Máy chủ kiểm tra kho được cấu hình trước khi lắng nghe. Khi chỉ có một phần cấu hình ADB, máy chủ dừng khởi động. Bản DEV SQLite thuần túy vẫn hoạt động nếu không có biến ADB.

### Triển khai từ máy Oracle Linux trên OCI

Chuẩn bị tài khoản SSH có quyền chạy lệnh triển khai, khóa host đã xác minh và kết nối mạng từ máy này tới ADB. Đặt tệp `/etc/fusion-studio/adb.env` trên máy đích, giới hạn quyền đọc cho root. Tệp này chứa năm dòng biến cho `ADB_DSN`, `ADB_USER`, `ADB_PASSWORD`, `ADB_WALLET_PASSWORD` và `STUDIO_PROXY_SECRET`. Cấp quyền đọc wallet chỉ cho tài khoản dịch vụ trong container tại `/etc/fusion-studio/wallet`, kiểm tra nhãn SELinux phù hợp. Chế độ ADB của script gán `WORKFLOW_STORE` và `ADB_WALLET_DIR` trong container.

```sh
RUN_TESTS=1 bash deploy/runbook.sh build
WORKFLOW_STORE=adb bash deploy/oci.sh opc@HOST 22 fusion-studio.tar.gz
```

Script gửi bản phát hành qua SSH và chạy kiểm tra bằng container tạm trên máy đích trước khi đổi dịch vụ. Wallet và tài khoản nằm trên máy đích. Với kết nối thành công, máy chủ phục vụ qua `127.0.0.1:3000`. Cần cấu hình HTTPS gateway xác thực riêng.

### Xác minh sau triển khai

Kiểm tra trong **Connectors → Autonomous Database** bằng người dùng được phân quyền. `GET /api/fusion/workflows/connection` dùng cùng kiểm tra IAM và kết nối như lịch sử Payables. Kết quả thành công cho biết `storage` và `readable`. Trạng thái `sqlite` nghĩa là đang dùng dữ liệu DEV, `adb` nghĩa là đã kết nối và đọc được cấu trúc bảng. HTTP 403 báo thiếu quyền, HTTP 503 báo kho không khả dụng. Kiểm tra này không trả về bản ghi hoặc thông tin kết nối.

Để xác minh quyền ghi trên tenant khi được phép, chạy một câu hỏi thử nghiệm không có dữ liệu cá nhân, mở Run history, chạy bước tiếp theo, tải lại rồi kiểm tra revision mới. Phiên khác phải không nhìn thấy lượt chạy đó. Lịch sử SQLite cũ vẫn tách biệt với ADB.

## Kế hoạch Security Console

Màn hình **Policy** chạy tuần tự các nhiệm vụ mẫu và xuất kế hoạch JSON, luôn đặt `readyForProduction=false`. Checklist DEV không xác nhận cấu hình, tác vụ hoặc quyền nào trên tenant. Đối chiếu từng mã, tên job và thứ tự job với Security Console của phiên bản đích. Không gán đồng thời các mã gần giống nhau chỉ để vượt kiểm tra.

| Nhóm | Kiểm tra trước khi cấp quyền |
| --- | --- |
| Site | Đối chiếu ORA_ASE_SAS_INTERGRATION_ENABLED trong đầu vào với tên dự kiến ORA_ASE_SAS_INTEGRATION_ENABLED. Xác nhận đúng mã, giá trị YES và mức Site. |
| Security imports | Kiểm tra log và trạng thái hoàn tất từng job nhập và đồng bộ vai trò, sau đó mới index nội dung AI Help Agent. |
| HCM PWA | Xác nhận ORA_HCM_VBCS_PWA_ENABLED và giá trị Y đúng phạm vi. |
| Explorer | Tạo role riêng, bật permission groups, kiểm tra một quyền chat phù hợp trong các chuỗi HRS_ACCESS_AI_AGENT_CHAT_PRIV, HRC_ACCESS_AI_AGENT_CHAT_PRV và HRC_ACCESS_AI_AGENT_CHAT_PRIV. Dùng duty runtime ORA_DR_FAI_GENERATIVE_AI_AGENT_RUNTIME_DUTY. |
| HCM administrator | Tách ORA_DR_FAI_GENERATIVE_AI_AGENT_HCM_ADMINISTRATOR_DUTY khỏi người chỉ chạy agent. Kiểm tra theo pillar. |
| Tùy chọn | ORA_FND_TRAP_PRIV cho người quản lý xác thực REST. ORA_DR_BATCH_JOB_MANAGER_DUTY cho người thiết lập lịch. Kiểm tra lại mã trước khi cấp. |
| Channels | Quyền Create, Read, Update, Delete cho Channel Manifest và External Chat Correlation với AllRowsAllFields có phạm vi rộng. Chỉ chọn sau khi duyệt nhu cầu và phạm vi. |
| Agent access | Giới hạn theo team, kiểm tra bằng tài khoản được cấp và tài khoản ngoài team. Lưu bằng chứng cùng kế hoạch phê duyệt. |

Tên role của proxy DEV không phải mã quyền Fusion. Không chuyển tự động kế hoạch của trình duyệt thành quyền ở backend.
