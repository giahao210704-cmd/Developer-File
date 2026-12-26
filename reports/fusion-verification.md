# Báo cáo kiểm thử Oracle AI Agent Studio

## Workflow Agent, Prompt Composer và kết nối ADB

Bản DEV dùng image `fusion-studio:3498066966ed` trên cổng 3004, giữ nguyên volume `oracle-studio-dev-data`. Container cũ `oracle-studio-rollback-98df33b` được giữ ở trạng thái dừng.

| Hạng mục | Kết quả |
| --- | --- |
| Runbook | Cài theo khóa phụ thuộc, ESLint, TypeScript, Vite, Next.js và 89/89 bài kiểm thử đạt. |
| Rê chuột trên sơ đồ | Trước khi sửa, thử 4 lần vào và ra khỏi node ghi nhận 8 khung hình mất đường nối. Sau khi sửa, Chromium trên bản triển khai chạy 3 lượt qua 10 node và các cổng kết nối. Cả 9 đường nối vẫn hiện trong 329 khung hình quan sát, không có khung hình ẩn node hoặc đổi kích thước và vị trí cổng. |
| Ô prompt | Tại 1440 × 900, chênh lệch tâm logo và tâm dòng đầu là 0 px trên US, VN, Japan và UAE. Kiểm thử riêng ở 1080 và 390 px kiểm tra bố cục và chữ nhiều dòng. |
| ADB | Kiểm thử cục bộ trình đọc TNS của python-oracledb, chỉ chấp nhận TCPS, kiểm tra tên máy chủ, IAM và lỗi dịch vụ. Các kết nối Oracle trong bộ kiểm thử dùng phản hồi giả lập. Container thử nghiệm từ chối khởi động khi cấu hình ADB thiếu quyền proxy. |
| Kiểm tra triển khai | Container healthy, 26 trang con trả HTTP 200. Hai quản lý DEV được kiểm tra lại với phạm vi riêng. API kiểm tra kho báo SQLite đọc được. Bản HTML được nạp vào trang trống vì trình duyệt chặn URL file trực tiếp. |

Máy Cloud DEV và container chưa nhận được biến kết nối và wallet ADB tại thời điểm xác minh. Chưa kết nối cơ sở dữ liệu thật hay triển khai máy OCI. Xem [hướng dẫn kết nối và kiểm tra](../docs/Workflow-Control.md#chuẩn-bị-autonomous-ai-database).

## Team Management và giao diện đa ngôn ngữ

| Kiểm tra | Kết quả |
| --- | --- |
| Runbook | Cài đặt từ package-lock, ESLint, hai cấu hình TypeScript, Vite và Next.js đều đạt. `RUN_TESTS=1 bash deploy/runbook.sh build` hoàn thành 82/82 bài kiểm thử. |
| Phân quyền | 5 bài cho bộ điều hợp HCM. Đã kiểm tra phiên hết hạn, đổi quản lý, thiếu ngữ cảnh, chủ thể khác nhau, header trùng lặp, quyền không phù hợp, trường yêu cầu ngoài danh sách và xử lý các phản hồi từ Fusion giả lập. Không có token dịch vụ dự phòng. |
| Giao diện | 11 bài Chromium trong test_redwood và 15 bài trong test_fusion_ui. Đã kiểm tra tra cứu từ Ask Oracle, phiên bị từ chối, kết quả cũ bị xóa, mẫu tài liệu liên kết với Communication, bốn ngôn ngữ, RTL, điều hướng và trình biên tập. |
| Ngôn ngữ | 3 bài backend trong test_languages cho Payables, chuyển ngôn ngữ, lịch sử và tra cứu chính sách phúc lợi. Bộ phân loại GPT-OSS được kiểm tra bằng phản hồi giả lập. |
| Triển khai | Container `oracle-studio-dev` cổng 3004, image `fusion-studio:1e8804657dbb`, người dùng 65534, trạng thái healthy. Giữ volume `oracle-studio-dev-data` và container cũ `oracle-studio-rollback-b2b3252` đang dừng. |
| HTTP sau triển khai | 26 trang con trả 200. Kiểm tra phiên chưa đăng nhập, hai phạm vi DEV cho 1001 và 2001, từ chối vai trò do trình duyệt gửi, đăng xuất và chỉ thị no-store. |
| HTML ngoại tuyến | Chromium của môi trường chặn URL file. Kiểm tra bằng cách nạp trực tiếp nội dung HTML vào trang trống. Kết quả cho phép và từ chối khớp dữ liệu mẫu. |

Đây là kiểm thử DEV. Các API bên ngoài, SSO, ACL hàng dữ liệu trên Fusion, ví ADB và endpoint GPT-OSS thật chưa được xác minh. Xem [tài liệu tích hợp và các bước kiểm tra tenant](../docs/Identity-Propagation.md).

## Kết quả bản DEV trước khi bổ sung Team Management

| Kiểm tra | Kết quả |
| --- | --- |
| Cài đặt | Node.js 24, npm ci theo package-lock.json, Python 3.12, môi trường ảo .venv và pip check |
| Phân tích tĩnh | npm run lint và hai cấu hình strict TypeScript đạt |
| Build | Next.js App Router xuất tĩnh, ghép với Studio cũ và đóng gói thêm HTML độc lập |
| Kiểm thử | 68/68 bài đạt trong lượt chạy runbook với `python3 -m unittest discover -s tests -v`. Có 8 bài kiểm tra Workflow Control, 5 bài Chromium cho giao diện mới, 15 bài Chromium cho Builder, 5 bài về trợ lý, 5 bài về nguồn dữ liệu và 30 bài kiểm tra các mô-đun liên quan |
| Nguồn GitHub | So sánh byte của data/CallAPI.json với CallAPI tại [commit c1ae94f](https://github.com/giahao210704-cmd/fusion-agentic-app-mvp/tree/c1ae94f8a20f7cc7f2a4360f24efcd285a675af6) trùng khớp |
| Docker | Container `oracle-studio-dev` chạy bằng UID 65534 ở cổng 3004, trạng thái healthy. Đã chuyển dữ liệu quyết định sang volume riêng, kiểm tra SQLite integrity_check và đối chiếu toàn bộ bản ghi |
| HTTP | 17 trang và 3 API (trạng thái, phân bổ và lịch sử workflow) trả 200 trên cổng 3004. Nguồn GitHub trả PO-1001. Hai nhóm chạy đúng với quyền mô phỏng phù hợp. API trợ lý trả 403 cho cả hai khi chưa gán quyền |
| Lưu trữ | Đã thử tạo ứng dụng từ PO-1001, duyệt tóm tắt, xuất JSON và mở lại phiên bản đã phát hành trên trình duyệt. Cũng đã thử tài liệu HTML độc lập bằng cách cung cấp nội dung tệp cho Chromium qua HTTP giả lập với tất cả API trả 404. Trình duyệt quản lý chặn truy cập URL file trực tiếp |

## Bản DEV theo yêu cầu 26C

- Đã triển khai image `fusion-studio:74860d794376` với volume `oracle-studio-dev-data`. Container trước đó `oracle-studio-rollback-4d0b9f4` được dừng và giữ lại để khôi phục.
- Đã kiểm tra trên dịch vụ cổng 3004, xuất và nhập lại mẫu Payables, chạy truy vấn hóa đơn và xác nhận yêu cầu tiếp tục từ phiên khác bị từ chối (403). Tám ảnh kiểm tra trên Chromium ở chiều rộng 1440 và 390 px không ghi nhận lỗi JavaScript.

- Lưu trữ phiên SQLite, kiểm tra quyền nhóm, ngăn tiếp tục phiên khác và phát hiện revision cũ. Có kiểm thử cấu hình driver mTLS bằng mock, từ chối kết nối khi thiếu wallet và chặn chuyển sang SQLite nếu ADB không phản hồi.
- Kiểm tra Prompt Composer, SSE, lựa chọn ngữ cảnh, lịch sử gần đây, gửi câu hỏi từ Ask Oracle đến Payables Agent, kéo node, Undo/Redo, Auto layout, nhánh sai, Mock output, Breakpoint, Step, Continue và duyệt trong Approvals.
- Kiểm tra checklist quyền và đánh giá sáu truy vấn mẫu. Chỉ đánh giá quy tắc mô phỏng, không đo độ chính xác của mô hình thật.
- Bản HTML độc lập được thử qua Chromium với API giả lập trả 404. Trang chủ, tạo workflow, breakpoint, chạy từng bước và Ask Oracle đều hoạt động.
- Chưa kết nối tenant, chưa cấp quyền hoặc chạy security job thật. Tài liệu 26C của Oracle bị chặn HTTP 403 khi đối chiếu. Mã quyền và tên job cần xác minh. Xem [hướng dẫn vận hành](../docs/Workflow-Control.md).

## Tình huống đã kiểm tra

- Tìm Learning Creation Assistant trong Tools → AI Agent Studio. Sao chép, tạo REST trigger, kiểm tra kiểu dữ liệu, biểu thức sai và payload lỗi. Chặn Publish team khi chưa duyệt. Thay đổi bản nháp giữ nguyên cấu hình đã phát hành. Sau khi tải lại, Ask Oracle gọi phiên bản đã phát hành.
- Kiểm tra Benefit Policy Advisor theo ba mã BEN-101, BEN-205 và BEN-318, chuyển chuyên viên khi thiếu căn cứ và xử lý lời chào. Tắt Retrieve hoặc dùng tham chiếu quyền không đúng làm kiểm thử bị chặn. Nội dung soạn thảo lấy từ kết quả có trích dẫn.
- Kéo worker vào nhóm trợ lý và chọn lại trong Ask Oracle. Kéo agent vào thẻ, hoàn tác, chuyển giữa các loại hiển thị, gắn quy trình đã lưu. Đã xem các màn hình ở độ rộng 1440, 1280 và 390 px bằng Chromium. Không có lỗi JavaScript trong luồng chụp màn hình.
- Xuất và nhập lại tệp mẫu Executive Decision Support bằng bản HTML chạy qua HTTP giả lập, các API trả 404. Sau khi Publish, câu hỏi tiếng Việt về bảo hiểm nhận được BEN-101.

## Tệp mẫu kiểm tra

- [Payables Agent](Payables-Invoice-Inquiry.json) cung cấp workflow tám bước với hai nhánh kết thúc sớm.
- [Executive Decision Support](Fusion-Executive-Decision-Support.json) gồm 6 thẻ, 2 bản phát hành trợ lý, 1 action tái sử dụng và 4 mẫu liên lạc.
- [Bản nháp bán lẻ](Fusion-Retail-Manifest.json) có 5 thẻ, 20 agent và chuỗi từ trigger đến action.
- [Bản nháp mua hàng](Fusion-PO-1001.json) gắn Procurement Agent vào thẻ dữ liệu GitHub. Giá trị 12.500 USD so với ngưỡng mô phỏng 10.000 USD. COO duyệt việc soạn báo cáo. Không thay đổi trạng thái nguồn.
- Cả bốn bản có `authorization` là `deny-external`. Dùng **Studio menu → Import application** để đưa mẫu vào ứng dụng.

## Những phần chưa xác minh với hệ thống bên ngoài

- Hugging Face Hub và Dataset Viewer trả HTTP 403 từ môi trường đang chạy. Đã kiểm thử cấu trúc phản hồi rows bằng bộ dữ liệu nhỏ trong unit test, trường hợp không có dữ liệu, lỗi HTTP và kiểm soát URL. Chưa nhập dữ liệu thực từ Hub. Xác minh lại sau khi cấp quyền mạng và xác định dataset, config và split.
- GitHub cung cấp một bản ghi, hai đường dẫn mẫu và tên miền giữ chỗ YOUR_ORDS_HOST. Hàm đọc header và lines đã kiểm thử bằng mock. Cần endpoint, tài khoản chỉ đọc và xác thực IAM phía máy chủ. Dữ liệu ORDS không được đưa vào JSON.
- Vai trò của Builder, Ask Oracle, kết quả model, phê duyệt, thông báo và thực thi API là mô phỏng. Không có số đo chi phí, chất lượng hay độ trễ của LLM thật. Không thực hiện ghi vào Oracle hoặc gửi thông tin cho người nhận.
- Kiến trúc trong README mô tả mã nguồn của prototype. Không có truy cập hệ thống nội bộ Oracle để xác nhận tương đương, cài đặt vào tenant hoặc chứng nhận tương thích manifest.
