# Vận hành agent trong ứng dụng Fusion

## Từ Fusion Business Systems đến Builder

Mở `/systems/` và chọn ERP, SCM, HCM hoặc CX. Nút có mã hệ thống trong tiêu đề mở các lớp của Studio. Chọn biểu tượng bút chì để chỉnh sửa trong Builder. Với ứng dụng khác, mở **Application menu → Oracle Fusion Business Systems**, chọn một hệ thống rồi chọn **Link this draft**. Để bỏ liên kết, chọn **Unlink draft** trong cùng hộp thoại.

Chọn mã hệ thống → **Add section**, hoặc chọn **Add section** trong Builder. Chọn mẫu nghiệp vụ, đặt tên và cấu hình tác tử, widget, hành động và mẫu liên lạc. Chọn **Preview** để thử với bản ghi đang xem. Nút **Agent sections** trong workspace hiển thị toàn bộ mục theo thứ tự của Builder. Bút chì trên từng mục mở đúng cấu hình, kể cả khi nhiều mục dùng chung một tác tử. Các mục mới xuất hiện phía trên bảng nghiệp vụ mặc định. Nhân bản tạo mã mục riêng. Khi cần cập nhật bản phát hành, chọn **Publish → Confirm publish**.

- Bản nháp, cấu hình tác tử và phiên bản phát hành được lưu trong trình duyệt. **Preview** dùng bản nháp. Workspace dùng phiên bản đã phát hành cho hệ thống đó nếu có. Xuất JSON trước khi chuyển thiết bị.
- Trên SCM, chọn kho Hà Nội và mã CM65061. Khi dự phòng bằng 0, đề xuất là 22 sản phẩm. **Communications** tạo thư nháp để xem xét. Không có thư nào được gửi khi tải tệp.
- **Approvals** hiển thị các phiếu chờ duyệt. **Monitoring and Evaluation** hiển thị cả quyết định và mã giao dịch. Chọn một dòng để mở lại đúng bản ghi. Trình duyệt lấy trạng thái theo `runId`. Dữ liệu phiên trình duyệt không cấp quyền duyệt.
- Chỉ các phiếu của chủ phiên do máy chủ xác định được trả về từ `POST /api/fusion/applications?business=all` với nội dung `{"command":"history"}`. Các trường `appId` và `version` dùng để đối chiếu, không có giá trị cấp quyền. Ở chế độ proxy, dịch vụ kiểm tra riêng quyền Business Operator và Business Approver.
- Bốn workspace dùng bộ dữ liệu DEV trong `data/pillars.json`. Phiếu và mã giao dịch DEV được ghi vào kho dữ liệu của dịch vụ. Cấu hình mặc định dùng SQLite. Để triển khai trên tenant thật cần danh tính đã xác thực và kết nối nghiệp vụ được cấp quyền. Bản HTML độc lập không thực thi giao dịch.

## Tạo widget và quy trình từ Ask Oracle

Trong SCM, chọn Thảo Điền, dự phòng 0 và CM53068. Nhập **Tạo quy trình phân tích tồn kho song song và biểu đồ**. Với dữ liệu ban đầu, widget hiển thị 65 sản phẩm cho cả kho, trong đó CM53068 cần 24.

1. Chọn **Thêm vào bản nháp** để giữ widget, hoặc mở **Quy trình** và đặt tên kết quả cần đạt.
2. Chọn cách phân tích và nhấn **Kiểm thử**. Bốn ca chỉ đọc kiểm tra dữ liệu hợp lệ, thiếu dữ liệu, lỗi cần chuyển xử lý và yêu cầu ngoài phạm vi. Ba ca ngoại lệ dùng tín hiệu thử có kiểm soát.
3. Chọn **Lưu quy trình** để gắn hành động vào widget. Khi chạy, hệ thống giữ số liệu, mở đúng mục, chờ người duyệt, lập bản tin nháp và làm mới. Nếu phạm vi, dữ liệu hoặc cấu hình đổi trước khi duyệt, chạy lại để xem số liệu mới.
4. Để tạo phiếu mua DEV riêng, chọn **Xem xét** trong cuộc trò chuyện hoặc mở **Hành động**. Sau khi backend xác nhận phê duyệt, số lượng còn cần mua giảm xuống 41, số đã yêu cầu tăng lên 24. Tồn vật lý giữ nguyên cho tới khi nhập kho. Nếu bị ngắt kết nối, tra trạng thái theo mã lượt chạy.

Mỗi phân hệ có 12 mẫu phân tích trong `data/areas.json`. Các chỉ số có nhãn **Minh họa** sử dụng dữ liệu bổ sung cho DEV. API có kiểm soát phạm vi Fusion loại các chỉ số này khỏi kết quả. Mẫu phân tích là góc nhìn dữ liệu. Các giao dịch hỗ trợ được liệt kê ở mục **Đồng bộ bản ghi DEV**.

### Danh mục nghiệp vụ và dữ liệu

Mở biểu tượng lưới **Nghiệp vụ** trong workspace hoặc chọn **Thêm mục → Nghiệp vụ** trong Builder. Tìm theo tên tiếng Việt có hoặc không dấu, tên tiếng Anh hoặc tên chuyên gia. Tên chuyên gia là hồ sơ hướng dẫn được gắn với tác tử nền. Quyền của tác tử nền và phạm vi dữ liệu của phiên vẫn được kiểm tra.

`data/specialists.json` chứa 62 nghiệp vụ ERP, 100 nghiệp vụ SCM, 100 nghiệp vụ HCM và 100 nghiệp vụ CX. Mỗi chủ đề có mã riêng, bước kiểm tra và liên kết đến một trong 48 chỉ số. Một chỉ số có thể hỗ trợ nhiều chủ đề. Ví dụ, khi xem quản trị thuế, bút toán đang chờ chỉ là dữ liệu tham khảo. Hệ thống chưa có nguồn tờ khai thuế. Bản HTML ngoại tuyến cho phép xem danh mục. Hỏi đáp chuyên gia và tính EOQ cần backend.

Chạy `python3 -m control.catalog Fusion-Catalog.csv` ở thư mục gốc để kiểm tra liên kết và xuất từ điển UTF-8 cho Excel hoặc Jupyter. Một dòng tương ứng với một mã nghiệp vụ. Ghép chỉ số theo cặp `pillar`, `layer_id`. Không cộng lặp cùng chỉ số qua các chủ đề. Trường `source` phân biệt ví dụ bổ sung, kỳ tài chính và dữ liệu workspace. Tệp chỉ chứa định nghĩa. Bước đóng gói kiểm tra mã trùng, liên kết thiếu, bản dịch và kiểu widget.

Trong **SCM → Nghiệp vụ → Control Tower**, chọn dòng để hỏi theo SKU hoặc nhập ba tham số dương trong cùng hệ tiền tệ. Ví dụ `EOQ D=1200 S=50 H=3` cho kết quả 200 sản phẩm mỗi lần đặt, với giả định nhu cầu ổn định, không thiếu hàng và không chiết khấu theo lượng. D là nhu cầu năm, S là chi phí mỗi đơn, H là chi phí lưu kho mỗi đơn vị mỗi năm. Máy chủ chọn cỡ lô nguyên có chi phí thấp hơn trong hai số nguyên kề nghiệm liên tục. Kết quả mô phỏng tách khỏi đề xuất bổ sung hàng và không tạo phiếu. Thẻ **Dữ liệu và mô hình** mô tả vai trò các dịch vụ OCI và thuật toán tham khảo.

Với `advise`, truyền `topicId` để cố định chủ đề hoặc `previousTopicId` để nối câu hỏi tiếp theo trong cùng ngữ cảnh. Ví dụ `scm.cycle-counting`. Máy chủ đối chiếu mã chủ đề với phân hệ và `layerId`, lấy dữ liệu đã lọc theo quyền và trả về `specialist`, `topicId`, văn bản và widget. Mô hình ngoài chỉ nhận câu hỏi và mô tả nghiệp vụ khi được cấu hình. Không đặt thông tin nhạy cảm trong câu hỏi. Lệnh `evaluate` chỉ đọc.

### Hành động ưu tiên

Chọn **Hành động** rồi lọc Khẩn cấp, Tiếp theo hoặc Theo dõi. Mở **Vì sao cần xử lý** để đọc phạm vi, dữ liệu, quy tắc, đối chiếu giữa các góc nhìn chuyên môn và lựa chọn. Thử hỏi “Cần ưu tiên gì?” hoặc “Vì sao cần ưu tiên CM53068? Liên hệ ai?”. Thư gợi ý là bản nháp chỉnh sửa được, không tự điền địa chỉ hoặc gửi thư. Ẩn thẻ chỉ thay đổi danh sách cá nhân. Câu hỏi tổng quát vẫn tính cả việc chưa xử lý đã ẩn.

| Phân hệ | Quy tắc DEV | Đối chiếu |
| --- | --- | --- |
| ERP | Từ 1.000 giao dịch chờ, sau đó theo số lượng | Lô hiện tại với phần còn lại của kỳ |
| SCM | Hết hàng, rồi thiếu và không dịch chuyển từ ba ngày | Lượng thiếu của các mã cùng nhà cung cấp trong kho, trước dự phòng |
| HCM | Hồ sơ thiếu đánh giá được xem trước | Hồ sơ cùng phòng ban và ca, không chấm điểm nhân sự |
| CX | Xác suất dưới 30%, dưới 50%, còn lại theo dõi | Giá trị cơ hội trừ dự báo có trọng số, không phải tổn thất thực tế |

Đây là ngưỡng thử nghiệm trong `control/priorities.py`. Hai tên tác tử chỉ nguồn chuyên môn. Máy chủ đối chiếu các bản ghi đã lọc quyền bằng quy tắc xác định, không gửi chéo dữ liệu giữa các phòng ban. Tác vụ mở trong `load.priority.items` và câu trả lời dùng cùng một phép tính. Việc được duyệt xong rời danh sách khi đã có mã giao dịch, riêng sửa một trường sẽ tính lại ưu tiên.

### Sửa dữ liệu bằng Ask Oracle

Trong HCM mở **Nghiệp vụ → Nhân sự và ca làm**, trong CX mở **Nghiệp vụ → Cơ hội**. Có thể chọn trường, nhập giá trị hoặc hỏi trực tiếp trong workspace và Builder đã gắn đúng phân hệ. Thử “Đổi ca của Lisa Fabian thành chiều”, “Đổi phòng ban thành Kỹ thuật”, “Đặt chiết khấu 5%”, “Đổi xác suất thành 70%”, “Sửa giá trị thành 10,50 triệu USD” hoặc “Đổi thời hạn hợp đồng thành 24 tháng”.

Máy chủ chỉ nhận một thay đổi hợp lệ trên bản ghi được chọn. `advise` trả về `change` với tên trường, giá trị cũ và mới, số phiên bản. Chọn **Trình duyệt** gọi `start`. Sau hai bước `advance`, phiếu chờ `approve` hoặc `reject`. Quyết định được kiểm tra trong giao dịch cơ sở dữ liệu. Phiên bản cũ phải được kiểm tra lại. Nếu mất phản hồi, tra cứu `status` theo `runId`, không tạo lượt mới.

Trong môi trường có IAM, ngoài quyền chạy, người đề xuất cần đặc quyền ứng dụng `HCM_WORKSPACE_EDIT` hoặc `CX_WORKSPACE_EDIT` do proxy tin cậy gán. Tách người duyệt, kiểm tra phạm vi dòng lần nữa và chặn tài khoản tự động sửa các trường này. DEV cục bộ cho phép tự thử cả hai vai trò. Thay đổi lưu theo chủ sở hữu trên kho DEV. Không ghi trực tiếp vào tenant Fusion. Sự kiện `refresh` từ GET `/api/fusion/applications?business=cx&watch=1` với Accept `text/event-stream` chỉ báo cần đọc lại. Luồng giới hạn theo phiên và phân hệ, trong từng tiến trình. Trình duyệt đối chiếu định kỳ khi kết nối bị ngắt hoặc chạy nhiều bản sao.

### Phân tích HCM và CX

Trong **Nghiệp vụ → Phân tích**, thử sửa dãy số và gửi đến Ask Oracle. Trong 27 mục có 16 phép phân tích kịch bản, một phép phân cụm cơ hội theo giá trị, hai chế độ tra cứu từ khóa trên danh mục nghiệp vụ và tám mục yêu cầu tích hợp. Các phương pháp gọn trong `control/scenarios.py` dùng cho thử nghiệm. ARIMA dùng bước ngẫu nhiên có độ trôi, SARIMA dùng dự báo mùa vụ đơn giản, uplift là chênh lệch tỷ lệ thử nghiệm, cảm xúc dùng từ khóa. Bộ phân bổ tuyến tính giải trường hợp hai nhóm, lịch ca tránh xếp liên tiếp. Tra cứu danh mục chưa kết nối kho chính sách nội bộ. XGBoost, Random Forest, Isolation Forest, TFT và embedding yêu cầu kiểm định dữ liệu và mô hình bên ngoài. Không dùng kết quả để ra quyết định tuyển dụng, xếp hạng nhân viên hoặc tính lương. Các giao dịch lương, thuế và bảo hiểm cần hệ thống lương được xác minh theo địa phương.

Khi đóng gói, mỗi tệp `Fusion-Data-*.zip` chứa HTML ngoại tuyến mở đúng phân hệ, từ điển CSV, bản ghi và quy tắc JSON của phân hệ đó cùng mã kiểm tra SHA-256. HTML là ứng dụng chung có thể chuyển phân hệ. Dữ liệu đóng gói chỉ đến từ bộ mẫu được quản lý trong Git.

### API cho quy trình

Gửi JSON bằng POST đến `/api/fusion/applications?business=scm`. Các giá trị khác là `erp`, `talent` và `cx`. Dùng mã bản ghi từ `load` của người dùng hiện tại.

```json
{"command":"advise","question":"Tạo biểu đồ tồn kho song song","recordId":"CM53068","site":0,"buffer":0,"locale":"vi-VN"}
```

Kết quả gồm `text`, `widget` với `layerId`, `patternId`, chuỗi số liệu và tổng, cùng `analysis` và `stateRevision`. Chỉ lưu định nghĩa hiển thị vào bản nháp. Khi mở lại, ứng dụng đọc số liệu theo phạm vi hiện hành.

```json
{"command":"evaluate","layerId":"inventory","recordId":"CM53068","site":0,"buffer":0,"pattern":"mixed","scenario":"normal"}
```

Phân tích hỗ trợ `chain` để đọc và tổng hợp, `parallel` để tính tổng và cực đại đồng thời, `iterate` để chọn các dòng dương, `switch` để dừng khi tổng không dương và `mixed` để kết hợp. Mỗi kết quả ghi trạng thái, các bước và thời gian xử lý. Các ca thử có tên `normal`, `missing`, `failure` và `unexpected`. Phép phân tích chỉ đọc. Tạo hoặc quyết định phiếu đi qua API riêng, kiểm tra quyền và phiên bản của phiếu.

Mặc định `STUDIO_ADVISOR_MODEL=local` phân loại theo từ khóa và tạo câu trả lời từ dữ liệu DEV. Trên hạ tầng riêng có xác thực proxy, dùng cấu hình trong `fusion-agent-mvp/compose.business.yaml` của kho mã nguồn. Chọn `openai`, `glm`, `gemini` hoặc `oci`. Dùng tham chiếu OCI Vault trong cấu hình máy chủ theo [hướng dẫn đồng bộ](../docs/Workspace-Sync.md). Khi bật, nhà cung cấp nhận câu hỏi nguyên văn, ngôn ngữ và danh mục chỉ số. Hãy kiểm tra chính sách dữ liệu trước khi bật. Backend tự tính số liệu, kiểm tra loại widget và giới hạn kết quả theo quyền. Mô hình không nhận token Fusion hay quyền thực hiện giao dịch.

## Sáu khối trong thanh bên

Mở thanh bên bằng biểu tượng bảng bên cạnh nút toàn màn hình. Chuyển giữa các khối giữ nguyên kho và dòng nghiệp vụ. Chọn biểu tượng cơ sở dữ liệu → **Save version** để lưu một bản riêng trên máy chủ. Chọn một phiên bản để mở bản sao trong Builder. **Publish** cập nhật bản phát hành trong trình duyệt.

| Khối | Dữ liệu và hành vi |
| --- | --- |
| Ask Oracle | Lệnh `ask` tìm theo tên hoặc mã trong dữ liệu DEV, trả về bản ghi để dựng câu trả lời. Không gọi LLM bên ngoài. |
| Tóm tắt | Hiển thị tổng toàn kho hoặc toàn phân hệ và giá trị của dòng đang chọn. Bộ lọc cục bộ của bảng không đổi tổng này. |
| Mục tác tử | Chọn mục để tìm nó trên canvas. **Sửa trong Builder** mở đúng mã mục. |
| Tiện ích | Dùng cùng dữ liệu và loại hiển thị đã lưu trong Builder. Chọn **Add widget** để thêm loại khác. |
| Hành động | **Review action** tạo phiếu DEV cho bản ghi. Quyền tạo và duyệt do máy chủ xác định. **Run workflow** trên thẻ dùng trình mô phỏng Builder. |
| Liên lạc | Soạn bản nháp từ bản ghi và mẫu đã chọn. Có thể tải xuống hoặc in PDF. Không tự gửi thư. |

API đọc dùng `POST /api/fusion/applications?business=scm` với nội dung `{"command":"blocks","site":1,"recordId":"CM65061","buffer":0}`. Đổi phân hệ thành `erp`, `talent` (HCM) hoặc `cx` và dùng mã trả về bởi lệnh `load`. Cùng API nhận lệnh `ask` kèm trường `question`. Cả hai lệnh chỉ đọc. Lệnh `start` có thể mang `sectionId` để truy vết. Lặp lại cùng `runId` cho một mục khác bị từ chối. Kết quả lưu và đọc phiên bản chứa trường `blocks` liên kết mã mục, loại tiện ích, quy trình và kênh.

Danh sách Hành động hiển thị tối đa năm việc mỗi lượt. Tìm kiếm trong HCM và CX xét tất cả bản ghi. Nút × lưu lệnh `dismissReminder` với `reminderId` theo mẫu `review:CM65061` hoặc `email:CM65061`. Nút chuông dùng `restoreReminders`. Cả hai nhận `stateRevision` từ `load` và chỉ ghi tùy chọn của chủ phiên trong phân hệ và kho đang xem. Việc ẩn một nhắc việc không gửi thư, không tạo, duyệt hay bác bỏ một giao dịch.

Khi bật xác thực proxy, thành viên nhóm Studio với vai trò **Business Viewer**, **Business Operator** hoặc **Business Approver** chỉ truy cập API nghiệp vụ trong phạm vi vai trò. Lưu và đọc phiên bản yêu cầu quyền **Studio Designer** và quyền tài nguyên tương ứng. Quyền thiết kế không cấp quyền tạo hoặc phê duyệt phiếu. DEV cục bộ sử dụng một phiên thử nghiệm với cả hai quyền nghiệp vụ.

## Đồng bộ bản ghi DEV

Dịch vụ lấy dữ liệu khởi tạo từ `data/pillars.json` và lưu phần thay đổi vào `studio_business_state` theo chủ phiên, phân hệ và kho. Lệnh `load` ghép hai nguồn cho workspace và Builder. Các lệnh `blocks` và `ask` đọc cùng bản ghi. Đóng trình duyệt hoặc đổi phiên DEV có thể làm thay đổi chủ phiên. Khi dùng proxy, chủ phiên là danh tính đã xác thực.

| Hệ thống | Sau khi máy chủ chấp nhận phê duyệt |
|---|---|
| ERP | Lưu số giao dịch đã xử lý cho nhóm ngoại lệ trong kỳ, đưa số còn chờ của nhóm về 0. Các sổ vẫn mở. |
| SCM | Lập yêu cầu mua, lưu số đã yêu cầu và giữ nguyên tồn kho thực tế. |
| HCM | Ghi nhận đánh giá của người đang chọn và lưu các nhóm, kế hoạch liên quan. Không duyệt bản cũ khi kế hoạch đã đổi. |
| CX | Tạo việc theo dõi cho người phụ trách cơ hội. Tệp CSV có trạng thái và mã giao dịch. |

Kết quả và mã giao dịch được ghi cùng phiếu duyệt trong một giao dịch cơ sở dữ liệu. Mỗi bản ghi trong bộ dữ liệu DEV này được xử lý một lần theo phạm vi trên. Bấm **Receipt** để xem lại. Từ chối giữ nguyên dữ liệu. Lưu kế hoạch và bố trí nhân sự HCM qua `createPlan`, `assignPlan` và `place` cần quyền Operator và mã phiên bản hiện hành. Khi gặp xung đột, tải lại trước khi sửa. Nếu cần thay đổi một đề xuất chờ duyệt, từ chối đề xuất cũ rồi tạo lại.

Dùng SQLite cho DEV cục bộ. Khi nâng cấp môi trường ADB đã cấp phép, chạy migration của dự án để tạo bảng trạng thái trước khi đổi lưu lượng. Định nghĩa cho cài mới nằm trong `control/schema.sql`. Không tự chạy lại các phiếu đã duyệt trước bản nâng cấp. Không có lệnh nào ở đây ghi vào sổ cái, kho, hồ sơ nhân sự hoặc CRM trên tenant Fusion thật.

## Chạy tác tử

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

## Không gian làm việc và bộ nhớ hội thoại

Trong Applications, mở Build chat và chọn dấu ba chấm. Bộ nhớ ngắn hạn giữ tối đa 12 lượt trong khung hiện tại. Khi chọn bộ nhớ dài hạn, ứng dụng đọc các lượt đã lưu trong phạm vi tài khoản, ứng dụng, vai trò, nguồn dữ liệu, phiên bản dữ liệu và ngôn ngữ hiện tại. Câu tiếp theo sử dụng tối đa ba lượt trước cùng chế độ. Đóng khung rồi chọn lại bộ nhớ dài hạn để tiếp tục. Chuyển về ngắn hạn ngừng lưu. Chọn xóa hội thoại đã lưu để xóa bản trên máy chủ.

Máy chủ lưu các cặp văn bản đã hoàn tất. Lịch sử không khôi phục quyền duyệt, mã phiên hoặc yêu cầu chạy công cụ. Đừng nhập bí mật hoặc dữ liệu nhạy cảm. Mỗi tài khoản có tối đa 64 phạm vi. Bản ghi hết hạn sau 7 ngày kể từ lần lưu gần nhất và được dọn khi có yêu cầu bộ nhớ tiếp theo. Trong DEV, quyền truy cập dựa trên cookie 8 giờ của trình duyệt. Token và trạng thái chạy của gateway hết hạn sau 15 phút và được dọn mỗi phút. Tắt container gateway sẽ mất trạng thái chạy đang giữ trong RAM.

## Lưu phiên bản và kết nối riêng

Mở Workspace storage từ thanh điều hướng hoặc Application versions từ menu ứng dụng. SQLite dùng volume DEV. Tệp SQLite mới được tạo với quyền 0600. Máy chủ chỉ báo loại ổ đĩa khi Linux cung cấp thông tin, nên mục Volume có thể xuất hiện khi lớp ảo hóa che thiết bị. CPU hiển thị trong hộp thoại là CPU mà máy chủ nhận diện. Trên máy Mac Intel và Apple Silicon, chạy lệnh Docker Compose từ README.txt để Docker chọn kiến trúc của image nền. Không dùng thư mục .wheels của x86 trên ARM.

Với ADB, dùng tài khoản schema owner áp dụng control/schema.sql một lần khi tạo mới. Khi nâng cấp, chạy python -m control.migrate bằng job được phê duyệt với STUDIO_ADB_MIGRATE=approved. Cấp quyền cần thiết cho tài khoản runtime trên STUDIO_CHAT_MEMORY. Đặt WORKFLOW_STORE=adb, ADB_DSN, ADB_USER, ADB_PASSWORD, ADB_WALLET_PASSWORD và ADB_WALLET_DIR qua kho bí mật và mount wallet chỉ đọc. Bật proxy IAM tin cậy với STUDIO_PROXY_SECRET. Giới hạn STUDIO_ADB_POOL_MAX từ 1 đến 8 kết nối mỗi tiến trình. Cấu hình compose.adb.yaml dùng 4, tự thu hồi kết nối nhàn rỗi sau 60 giây theo cơ chế của driver. Không có kết nối dự phòng sang SQLite khi ADB lỗi.

Để sao lưu bản đã chọn sang Object Storage, build image studio với INSTALL_OCI=true, cấp instance principal quyền tạo và đọc object trong tiền tố workspaces/ của bucket riêng. Cấu hình OCI_REGION, STUDIO_OBJECT_NAMESPACE, STUDIO_OBJECT_BUCKET và proxy IAM. Chọn Save version trước khi nhấn biểu tượng lưu bản sao. Máy chủ tạo object một lần và đọc lại để xác minh. Khi mở bản sao, máy chủ kiểm tra quyền hiện tại và đối chiếu bản lưu với phiên bản gốc trong cơ sở dữ liệu. Chat, wallet và token không thuộc nội dung sao lưu. Chỉ lưu cấu hình ứng dụng không chứa bí mật. Thiết lập chính sách vòng đời và lưu giữ của bucket theo yêu cầu tổ chức.

## Robotics

Mở Robotics từ thanh điều hướng để xem đội robot minh họa hoặc tải JSON trạng thái. Với nguồn thật, dùng compose.robotics.yaml làm lớp bổ sung cho triển khai có IAM. Đặt ROBOTICS_FEED_DIR thành thư mục riêng chỉ chứa status.json trên VM. Dịch vụ thu thập của VM ghi tệp bằng thao tác thay thế nguyên tử. Máy chủ chỉ đọc tệp, không nhận lệnh điều khiển thiết bị. Tài khoản cần cả quyền thiết kế Studio và nhóm Robotics. Trình duyệt cập nhật mỗi 15 giây khi mở màn hình, đánh dấu ngoại tuyến khi dữ liệu cũ hơn 60 giây.

Ví dụ định dạng với timestamp là số giây Unix. Mỗi tệp có tối đa 64 thiết bị và 32 KiB.

```json
{"timestamp":1780000000,"units":[{"id":"AMR-01","zone":"A1","battery":87,"state":"Ready"}]}
```

## Ask Oracle và OCI Speech

Chọn logo Oracle để đổi phạm vi hoặc công cụ. Khi nhập văn bản, hai nút hiện ra cạnh mũi tên gửi. Nút kẹp giấy đọc tệp UTF-8 dạng TXT, MD, CSV hoặc JSON tối đa 64 KB ngay trên thiết bị. Bạn có thể sửa nội dung trước khi chèn. Nội dung đã chèn trở thành một phần của yêu cầu khi bạn bấm gửi.

OCI Speech nhận MP3, WAV, FLAC, M4A, MP4 hoặc MOV tối đa 32 MB mỗi lần. Chỉ nút Chép lời mới tải tệp lên. Một tệp tạo một yêu cầu nhận dạng với mô hình WHISPER_MEDIUM và tự phát hiện ngôn ngữ. Thao tác kiểm tra lại sử dụng cùng mã công việc. Đóng hộp thoại ngừng chờ trên trình duyệt. Tác vụ đã gửi lên OCI vẫn có thể tiếp tục chạy và phát sinh phí.

Để kích hoạt, dùng image có OCI SDK sau proxy IAM của Fusion, xác thực người dùng Studio Designer thuộc nhóm Studio. Thêm file_transcribe vào STUDIO_OCI_OPERATIONS. Cấu hình OCI_REGION, OCI_AI_COMPARTMENT_ID, OCI_STORAGE_NAMESPACE, OCI_MEDIA_BUCKET và OCI_RESULT_BUCKET. Cấp quyền tối thiểu cho instance principal để tạo và đọc tác vụ Speech, tạo đối tượng trong studio-input/ và liệt kê, đọc kết quả trong studio-results/. Cấp quyền dịch vụ Speech đọc đầu vào và ghi đầu ra. Dùng bucket riêng, cấu hình chính sách tự xóa tệp theo yêu cầu bảo mật trước khi bật. Chỉ dùng vùng hỗ trợ mô hình và loại tệp cần thiết.

Mã tra cứu gắn với người dùng trên một tiến trình trong tối đa một giờ. Dùng định tuyến theo phiên nếu triển khai nhiều bản sao. Bản DEV độc lập không gửi tệp ra dịch vụ ngoài.

## Workspace ERP, SCM, HCM và CX

Chọn **Hệ thống nghiệp vụ** và mở phân hệ. Thanh trên cùng và khung Ask Oracle giữ nguyên vị trí. Cuộn trong thẻ để đọc nội dung dài. Đặt con trỏ trên khoảng trống giữa các thẻ để cuộn cả vùng làm việc. Dùng Tab và phím mũi tên để đọc từng vùng có tiêu điểm. Trên điện thoại, đóng thanh bên bằng × để trở lại bảng đang xem.

### Cấp quyền ở môi trường có IAM

Bản DEV mặc định chỉ dùng dữ liệu minh họa, tách theo phiên. Không công khai bản này hoặc đưa dữ liệu thật vào tệp mẫu. Các thay đổi và phiếu DEV chỉ ghi vào kho ứng dụng. Tích hợp bên dưới dùng Fusion GET để giới hạn bản ghi, chưa gửi giao dịch tới ERP, SCM, HCM hoặc CX.

1. Trong Policy, chọn nhóm ERP, SCM, HCM hoặc CX. Xuất JSON sau khi kiểm tra các quyền tài nguyên độc lập. Người quản trị duyệt và gắn tệp tương ứng vào thư mục chỉ đọc của dịch vụ Python, ví dụ `/run/policies/SCM.json`. Bản nháp trên trình duyệt không cấp quyền. Mỗi nhóm cần một tệp. Không lưu token vào cấu hình.
2. Thêm tệp `<nhóm>.resource.json` cho mỗi nhóm được bật. Ánh xạ khóa `site:recordId` của dữ liệu minh họa tới mã duy nhất phía Fusion, tối đa 256 mã. Chẳng hạn, với HCM, tệp `HCM.resource.json` có dạng sau.

```json
{"path":"/hcmRestApi/resources/11.13.18.05/workers","field":"PersonNumber","records":{"0:0":"1001","0:1":"1002"}}
```

3. Đặt `STUDIO_BUSINESS_POLICY_DIR` trỏ đến thư mục đã gắn. Đặt `STUDIO_FUSION_ORIGIN` là gốc HTTPS của tenant, không kèm đường dẫn. Với Compose riêng sau IAM, thêm `-f fusion-agent-mvp/compose.business.yaml` sau tệp compose.adb.yaml và đặt `STUDIO_BUSINESS_POLICY_DIR` thành đường dẫn tuyệt đối trên máy chủ.
4. Chỉ cho phép IAM proxy tin cậy truy cập gateway. Proxy phải xóa header X-Studio-* và X-Fusion-* do trình duyệt gửi, xác thực danh tính, kiểm tra chữ ký, issuer, audience, thời hạn và ràng buộc token cho từng yêu cầu trước khi đặt lại các header. Gửi cùng bí mật `STUDIO_PROXY_SECRET` tối thiểu 32 ký tự cho proxy, gateway và dịch vụ. Dùng TLS giữa các máy. Đặt X-Studio-Subject, X-Studio-Teams (ví dụ Studio,SCM), X-Studio-Roles, X-Studio-Actor, X-Studio-Trigger và X-Studio-Secret. X-Fusion-Token-Subject phải khớp subject. X-Fusion-User-Token là token truy cập của người hoặc dịch vụ đang chạy. Không ghi các header này vào log.

| Quyền trong SCM | Giới hạn |
| --- | --- |
| Studio Designer | Quyền từng phân hệ và từng tài nguyên trong cấu hình đã duyệt. Thiết kế không cấp quyền chạy. |
| SCM Viewer | Đọc dữ liệu được phép. |
| SCM Employee, SCM Manager, SCM Administrator | Cần bật đúng persona trong run. |
| SCM Approver | Phê duyệt yêu cầu đang chờ của người khác trong phạm vi Fusion. |
| SCM Monitor | Lịch sử chi tiết của mình. Xem các lượt khác cần thêm Studio Designer và All runs. |
| SCM Automation | Chỉ một vai trò với Actor Service và đúng subject. Trigger REST, Email hoặc Schedule phải được bật. Schedule cần thêm X-Fusion-Privileges chứa ORA_DR_BATCH_JOB_MANAGER_DUTY. |

Thay SCM bằng ERP, HCM hoặc CX cho các phân hệ tương ứng. Người dùng có Actor User và Trigger Manual. Mỗi lần đọc, chạy, duyệt và xem lịch sử đều yêu cầu Fusion trả về mã bản ghi được phép. Nếu thiếu cấu hình, thiếu token hoặc Fusion từ chối thì không mở rộng phạm vi. Không dùng tài khoản quản trị thay thế.

Chạy `python -m unittest discover -s tests -p 'test_operating.py'` để kiểm tra hai danh tính, bản ghi ngoài phạm vi, quyền tài khoản dịch vụ, duyệt tách người và giới hạn lịch sử bằng API thử nghiệm. Khi kết nối tenant, kiểm tra lại ánh xạ và các trường hợp này bằng danh tính thử đã được cấp quyền thực.

## Trung tâm hành động

Trong một workspace, chọn **Hành động → Trung tâm hành động**. Có thể mở ngay một việc từ **Vì sao cần xử lý → Mở quy trình**. Thao tác này giữ đúng bản ghi tại kho đang xem. Trong danh mục nghiệp vụ, nút **Mở quy trình** chọn trước chủ đề. Bản HTML ngoại tuyến hỗ trợ tính thử và xuất JSON. Bản có máy chủ hỗ trợ phê duyệt, lưu hồ sơ, xuất PDF và phân tích.

| Phân hệ | Chủ đề | Quy trình theo nhóm | Ví dụ |
| --- | ---: | ---: | --- |
| ERP | 62 | 6 | Đối chiếu tổng nợ và tổng có |
| SCM | 100 | 10 | Tính lượng thiếu theo tồn kho và mục tiêu của mã hàng |
| HCM | 100 | 10 | Rà soát giờ làm và hồ sơ đào tạo |
| CX | 100 | 10 | Chuyển đổi khách hàng, lập báo giá, tiếp nhận yêu cầu hỗ trợ |

Mỗi chủ đề dùng tác tử và chỉ dẫn trong `data/specialists.json`, sau đó dùng quy tắc của nhóm trong `control/decision_rules.py`. Mỗi phiếu ghi nguồn, trường nhập, kết quả, mức ưu tiên và phiên bản. Kiểm tra lại các giá trị minh họa. Ngoài luồng báo giá, kết quả là hồ sơ rà soát trong DEV. Ví dụ, duyệt rà soát bảng lương chỉ ghi nhận kết quả kiểm tra. Việc tính và trả lương thuộc hệ thống payroll được cấp quyền.

### Thử một báo giá trong CX

1. Chọn Quản lý bán hàng, điền tên khách hàng, nhu cầu, sản phẩm và điều kiện thương mại. Thử SaaS, 10 đơn vị, 12 tháng, ngân sách 300 triệu đồng, chiết khấu 5%. Số tiền sau giảm là 136.800.000 đồng.
2. Chọn **Phân tích và kiểm tra**. Quy tắc DEV chặn mức giảm trên 20%, biên lợi nhuận dưới 20% và giá vượt ngân sách. Sửa số liệu để xem lại. Trước khi duyệt, máy chủ đối chiếu lại giá và bản ghi nguồn.
3. Chọn **Gửi phê duyệt**. Có thể tải lại trang, mở lại **Phiếu duyệt** và tìm phiếu theo trạng thái. Phiếu được duyệt tạo hồ sơ khách hàng, đầu mối, cơ hội và báo giá. Chỉ khi đã đánh dấu đồng ý nhận liên hệ mới có thư nháp. Người dùng có thể tải PDF và thư nháp. Hệ thống không gửi thư.
4. Khi đã đối chiếu hợp đồng, nhập mã và đánh dấu xác nhận. Đây là xác nhận thủ công. Hệ thống không xác minh chữ ký số. Trong cùng một giao dịch, máy chủ tạo đơn SCM, thuê bao CX và hóa đơn ERP ở trạng thái nháp. Mở **Bản ghi** trong từng workspace để đối chiếu. Với hồ sơ DEV, bản ghi chia sẻ xuất hiện ở điểm mặc định của SCM. Khi ủy quyền qua Fusion, hệ thống giới hạn hiển thị theo phạm vi bản ghi của từng người và chặn đọc chéo phân hệ khi chưa có ánh xạ.

### Dữ liệu, API và quyền

Dùng `POST /api/fusion/applications?business=cx` với `command` là `center` và `operation` thuộc `list`, `preview`, `submit`, `approve`, `reject`, `sign`, `pdf`, `analyze`. Các mã khác là `erp`, `scm`, `talent`. Mỗi phiếu có một runId gồm 32 ký tự hex. Gửi lại cùng mã khi thử lại. Nộp phiếu cần stamp từ bản xem trước, duyệt và xác nhận cần revision hiện hành. Sau xung đột 409, lấy lại danh sách. Xem `tests/test_decision_center.py` để đối chiếu hợp đồng API và phép thử từ chối.

Ở DEV cục bộ, một phiên có thể mô phỏng các vai trò. Khi có IAM, người tạo cần quyền chạy và quyền sửa workspace. Người duyệt cần quyền duyệt và phải khác người tạo. Chỉ người tạo có quyền sửa mới được xác nhận hợp đồng. Loại trừ tài khoản tự động. Nhật ký theo quyền giám sát. Tác tử và LLM không được cấp quyền ghi qua hội thoại.

SQLite tự khởi tạo khi chạy DEV. Với ADB mới, quản trị viên chạy `control/schema.sql` một lần. Khi nâng cấp, dùng job có quyền quản lý schema và `STUDIO_ADB_MIGRATE=approved python -m control.migrate` với cấu hình ADB sẵn có. Không đặt quyền DDL trong máy chủ ứng dụng. Schema có nhật ký phiếu và 44 bảng FS_ gồm 24 đối tượng nghiệp vụ, 9 bảng dùng chung, 9 bảng tác tử cùng 2 bảng giá và mua sắm. Khóa ngoại gồm cả mã phân vùng. Phiên DEV sử dụng mã chủ phiên làm mã phân vùng. Cần ánh xạ tenant và mã khách hàng chính thức trước khi nhập dữ liệu thực. Bản thử nhận diện khách hàng theo tên chuẩn hóa trong cùng phân vùng. Các bảng quan hệ nhận bản ghi tạo bởi quy trình hiện có. Chúng không tự tải dữ liệu từ Oracle SaaS.

Trong **Phân tích**, nhập số liệu tổng hợp để chạy dự báo theo sai số kiểm tra cuốn chiếu, hồi quy, phân cụm, kiểm tra bất thường và tối ưu ngân sách. Phân loại, tìm kiếm và hỏi đáp tra cứu danh mục nghiệp vụ bằng TF-IDF. Có thể tích hợp mô hình đã cấu hình với STUDIO_ADVISOR_MODEL. Dữ liệu phân tích là kịch bản nhập vào. Chưa có mô hình huấn luyện trên dữ liệu doanh nghiệp. Ask Oracle truyền kết quả bằng SSE sau khi kiểm tra quyền và nội dung trả về. Chỉ kết quả máy chủ xác nhận mới làm thay đổi trạng thái phiếu.
