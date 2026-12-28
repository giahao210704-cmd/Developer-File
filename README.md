# Oracle AI Agent Studio · Agentic Application Builder

**Gói DEV có sẵn thư mục `dist/` và Oracle CLI** · Chạy `docker compose -f fusion-agent-mvp/compose.runtime.yaml up -d --build --wait` rồi mở [Applications](http://127.0.0.1:3012/applications/). Chọn biểu tượng robot cạnh Ask Oracle. Xem [hướng dẫn hai API, sáu khối ứng dụng, OCI và ADB](fusion-agent-mvp/RUNTIME.md).

Ứng dụng DEV cho quy trình tạo, thử nghiệm và xem trước ứng dụng quản lý bán lẻ. Giao diện được triển khai độc lập dựa trên video Oracle AI Agent Studio do người dùng cung cấp. Các thành phần giao diện và API dưới đây mô tả bản DEV. Cần quyền và đặc tả tenant trước khi có thể tích hợp vào sản phẩm Oracle Fusion.

Xem [Đồng bộ Jupyter, Autonomous Database và Retail intelligence](docs/Jupyter-ADB.md) để cấu hình nguồn dữ liệu và CI/CD.

Xem [Workspace, thư viện mẫu và lưu phiên bản lên cơ sở dữ liệu](docs/Application-Workspace.md) để dùng thử giao diện, kiểm tra phân quyền và nâng cấp schema.

Xem [Gateway Node.js, OpenAI, GLM và DevOps](fusion-agent-mvp/README.md) để chạy stack mới, kiểm tra mô hình, Prometheus và triển khai canary.

## Frontend và chuyển động

Sau khi build, dùng `npm run release:frontend -- --with-runtime` để đóng gói thêm `frontend-release/Fusion-DEV.zip`. GitHub Actions và GitLab CI dùng cùng lệnh này. Gói DEV chứa đúng bản web trong ZIP frontend, cùng gateway Node.js, backend Python, trình biên dịch Oracle và cấu hình Docker Compose. Lần đầu đóng gói cần truy cập kho Oracle trên GitHub để tải và xác minh trình biên dịch.

Trong **Applications**, thanh **Review** và **Publish** nằm ở chân canvas, dưới nút **Add section**. Bấm **Review** để so sánh thay đổi, kiểm tra các phụ thuộc và xác nhận bản phát hành. Mở **Build chat** để trao đổi bên cạnh canvas. Khi không đủ chỗ cho cả hai, đóng chat để về canvas. Trên điện thoại, các thẻ **Canvas**, **Actions** và **Properties** chia sẻ cùng vùng làm việc. Chỉ thẻ Canvas hiển thị thanh phát hành.

Trong bản DEV, chọn **Build chat → Review inventory risks**, rồi nhấn Enter. Phiếu yêu cầu COO xem xét kế hoạch bổ sung hàng. Duyệt hoặc từ chối chỉ ghi nhận quyết định thử nghiệm, không điều chuyển hàng. Mã giao dịch do gateway cấp sau khi ghi nhận.

Chế độ hỏi và hành động nhận sự kiện SSE từ gateway. Giao diện hiển thị chữ đầu tiên ngay, rồi gom các phần tiếp theo trong 45 ms. Khi mất kết nối, giao diện đọc trạng thái ở `GET /v1/runs/{runId}` trong cùng phiên. Gateway DEV lưu tối đa 512 lượt trong bộ nhớ, mỗi lượt tối đa 15 phút. Khởi động lại gateway sẽ xóa các lượt này.

Chạy `npm ci`, `npm run lint`, `npm run build` và `npm run release:frontend` với Node.js 22 và Python 3.12. Lệnh đóng gói dùng các tệp nguồn frontend đã được Git theo dõi. GitHub Actions và GitLab CI giữ bản HTML ngoại tuyến, ZIP gồm mã nguồn và website tĩnh, cùng `SHA256SUMS.txt` trong 7 ngày. Tải artifact `studio-frontend` trên GitHub hoặc thư mục `frontend-release/` từ job `verify` trên GitLab. Kiểm tra bằng `sha256sum -c SHA256SUMS.txt` trong thư mục tải về.

Trang chủ và `/generate/` dùng Source Serif 4 cho tiêu đề và Inter cho điều khiển. Font được đóng gói tại chỗ. GSAP điều khiển họa tiết SVG và dừng khi nhập lệnh. Motion xử lý chuyển trang, panel và các mốc tạo ứng dụng do luồng SSE trả về. React Flow chỉ làm nổi bật nhánh đang chạy. ECharts cập nhật biểu đồ tại chỗ khi đổi kích thước. Thay đổi tùy chọn giảm chuyển động của hệ điều hành có hiệu lực ngay trong phiên. Xem `fusion/motion.ts`, `fusion/motion.css` và `tests/test_studio_motion.py`.

GitLab cần runner Linux dùng riêng cho từng job với tag `studio-disposable-linux`, Git, Node.js 22, Python 3.12, Chromium, Terraform và Docker Compose. Có thể đặt `CHROMIUM` nếu trình duyệt nằm ngoài `/usr/bin/chromium`. Job `review` kiểm tra bản dựng trên cụm tạm rồi thu hồi tài nguyên.

## Team Management và ngôn ngữ

Mở **Team Management Agent** tại `/management/` hoặc chọn **Oracle Fusion Business Systems → HCM**. Với Linh Trần ở DEV, mã 1001 được phép xem, mã 2001 bị từ chối. Đổi sang Hà Lê để kiểm tra phạm vi ngược lại. Chọn US, Japan, UAE hoặc VN từ menu ngôn ngữ. Xem [kiến trúc, ma trận quyền và hợp đồng SSO](docs/Identity-Propagation.md) trước khi kết nối Fusion. Bản DEV dùng dữ liệu tổng hợp.

## Kiểm tra kết nối ADB

Mở **Connectors → Autonomous Database → Test connection** để kiểm tra kho lịch sử đang hoạt động. Xem [cấu hình Cloud DEV và triển khai trên OCI](docs/Workflow-Control.md#chuẩn-bị-autonomous-ai-database). Lệnh `python -m control.check` kiểm tra mTLS và cấu trúc bảng trong môi trường có wallet.

## Trang chủ và Workflow Builder

Chọn **Browse modules** ở trang chủ `/` để tìm trong [11 phân hệ](docs/Application-Workspace.md#điều-hướng-giữa-11-phân-hệ). Mở **Resources** để chọn agent hoặc **Marketplace** để chọn mẫu ứng dụng và model. Mở **Workflows → Invoice Inquiry** để sửa quy trình của Payables Agent. Trong **Debugger**, bấm **Run** với câu hỏi mẫu hoặc bấm **Step** để xem từng bước. Chọn **Save** và vào **Applications** để dùng Payables Agent trong Ask Oracle. Trình soạn action tuyến tính của ứng dụng nằm ở **Action Editor**. Các cấu hình ứng dụng cũ vẫn đọc được.

- [Hướng dẫn Workflow Control, cấu hình ADB và quyền](docs/Workflow-Control.md)
- [Ứng dụng mẫu Payables](reports/Payables-Invoice-Inquiry.json)
- [Kết quả kiểm thử](reports/fusion-verification.md)

## Dùng thử

1. Mở **Applications** tại `/apps/`, chọn biểu tượng bút để vào Builder tại `/applications/`. Chọn **Layout** để kéo thẻ agent, nhấn vào thẻ để sửa cấu hình. Chọn **Data** để xem số liệu trên thẻ. Kéo đường phân cách để đổi độ rộng hoặc nhấn đúp để về tỷ lệ 55/22/23. Trên điện thoại dùng hàng tab Canvas, Actions, Properties.
2. Mở **Build chat** cạnh tên canvas. Thử “Thêm biểu đồ doanh thu” hoặc “Review inventory risks”. Bấm **Generate** để tạo ứng dụng mới từ prompt, mẫu hoặc trang trống. Tám mốc xử lý hiện dần trong lúc lắp cấu hình. Thao tác AI sử dụng quy tắc và mẫu cố định.
3. Chọn **Generate → Review PO-1001 from GitHub → Generate application**. Thẻ Procurement đọc đơn mẫu của người dùng. **Test** kiểm tra điều kiện 12.500 USD ≥ 10.000 USD, sau đó chờ COO duyệt bản tóm tắt. Đây là ngưỡng minh họa có thể sửa ở Action Editor. Đơn đã có trạng thái APPROVED. Luồng không phê duyệt lại đơn và không gửi thay đổi ra ngoài.
4. Chọn **Data sources** để nhập bảng khác. Chọn agent rồi **Add to canvas**. Trong **Agents → Playground** hoặc node Agent của **Action Editor**, chọn bảng ở Input source để phân tích số dòng, tổng hoặc trung bình. Với dữ liệu GitHub, agent đọc tổng tiền USD. Mỗi bảng lưu tối đa 25 dòng và 8 cột đơn giản.
5. **Preview** mở bản nháp cùng Priority Actions và Communications. **Publish** lưu bản sao đã kiểm tra trên trình duyệt. **Workspace** đọc bản phát hành gần nhất nếu có. Dữ liệu lưu qua localStorage tại `fusion.builder.v2`. Tải JSON từ menu tên ứng dụng. Nhập lại bằng menu Oracle AI Agent Studio. Có thể chuyển một bản nháp Classic sang bản mới. Thao tác này gộp các trang, ánh xạ agent và giữ bản gốc.
6. Dùng Ctrl/Cmd + S để lưu, Ctrl/Cmd + Z và Ctrl/Cmd + Shift + Z để hoàn tác và làm lại. Ctrl/Cmd + Enter chuyển chế độ xem trước. Chọn tay nắm bằng Tab, nhấn Space, dùng phím mũi tên rồi Space để di chuyển thẻ. Giao diện hỗ trợ giảm chuyển động.

## Mở bản mẫu đã cấu hình

Trong **Studio menu** ở góc trên trái, dùng **Import application** với [Fusion-Executive-Decision-Support.json](reports/Fusion-Executive-Decision-Support.json). Mẫu gồm hai nhóm trợ lý, sáu thẻ, bốn mẫu liên lạc và quy trình điều chuyển hàng cần COO duyệt. Khi nhập, Builder tạo một ứng dụng mới. Dùng **Validate → Export JSON** để giữ bản sao. Chỉ nhập tệp đã kiểm tra từ nguồn tin cậy.

## Tạo nhóm trợ lý từ mẫu

1. Vào **Tools → AI Agent Studio** hoặc **Agent Teams**. Tìm `learning`, chọn **Copy template** ở Learning Creation Assistant. Mỗi lần sao chép tạo một phiên bản nháp riêng.
2. Trong **Build Agents**, kiểm tra **Worker agent settings**, chọn **Copy variable → Add REST trigger**. Tên đầu vào là `learningCreationInput`, kiểu `string`. Nếu trình duyệt chặn clipboard, dùng **Insert variable**.
3. Ở **Set Input from message**, chọn **Use REST mapping**. Bản DEV chỉ chấp nhận `{{$context.$triggers.REST.$input.learningCreationInput}}`. Đây là đường dẫn cố định của trình mô phỏng. Không thực thi chuỗi biểu thức. Payload thử nghiệm là `{"learningCreationInput":"Đào tạo an toàn cho quản lý cửa hàng"}`.
4. Chọn **Run and Validate → Approve → Publish team**. **Open in Builder** đưa bạn trở lại canvas. Trong **Ask Oracle**, đổi **All records** sang tên nhóm vừa phát hành, nhập yêu cầu mới. Mọi thay đổi cấu hình phải được kiểm thử lại trước lần phát hành sau. **Publish** của ứng dụng tạo bản chụp riêng cho **Workspace**.

Trong **Benefit Policy Advisor**, thử “Tôi được nghỉ phép bao nhiêu ngày?” để tra BEN-205. Dữ liệu ở `data/approved-tools.json` là ví dụ, không dùng để quyết định quyền lợi thật. **Greetings** xử lý lời chào. **Benefits & legal** chỉ trả đoạn chính sách có mã nguồn. Khi không có kết quả hoặc cần tư vấn pháp lý, **Conversation escalation** đề nghị chuyên viên xem xét. Tắt Retrieve hoặc dùng sai tham chiếu quyền sẽ chặn thử nghiệm. Không điền thông tin xác thực thật.

Đường dẫn **Define Tools → Define Topics → Add Credentials → Build Agents → Create Team → Test and Deploy** cho phép thay đổi cấu hình. Kéo worker vào **Create Team** hoặc bấm tên agent. Khi bật Integrate, từng worker bổ sung có phạm vi riêng trong Ask Oracle sau khi phát hành. Navigate mở thẻ thích hợp. Communicate hỗ trợ soạn nháp từ câu trả lời. Việc mô phỏng sử dụng quy tắc có sẵn, chưa tự chạy mọi chỉ thị tự do trong prompt.

## Từ nhận định đến hành động trong một ứng dụng

Vào **Applications → Retail Executive Workspace → Framework** hoặc mở **App framework** từ menu một widget. Chọn **Inventory Intelligence** để thử với dữ liệu có sẵn. Bốn thẻ cùng sử dụng một vị trí Agent. Thay đổi trong Builder tự lưu trên thiết bị. Preview và Workspace chỉ cho xem cấu hình và chạy thử.

| Lớp | Cách kiểm tra |
| --- | --- |
| Intelligence | Chọn **Workflow** để xem nhận định của Agent đã gắn. **Supervisor Team** tổng hợp thêm các Agent có quyền đọc trong ứng dụng, mỗi Agent một lần. Mở **Structured output** để đối chiếu nguồn, chỉ số, rủi ro và đề xuất. Bản DEV áp dụng quy tắc cục bộ. |
| Visualization | Chọn một trong chín nhóm hiển thị, sau đó chọn kiểu cụ thể và xem trước. Widget gắn bảng dữ liệu giữ kiểu bảng. |
| Outreach | **App-defined** dùng nội dung đã cấu hình và mẫu tài liệu đã phát hành nếu có. **Agent-generated** tạo nội dung từ nhận định và đề xuất. Chọn **Review draft** để xem, sửa và tải tệp EML, TXT, PPTX hoặc PDF. Tên vai trò như COO cần được thay bằng địa chỉ thực trong trường người nhận nếu muốn có địa chỉ trên tệp EML. |
| Execution | Chọn người duyệt, chọn **Create governed action → Run action**. Có thể chọn lại cùng hành động từ **Action workflow** ở thẻ khác. Mỗi lần chạy lấy ngữ cảnh của vị trí đang gọi. |

**Preserve** lưu nhận định và phiên bản dữ liệu. **Navigate** chuyển đến widget, danh sách ưu tiên hoặc liên lạc trong ứng dụng. **Approval** yêu cầu vai trò mô phỏng đã chọn. **Command** chỉ tạo bản nháp sau khi được duyệt. **Refresh** đọc lại nguồn và cập nhật Workspace. Khi người duyệt từ chối, cấu hình thay đổi hoặc phiên bản Jupyter đã đổi, quy trình dừng trước khi chạy lệnh. Mỗi lệnh cần phê duyệt riêng.

Tệp JSON xuất ra có mục `framework.slots` cho từng vị trí. API lưu phiên bản kiểm tra chuỗi bước, liên kết hành động và kênh liên lạc. Bản DEV không gửi thư, tin nhắn hay ghi vào Fusion. Để thực thi bên ngoài cần có xác thực và kiểm tra quyền tại máy chủ.

## Sáu thành phần của ứng dụng

| Thành phần | Cách dùng |
| --- | --- |
| Ask Oracle | Đặt câu hỏi cho toàn trang, bản ghi, thẻ agent hoặc nhóm đã phát hành. Tùy phạm vi có thể xem chi tiết, gọi action hoặc soạn nội dung. |
| Summary | Bật Executive summary trong App Settings, sửa prompt và chọn Priority, Risk hay Opportunity. |
| Agent slot | Mở App Settings → Agent slots. Kéo agent vào thẻ để thay worker hoặc bấm để thêm thẻ mới. **Add section** có sẵn nhóm Sales, Inventory, Finance, Service và các nhóm vận hành. |
| Widget | Trong Widget Settings chọn Display type, Widget type và Display prompt. Có Chart, Card, Message List, Change List, Record, Multi Record, Sankey, Artifacts Review và Multicard. Giới hạn từng loại trong Agents → Output. |
| Action | Vào Tools → Action Editor, sửa và nối các node. Lưu qua Saved actions rồi gắn trong Widget Settings → Action workflow. Người dùng chọn thẻ trong Ask Oracle để gọi Run action. Bước ghi chỉ được mô phỏng sau cổng phê duyệt. |
| Communications | Tools → Template Editor hỗ trợ Email, Text, PDF và PowerPoint. Khi Preview, Priority Actions có thể đề xuất nội dung cho từng ngoại lệ. Xem lại trước khi xuất tệp hoặc mô phỏng gửi. |

Thứ tự khởi tạo ở Preview và Workspace là Summary → Display widgets → Actions → Communications. JSON xuất ra có trường `lifecycle`, `bindings` và cờ `deny-external`. Trình duyệt lưu nháp và các phiên bản tại chỗ. Đây là cơ chế minh họa, không phải biện pháp xác thực hoặc lưu trữ bí mật.

## Kiến trúc triển khai

| Lớp | Thành phần | Luồng và giới hạn |
| --- | --- | --- |
| Entry & Intent | Next App Router, React, TypeScript, `fusion/Generate.tsx`, `generation_api.py` | Trình duyệt chọn agent và cấu hình theo từ khóa Việt, Anh. POST `/api/fusion/generate` kiểm tra từng bước bằng SSE. Trang tĩnh có chế độ chạy cục bộ. |
| Intelligence | `fusion/schema.ts`, `retail.ts`, `Agents.tsx` | 20 cấu hình agent thuộc ERP, SCM, HCM, CX. Zod kiểm tra JSON, vai trò mô phỏng, phạm vi công cụ, bộ nhớ phiên và tra cứu văn bản theo từ khóa. GPT-OSS-120B, Gemini và OCI là lựa chọn mô phỏng trong giao diện mới. |
| Agent Teams | `fusion/Teams.tsx`, `fusion/teams.ts`, `assistant_api.py` | POST `/api/fusion/assistant` kiểm tra loại đầu vào, danh mục công cụ, chủ đề và quyền mô phỏng. Bản HTML độc lập dùng cùng tập chính sách với bộ xử lý TypeScript. |
| Visualization | `Canvas.tsx`, `Plots.tsx`, `Studio.tsx`, `theme.css` | 25 loại widget, lưới 12 cột, ECharts SVG, Motion for React, Tailwind, Radix UI và dnd-kit. Zustand quản lý lịch sử bản nháp, TanStack Query nạp dữ liệu. |
| Outreach | `Panels.tsx`, `src/studio/runtime.ts` | Soạn mẫu cho 11 kênh, chọn người nhận, tạo bản nháp, xuất PDF và PowerPoint tại máy. Gửi và thông báo ngoài hệ thống được mô phỏng. |
| Workflow Control | `fusion/Designer.tsx`, `fusion/control.ts`, `control/` | React Flow, 25 loại node, DAG có nhánh, breakpoint, mô phỏng Payables. POST /api/fusion/workflows, SQLite DEV hoặc ADB mTLS theo cấu hình. |
| Execution | `Flow.tsx`, `store.ts` | React Flow cho một chuỗi Trigger → Agent → Condition → Approval → API action. Điều kiện sai dừng luồng. Hỗ trợ chờ duyệt, từ chối, mô phỏng lỗi, thử lại, bù trừ và lịch sử. Lịch chạy chỉ hoạt động khi đang mở Preview hoặc Workspace. |
| Data & Governance | `source_api.py`, `fusion/source.ts`, `Sources.tsx` | POST `/api/fusion/source` chỉ cho đọc nguồn định sẵn. Không thực thi mã trong prompt, tệp hay output. Lưu và xuất JSON bao gồm mẫu bảng đã chọn. Chỉ dùng dữ liệu được phép lưu cục bộ. |

## Nguồn dữ liệu

| Nguồn | Ánh xạ | Phạm vi |
| --- | --- | --- |
| [fusion-agentic-app-mvp](https://github.com/giahao210704-cmd/fusion-agentic-app-mvp/tree/c1ae94f8a20f7cc7f2a4360f24efcd285a675af6) | [CallAPI](data/CallAPI.json) giữ nguyên nội dung tại commit c1ae94f. Tên nhà cung cấp, mã đơn, trạng thái, ngày, loại tiền và tổng tiền. | Bản chụp GitHub. Tách USD khỏi dữ liệu bán lẻ VND. Không tạo dòng hàng khi nguồn chưa trả dữ liệu. |
| ORDS | Hai ví dụ RESTAPI và RestAPI dùng GET `/ords/fusion-agent/po/{po}` và hậu tố `/lines`. | Đặt ORDS_BASE_URL là origin HTTPS, ORDS_USER, ORDS_PASSWORD và cấu hình IAM phía máy chủ như phần dịch vụ. Chỉ xem tạm thời. Không lưu kết quả ORDS vào bản nháp. |
| Hugging Face | Data sources → Hugging Face. Nhập ID `owner/dataset`, config, split. Máy chủ đọc API `https://datasets-server.huggingface.co/rows` của tập công khai. | Giới hạn phản hồi 1 MiB. Kiểm tra giấy phép, dùng dữ liệu không nhạy cảm. Trường lồng nhau hoặc dài hơn 250 ký tự bị bỏ qua. Không tự thay dữ liệu khi gặp lỗi. |
| Tệp | Data sources → File nhận CSV có tiêu đề, JSON mảng bản ghi hoặc JSON xuất từ API rows. | Xử lý tại trình duyệt, tối đa 2 MB. Tổng và trung bình chỉ áp dụng cho mẫu đã nhập. |
| Retail Executive Workspace | `fusion/retail.ts`, `fusion/Plots.tsx` | Dữ liệu giả lập cho 6 địa bàn tại Việt Nam. Doanh thu tính bằng tỷ VND. Kế hoạch, cơ hội, số cửa hàng, đơn hàng, dự báo và chuỗi biểu đồ đều là số liệu minh họa. Giờ Asia/Ho_Chi_Minh. |

## Runbook

Yêu cầu Node.js 22.12+ hoặc 24, Python 3.12 và Chromium. Đặt CHROMIUM khi trình duyệt nằm ngoài /usr/bin/chromium.

```bash
python3 -m venv .venv
source .venv/bin/activate
python3 -m pip install -r requirements-dev.txt
RUN_TESTS=1 bash deploy/runbook.sh docker
```

Runbook dùng npm ci, lint, strict TypeScript, đóng gói Vite và Next.js, kiểm thử Python cùng Chromium, tạo fusion-studio.tar.gz rồi chạy container oracle-studio-dev ở cổng 3004. Dùng mạng DEV riêng vì Docker bind mọi giao diện. Runbook giữ nguyên container đã tồn tại. Đặt PORT và CONTAINER_NAME khác khi cần phiên bản riêng. STUDIO_DATA_VOLUME cho phép chỉ định volume đã có khi nâng cấp. Chỉ gắn volume vào một bản đang chạy.

Dùng `RUN_TESTS=1 bash deploy/runbook.sh build` rồi `PORT=3004 python3 server.py` để chạy đầy đủ mà không cần Docker. `npm run dev` phục vụ giao diện Next ở cổng 3004, API Python cần bản build đầy đủ. `npm run build:offline` xuất Oracle-Agentic-Application-Builder.html gồm phông chữ, biểu đồ và dữ liệu GitHub. Tệp ngoại tuyến hỗ trợ nhập bảng từ tệp. Truy cập Hugging Face và ORDS cần backend. Nên mở trong trình duyệt cho phép localStorage.

Các đường dẫn gồm `/`, `/apps/`, `/management/`, `/systems/`, `/models/`, `/designer/`, `/documents/`, `/connectors/`, `/policies/`, `/applications/`, `/generate/`, `/teams/`, `/agents/`, `/workflows/`, `/actions/`, `/policy/`, `/monitor/`, `/approvals/`, `/credentials/`, `/preview/` và `/workspace/`. `/classic/` giữ Studio cũ. `/builder/` là trình tạo workflow Fusion REST cũ. Các tệp Terraform và lệnh npm run definitions dưới đây áp dụng cho Classic Studio. Lưu trữ cục bộ và vai trò trong giao diện phục vụ thử nghiệm. Cần proxy xác thực và kiểm soát quyền phía máy chủ để vận hành với người dùng và dữ liệu thật.

---

# Classic Studio · Fusion Applications

Ứng dụng DEV độc lập mô phỏng trải nghiệm tạo ứng dụng trong Oracle AI Agent Studio. Mở `/classic/` để chỉnh Executive Command Center. Giao diện dùng nhãn tiếng Anh theo video và đặc tả. Bản mặc định dùng dữ liệu mẫu và bộ quy tắc cục bộ. Bấm **AI Agent Studio** để xem các kết nối đã cấu hình.

## Trải nghiệm no-code

1. Nhấn biểu tượng viết cạnh **Ask Oracle** để tạo ứng dụng từ câu mô tả, từ một trong sáu mẫu hoặc **Start from scratch**. Thử nhập “Thêm chuyên viên phúc lợi” hoặc “Add Finance Planning”. Dùng Shift + Enter để xuống dòng. Mic dùng SpeechRecognition của trình duyệt khi có quyền truy cập. Tệp văn bản đưa nội dung vào ô hỏi để người dùng xem lại.
2. Kéo thẻ để đổi thứ tự. Bấm dấu ba chấm để sửa tên, prompt, độ rộng hoặc clone một agent đã có. **Settings** quản lý thông tin ứng dụng, các trang, bố cục, vai trò, panels và prompt. **Add section** cho phép lọc theo module.
3. **Actions** tạo chuỗi Preserve, Navigate, Send command và Refresh. Preserve lưu một bản trang trong phiên để khôi phục khi chỉnh sửa. Send command giới hạn trong tạo nháp bằng mẫu đầu tiên, xem ưu tiên hoặc tóm tắt. Không thực thi shell. Các lệnh mở hộp thoại trong cùng một chuỗi dùng chung vùng kết quả.
4. **Templates** tạo bản nháp PowerPoint, PDF, Email, Text hoặc kịch bản Podcast. Người dùng được sửa trước khi tải. Email và Text mở ứng dụng gửi trên máy, yêu cầu người dùng gửi thủ công. Podcast xuất kịch bản văn bản. Muốn tạo âm thanh cần plugin Sound.
5. **Preview** ẩn trình chỉnh sửa. **Priority Actions** ghi phê duyệt hoặc trì hoãn tại trình duyệt cho mỗi trạng thái dữ liệu và phiên bản. **Publish** kiểm tra schema rồi lưu ảnh chụp phiên bản mới nhất cùng bản nháp riêng trong localStorage. Mở **My applications** để xem lại hoặc chuyển ứng dụng. Tải JSON bằng nút tài liệu trong App Settings hoặc Ctrl/Cmd + S. Dùng Ctrl/Cmd + Enter để đổi chế độ và Ctrl/Cmd + Z để hoàn tác trên canvas. Escape đóng hộp thoại hoặc thoát Focus.

Ứng dụng lưu bản nháp, cấu hình, lịch sử hội thoại và phê duyệt theo trình duyệt. Chỉ sử dụng dữ liệu DEV đã được phép. Không nhập mật khẩu hoặc khóa vào prompt. Các thiết bị không tự đồng bộ. Publish không đẩy lên tenancy, GitHub hoặc Vercel. JSON dùng schema nội bộ của dự án.

## Bảng kiến trúc và ánh xạ dữ liệu

| Lớp | Thành phần | Luồng dữ liệu và giới hạn |
| --- | --- | --- |
| L1 · Entry & Intent | AI Assistant, Ask Oracle, `Panels.tsx`, `runtime.ts` | Nhận văn bản, giọng nói, nội dung tệp hoặc template. GPT dùng POST `/api/studio` và luồng SSE gồm start, result hoặc error. |
| L2 · Agent orchestration | AI Agent, `catalog.ts`, `studio_api.py` | Bộ định tuyến dùng quy tắc hoặc GPT-OSS-120B với danh sách chín loại agent được phép. Workflow Agent liên kết các bước cục bộ. Xem [cấu hình agent](infra/worker_bundles.json). |
| L3 · Workspace Canvas | Agentic Application, `AgentDashboardTiles.tsx`, `Editors.tsx` | Render lưới một hoặc hai cột, trang Dashboard hoặc Briefing, summary, biểu đồ, focus và zoom. [Định nghĩa ứng dụng](infra/agentic_app_summary.json) và [các thẻ](infra/agent_dashboard_tiles.json) tạo bằng `npm run definitions`. |
| L4 · Action & Communications | `main.tsx`, `runtime.ts` | Xếp thiếu công suất ở mức 100, rủi ro khác 85, cần xem xét 35. Xuất tài liệu qua jsPDF và PptxGenJS. Không tự gửi hoặc ghi Fusion. |
| L5 · Data & Governance | IAM proxy, Fusion gateway, OCI AI Database và AI Data Platform | Máy chủ kiểm tra vai trò và dữ liệu. Truy xuất vector tùy chọn qua gateway. Terraform quản lý cấu hình Object Storage và route API tùy chọn. Cần hạ tầng và quyền OCI riêng. |

| Nguồn | Khóa trong snapshot | Đơn vị và ngưỡng cảnh báo |
| --- | --- | --- |
| SCM · Operations, Sourcing | demand, capacity, sourcing | 12 kỳ trong 6 tháng, nghìn đơn vị. Cảnh báo khi nhu cầu cuối kỳ vượt công suất. Sourcing gồm tỷ lệ giao đúng hạn và số sự kiện. |
| CX · Sales Pipeline | pipeline | Triệu USD theo Qualification, Proposal, Negotiation, Closing. Cảnh báo khi giai đoạn đầu chiếm trên 50%. |
| HCM · Workforce, Benefits | readiness, benefits | Trung bình staffing, training và compliance dưới 90% là rủi ro. Benefits gồm tỷ lệ đăng ký và số hồ sơ mở. |
| ERP · Finance, Payables | actual, target, payables | Doanh thu thực tế và kế hoạch 6 tháng, triệu USD. Cảnh báo khi dưới kế hoạch. Payables gồm tỷ lệ khớp hóa đơn và số ngoại lệ. |
| Industry, Data Intelligence | industry, intelligence | Tỷ lệ sử dụng nhà máy và số sự kiện bảo trì. Điểm chất lượng và số lần làm mới lỗi. Các cặp tỷ lệ và số lượng cảnh báo khi tỷ lệ dưới 90%. |

Dùng [mẫu JSON](reports/fusion-metrics.example.json) làm hợp đồng với gateway đọc dữ liệu. Các thẻ, cảnh báo và báo cáo dùng chung snapshot. Tích hợp thực tế cần dịch dữ liệu từ API của từng tenant sang đơn vị và kỳ như trên. Gateway vector nhận POST với query và limit, trả đối tượng JSON có mảng chuỗi passages. Chỉ dùng trong yêu cầu GPT ở chế độ live khi đã cấu hình.

## Runbook DEV

Yêu cầu Node.js 22.12+ hoặc 24, Python 3.12 và Chromium. Chạy từ thư mục gốc dự án.

```bash
python3 -m venv .venv
source .venv/bin/activate
python3 -m pip install -r requirements-dev.txt
npm ci
npm run build
CHROMIUM=/usr/bin/chromium npm test
PORT=3004 python3 server.py
```

- Dùng `PORT=3013 python3 server.py` và `npm run dev:classic` trong hai terminal để phát triển với hot reload.
- Dùng `npm run standalone` để tạo Fusion-Agent-Studio.html. Tệp chạy ngoại tuyến, không gọi API khi mở trực tiếp trên máy. Lưu phiên bản cần trình duyệt cho phép localStorage.
- Dùng `RUN_TESTS=1 bash deploy/runbook.sh docker` để cài sạch, build, test, đóng gói, khởi chạy container oracle-studio-dev tại cổng 3004 và kiểm tra HTTP. Container dùng volume cho SQLite của Smart Allocation. Đặt PORT và CONTAINER_NAME khác khi chạy nhiều bản. Có thể đặt STUDIO_ENV_FILE trỏ tới tệp biến môi trường riêng. Docker bind tất cả giao diện nên giới hạn cổng trong mạng DEV riêng.
- Chạy `curl -fsS http://127.0.0.1:3004/api/studio` để kiểm tra các cờ cấu hình. GET không xác nhận kết nối tới upstream. Kiểm tra bằng yêu cầu thực trước khi cấp quyền sử dụng.
- Các trang khác gồm [Smart Allocation](docs/Smart-Allocation.md) ở `/allocation/`, [React Flow Builder](builder/README.md) ở `/builder/` và sáu tác vụ HCM ở `/hcm/`.

## Dịch vụ và quyền

| Biến phía máy chủ | Công dụng |
| --- | --- |
| GPT_OSS_BASE_URL, GPT_OSS_MODEL, GPT_OSS_API_KEY | Endpoint tương thích OpenAI có đường dẫn cơ sở kết thúc ở /v1. Mặc định openai/gpt-oss-120b, cũng chấp nhận gpt-oss-120b. API cần hỗ trợ chat/completions và JSON object. Dùng HTTPS, cho phép HTTP nếu upstream ở loopback. |
| STUDIO_PROXY_SECRET, STUDIO_IAM_ROLES | Bí mật chung với proxy và danh sách vai trò IAM phân cách bằng dấu phẩy. Bắt buộc với live và inference từ xa. |
| FUSION_METRICS_URL, FUSION_METRICS_TOKEN | Địa chỉ GET và bearer token chỉ đọc. Snapshot thiếu trường, sai số phần tử hoặc tỷ lệ không hợp lệ sẽ bị từ chối. |
| OCI_VECTOR_SEARCH_URL, OCI_VECTOR_TOKEN | Endpoint truy xuất ngữ cảnh của OCI AI Vector Search và bearer token. |
| SENTRY_DSN, STUDIO_ENV, STUDIO_RELEASE | Theo dõi giao dịch advisor.hop, decision, export, dispatch cùng agent_id và intent khi có DSN. Dispatch chỉ ghi nhận thao tác mở ứng dụng gửi. |

Bảo vệ cả website bằng proxy xác thực. Proxy phải loại bỏ các header X-Studio-Secret và X-Studio-Roles của client rồi ghi đè bằng giá trị máy chủ và vai trò IAM đã xác minh. Chặn truy cập trực tiếp đến origin. Vai trò chỉnh trong UI là metadata của manifest. Chính sách truy cập thật do proxy và danh sách vai trò máy chủ kiểm soát. Token, API key và DSN không đưa vào Git hoặc dùng tiền tố VITE_. Phiên bản DEV không thay thế kiểm soát phân quyền từng bản ghi và audit tập trung.

Template mode dùng quy tắc phân loại và mẫu cố định. Hướng dẫn tự do và prompt riêng cần endpoint GPT. Trước khi bật model, xác minh endpoint được phép nhận prompt, cấu hình agent, các chỉ số và ngữ cảnh. API chỉ tiếp nhận kết quả văn bản và ID agent trong danh mục. Khi có lỗi gọi model, UI báo lỗi. Số token do endpoint cung cấp và độ trễ trả trong sự kiện result. Xem [đánh giá Smart Allocation](reports/evaluation.md) để phân biệt đo bộ quy tắc với benchmark LLM.

## Đóng gói và triển khai

- **Oracle Linux 9 trên OCI**. Tạo gói bằng `bash deploy/runbook.sh build`. Khi máy đích có SSH và sudo phù hợp, dùng `bash deploy/oci.sh opc@HOST 22 fusion-studio.tar.gz`. Script cài Podman nếu thiếu, dùng Quadlet, kiểm tra các route và quay lại image trước nếu kiểm tra thất bại. Dịch vụ fusion-studio.service lắng nghe loopback cổng 3000. Cấu hình biến riêng cho dịch vụ bằng tệp môi trường được bảo vệ.
- **Terraform**. Thư mục infra yêu cầu Terraform 1.12+, provider OCI, hai bucket riêng tư cho state và manifest, cùng quyền hạn chế theo prefix. Sao chép backend.hcl.example thành backend.hcl, điền cấu hình và chạy `terraform -chdir=infra init -backend-config=backend.hcl`, `terraform -chdir=infra validate` và `terraform -chdir=infra plan` với TF_VAR_namespace và TF_VAR_artifact_bucket. Chỉ đặt edge khi đã có private gateway và HTTPS proxy thực thi IAM. Không đưa bí mật vào manifest hoặc state. Module không tạo tenancy, database, model endpoint hay tài khoản người dùng.
- **Vercel**. Dự án dùng vercel.json, Next.js, Vite và các hàm Python trong api/. Lệnh `npm run build:vercel` tạo dist và thay Smart Allocation bằng bản demo tĩnh vì SQLite cục bộ không lưu bền trên serverless. Chạy Docker nếu cần toàn bộ API của Smart Allocation. Cần cấu hình tài khoản, quyền dự án và gateway trước khi triển khai có dữ liệu thật.
