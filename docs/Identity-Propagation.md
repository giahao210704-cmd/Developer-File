# Team Management Agent trong Fusion AI Agent Studio

**Fusion là nơi quyết định quyền đọc nhân sự.** Agent chỉ tra cứu từng mã nhân viên theo yêu cầu. Vai trò dùng thử của Builder, nội dung prompt, mẫu tài liệu và lựa chọn mô hình không thể cấp thêm quyền.

## Dùng thử tại DEV

1. Mở **Team Management Agent** ở thanh bên hoặc chọn **Oracle Fusion Business Systems → HCM → Team Management Agent**. Trong Builder có thể chọn HCM ở Ask Oracle hoặc nhập “Xem nhân viên 1001”.
2. Chọn **Linh Trần · Hồ Chí Minh**, bấm **Sign in · DEV**, rồi chọn **Worker 1001**. Kiểm tra bảy bước màu xanh và tham chiếu HCM. Chọn **Worker 2001**. Kết quả cũ phải biến mất.
3. Đăng xuất và chọn **Hà Lê · Hà Nội**. Hai yêu cầu sẽ có kết quả đảo ngược. Mã 9999 và mã ngoài phạm vi cùng trả về thông báo từ chối.
4. Đổi ngôn ngữ giữa US, Japan, UAE và VN. Thử nhập `worker 1001`, `従業員1001`, `الموظف ١٠٠١` hoặc `nhân viên 1001`. Hệ thống giữ tên gốc của nhân viên. Tiếng Ả Rập dùng bố cục từ phải sang trái.

| Danh tính mẫu | Phạm vi DEV | 1001 | 2001 |
| --- | --- | --- | --- |
| Chưa đăng nhập | Không có | Từ chối | Từ chối |
| Linh Trần | 1001, 1002 | Nguyễn Minh Anh | Từ chối |
| Hà Lê | 2001, 2002 | Từ chối | Đỗ Thu Trang |

Dữ liệu trên là dữ liệu tổng hợp. Máy chủ DEV tạo cookie HttpOnly, SameSite=Strict, giới hạn đường dẫn API và thời hạn 15 phút. Đổi tài khoản hủy phiên trước. Phiên ở bộ nhớ một tiến trình. Bản HTML khi mở trực tiếp dùng tập mẫu riêng trong bộ nhớ. Khi chạy qua HTTP, lỗi dịch vụ không chuyển sang danh tính mẫu ngoại tuyến.

## Bảy bước chuyển tiếp danh tính

```mermaid
sequenceDiagram
  participant U as Manager
  participant G as Fusion IAM / SSO gateway
  participant A as Team Management Agent
  participant H as Fusion HCM
  U->>G: 1. Sign in
  G->>G: 2. Verify user, roles, privileges, team, scope
  U->>G: 3. Invoke Agent with one worker number
  G->>A: User context and delegated access token
  A->>A: 4. Validate trusted context and input
  A->>H: 5. GET workers with that user's token
  H->>H: 6. Apply Fusion role and row security
  alt One authorized result
    H-->>A: Matching record
    A-->>U: 7. Display name, person number and HCM reference
  else No authorized match
    A-->>U: Access denied without record details
  end
```

| Thành phần | Trách nhiệm |
| --- | --- |
| [Ask Oracle](../fusion/Canvas.tsx) và [nhận diện yêu cầu](../fusion/worker-intent.ts) | Mở khung HCM, đưa một mã hợp lệ vào ô nhập. Không đưa câu trả lời HCM vào lịch sử chat của Builder. |
| [Giao diện](../fusion/Management.tsx) | Hiển thị phiên hiện tại, tiến trình và tham chiếu. So sánh lại ngữ cảnh khi nhận kết quả, loại bỏ phản hồi cũ. Dọn kết quả khi ẩn trang, thay đổi phiên, tra cứu mới hoặc sau 60 giây. |
| [Máy chủ](../server.py) và [bộ điều hợp HCM](../control/identity.py) | Kiểm tra trường dữ liệu, vai trò, quyền đọc, nhóm và danh tính được ủy quyền. Chỉ có thao tác GET theo mã với các trường định sẵn. |
| Fusion HCM | Kiểm tra quyền thật trên chính bản ghi được yêu cầu. Kết quả rỗng, nhiều bản ghi, sai mã hoặc nhiều tên không rõ nghĩa đều bị từ chối. |
| Lưu trữ | Kết quả HCM không đi vào mô hình, ADB, bản nháp, mẫu báo cáo hay workflow. ADB chỉ dành cho lịch sử Workflow Control theo [hướng dẫn riêng](Workflow-Control.md). |

### API

- `GET /api/fusion/team` lấy ngữ cảnh hiện hành. Máy chủ không trả token.
- `POST /api/fusion/team` nhận JSON tối đa 512 byte. Tra cứu dùng `{"command":"lookup","number":"1001"}`, cho phép 1–16 chữ số. Không nhận URL, bộ lọc, scope, vai trò hay token trong nội dung yêu cầu.
- Chỉ trong DEV, đăng nhập bằng `{"command":"signin","profile":"south"}` hoặc `north`, đăng xuất bằng `{"command":"signout"}`.
- Thành công trả về `session`, `worker.name`, `worker.number` và `reference` trong phản hồi tra cứu. Bộ nhớ đệm bị vô hiệu hóa. Từ chối dùng HTTP 403. Yêu cầu sai định dạng dùng 422. Lỗi kết nối Fusion dùng 503. Không trả nội dung lỗi của tenant.

## Điều kiện tích hợp tenant

Bản DEV chưa xác thực với tenant thật. Nhánh `HCM_MODE=fusion` là bộ điều hợp phía sau cổng SSO của tổ chức. Đăng nhập, đăng xuất, xác thực token và lấy quyền từ Fusion IAM phải do cổng này đảm nhiệm.

1. Dùng máy chủ Python hoặc container sau HTTPS gateway. Chặn truy cập trực tiếp origin. Giới hạn tốc độ, tắt ghi nội dung và tham số chứa dữ liệu nhân sự. Chỉ dùng kênh nội bộ được bảo vệ cho kết nối gateway đến máy chủ.
2. Gateway phải loại bỏ tất cả header `X-Studio-*` và `X-Fusion-*` của phía người dùng trước khi tự gán giá trị. Xác minh chữ ký, issuer, audience cho Fusion HCM, thời hạn, trạng thái phiên và chủ thể của token. Từ chối khi không xác minh được. Chỉ chuyển token ủy quyền của chính quản lý. Không dùng tài khoản dịch vụ, token quản trị hay token chung.
3. Cấu hình biến máy chủ bên ngoài kho mã. Dùng `HCM_MODE=fusion`, `HCM_FUSION_ORIGIN` là origin HTTPS của tenant trên cổng 443, `HCM_MANAGER_ROLE` và `HCM_WORKER_PRIVILEGE` là mã đã xác minh trong Security Console. Lấy `STUDIO_PROXY_SECRET` từ kho bí mật. Biến này cũng kích hoạt kiểm tra quyền cho API Payables. Không đưa bí mật vào Next.js hay JSON ứng dụng.
4. Cấp quyền tối thiểu cho nhóm Team Management. Kiểm tra quyền vào Agent, quyền đọc worker và chính sách dữ liệu của hai quản lý có phạm vi khác nhau. Chuỗi nhóm dưới đây thuộc hợp đồng gateway của dự án. Đối chiếu mã, trường REST và phiên bản với tenant trước khi mở lưu lượng.
5. Kiểm thử trường hợp hết phiên, bị thu hồi vai trò, sai chủ thể và mã ngoài nhóm. Kiểm tra API `/hcmRestApi/resources/11.13.18.05/workers` hỗ trợ `PersonNumber;names:DisplayName`. Tắt tuyến gateway nếu xảy ra sai lệch. Để nguyên chế độ Fusion khi ngắt dịch vụ nhằm tránh chạy thử trên tuyến thật.

| Header nội bộ bắt buộc | Giá trị do gateway xác thực |
| --- | --- |
| X-Studio-Secret | Bí mật giữa gateway và máy chủ |
| X-Studio-Subject, X-Fusion-Token-Subject | Cùng một định danh người dùng đã xác thực |
| X-Studio-Roles, X-Fusion-Privileges | Danh sách phân cách bằng dấu phẩy chứa vai trò quản lý và quyền đọc đã cấu hình |
| X-Studio-Teams | Chứa Team Management |
| X-Fusion-Data-Scope | Nhãn phạm vi HCM của phiên hiện tại, không thay thế chính sách dòng ở Fusion |
| X-Fusion-User-Token | Access token của người dùng, không kèm tiền tố Bearer |

### Các màn hình liên quan

| Đường dẫn | Thao tác |
| --- | --- |
| `/apps/`, `/applications/` | Danh mục và Builder, chat ghim hoặc nổi, cấu hình thông báo và thanh lệnh dưới |
| `/documents/` | Sửa mẫu, xem trước, phát hành cục bộ. Chọn mẫu cùng kênh trong Add communication của ứng dụng |
| `/connectors/` | Chọn Fusion HCM để mở Team Management. Chỉ các nhà cung cấp định sẵn được hỗ trợ |
| `/policy/`, `/policies/` | Kế hoạch quyền và trình sửa chính sách Payables. Ca thử dùng dữ liệu mẫu, không thực thi mã hay cập nhật IAM |
| `/workflows/`, `/designer/` | Danh mục, sửa sơ đồ và kiểm thử các bước |
| `/systems/`, `/models/` | Các phân hệ ERP, SCM, HCM, CX và cấu hình mô hình mẫu |
| `/management/` | Tra cứu nhân viên theo phiên hiện hành |

Giao diện dùng từ điển bốn ngôn ngữ và đồng bộ lựa chọn giữa các thẻ trình duyệt cùng origin. Dữ liệu người dùng, mã kỹ thuật, một số mô tả và thông báo vẫn giữ nguyên ngôn ngữ gốc. Payables dùng quy tắc mặc định và câu trả lời dựng từ dữ liệu mẫu. Cấu hình riêng `PAYABLES_LLM=gpt-oss-120b`, `GPT_OSS_BASE_URL`, `GPT_OSS_MODEL=openai/gpt-oss-120b`, `GPT_OSS_API_KEY` theo yêu cầu của endpoint và gateway đã xác thực cho phép dùng GPT-OSS để phân loại ý định. Khi bật lịch sử, tối đa bốn lượt được gửi kèm. Lỗi mô hình chuyển sang yêu cầu xem xét. HCM không cần gọi mô hình.

## Kiểm tra

Chạy trong môi trường Python của dự án với các phụ thuộc kiểm thử và Chromium đã cài đặt.

```sh
RUN_TESTS=1 bash deploy/runbook.sh build
python3 -m unittest tests.test_identity tests.test_languages tests.test_redwood -v
```

Các bài kiểm thử thay thế endpoint Fusion bằng phản hồi kiểm soát được. Chúng kiểm tra tính nhất quán của hợp đồng và cách xử lý từ chối. Cần kiểm thử chấp nhận trên tenant DEV trước khi dùng dữ liệu nhân sự thật.
