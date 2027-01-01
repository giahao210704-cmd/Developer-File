# Fusion Business Systems · Trung tâm điều hành

Trong **Fusion Business Systems**, chọn **Trung tâm điều hành** của từng phân hệ. Trong một workspace đang mở, dùng nút hình hai ô bên cạnh tên phân hệ hoặc chọn **Tiện ích**. Nút **Không gian làm việc** đưa bạn về màn hình gốc. Thanh hỏi cố định phía trên và các thẻ có vùng cuộn riêng.

| Workspace | Đường dẫn | Nhóm | Widget |
|---|---|---:|---:|
| ERP | /erp/?view=command | 7 | 28 |
| SCM | /scm/?view=command | 10 | 40 |
| HCM | /talent/?view=command | 10 | 40 |
| CX | /cx/?view=command | 10 | 40 |

## Dùng thử

1. Trong ERP, nhập “Phân tích doanh thu và chi phí tháng này”. Với bộ minh họa, doanh thu T6 là 8,4 tỷ ₫, lợi nhuận hoạt động 2,1 tỷ ₫ và chi phí hoạt động 6,3 tỷ ₫. Các mốc T1–T6 là kỳ dữ liệu trong bộ minh họa.
2. Chọn Công nợ phải trả, nhập INV-002 vào ô lọc của bảng rồi mở dòng. Chọn CSV để tải dữ liệu của widget. Bộ lọc tìm dòng chỉ thay đổi bảng trên màn hình. Bản xuất gồm toàn bộ các dòng của widget trong khoảng kỳ đã chọn.
3. Trong SCM, đổi kho và mở Tồn kho. Kiểm tra số thực tế và điểm đặt lại trước khi mở quy trình. Với HCM, xem chênh lệch cung cầu lao động. Với CX, chọn một nhánh phễu bán hàng.
4. Trong chi tiết, chọn **Mở quy trình** để xem biểu mẫu nghiệp vụ liên quan. Xác minh bản ghi, điền thông tin, tính thử rồi gửi duyệt nếu có quyền. Số liệu tổng hợp không được tự chuyển thành đầu vào ghi sổ. Chỉ giao dịch hoàn tất ở backend mới tạo mã kết quả.
5. Mở **Xuất và trao đổi**. PDF và PowerPoint tải về máy. Email và SMS tạo tệp nháp. Các nút này không tự gửi tới người nhận.

## Mười hai lớp triển khai

| Lớp | Điểm tích hợp |
|---|---|
| 01 Trải nghiệm | Next.js, React, TypeScript, Inter, giao diện Redwood, điều hướng trong fusion/store.ts |
| 02 Workspace | BusinessWorkspace.tsx, bốn route và sidebar sáu phần dùng chung |
| 03 Hiển thị | fusion/widget-engine, ECharts SVG, TanStack Table, Motion, chế độ giảm chuyển động |
| 04 Khung tác tử | Intelligence đọc ngữ cảnh, Visualization chọn mẫu, Outreach tạo bản nháp, Execution mở quy trình |
| 05 Studio | AI Agent Studio, chủ đề song ngữ và cấu hình vai trò, công cụ, phiên bản hiện có |
| 06 Runtime | Ask Oracle chọn widget theo tiêu đề Việt hoặc Anh trong ngữ cảnh. Backend trả dữ liệu đã xác thực và SSE. Câu hỏi nghiệp vụ khác đi qua bộ tư vấn sẵn có |
| 07 Nghiệp vụ | control/pillars.py và control/widgets.py chiếu dữ liệu từ kho, nhân sự, kỳ kế toán và bán hàng |
| 08 Thực thi | DecisionCenter, state machine, phân quyền, phê duyệt và nhật ký nghiệp vụ |
| 09 AI và phân tích | Tính tất định theo mốc dữ liệu. Các chuỗi dự báo minh họa có thể thay bằng đầu ra mô hình do ETL nạp. Không huấn luyện mô hình OCI trong bản này |
| 10 Tích hợp | REST, SSE, ETL có kiểm tra phiên bản. Gateway mô hình của ứng dụng cũ vẫn tách khỏi đường đọc widget |
| 11 Dữ liệu | RunStore, SQLite trên DEV hoặc ADB qua python-oracledb và wallet mTLS ở backend |
| 12 Hạ tầng | Container DEV, CI, Terraform và khai báo OCI của dự án. Cần xác thực tại môi trường đích trước khi triển khai OCI |

## Hợp đồng hiển thị

Mỗi phần tử trong data/widgets.json mô tả một nhóm. Mỗi định nghĩa con có ID, mẫu, chủ đề, tác tử, nguồn logic, đơn vị, phiên bản, khoảng làm mới, hành động và quyền đọc. Bảy mã patternId dùng hợp đồng nội bộ lấy cảm hứng từ Oracle. Không dùng tệp này như schema nhập trực tiếp của một tenant Oracle.

Mười bước dùng chung là định nghĩa, đọc nguồn, tạo nhận định, xác thực, biến đổi, hiển thị, chuyển động, tương tác, hành động và quản lý vòng đời. Các biểu đồ tổng quan là phép chiếu lại từ 148 định nghĩa. Chỉ ghép số cùng kỳ và cùng nguồn. Dữ liệu mẫu nằm riêng trong control/widget_samples.json. Nhãn **Bản ghi DEV** chỉ các bản ghi minh họa có thể thay đổi trong phiên. Nhãn **Quy trình** dùng cho hồ sơ do ứng dụng quản lý. Thiếu dữ liệu hoặc sai hợp đồng có trạng thái riêng.

Ứng dụng gửi POST /api/fusion/applications?business=erp với JSON, ví dụ sau dùng phiên đã có quyền.

~~~json
{"command":"widgets","operation":"analysis","widgetId":"erp.overview.revenue","recordId":"INV","site":0,"locale":"vi-VN"}
~~~

Bỏ operation và widgetId để nhận tất cả widget được cấp phép. Với analysis, đặt Accept thành text/event-stream để nhận context, delta và done. Mã nguồn của công cụ và câu lệnh SQL không được phép lấy từ yêu cầu. Dùng bộ lọc theo vai trò ứng dụng bên cạnh xác thực ở máy chủ.

## Dữ liệu và quyền

- Tạo bảng trên cơ sở dữ liệu đã có schema Studio bằng lệnh python -m control.migrate trong môi trường backend được cấp quyền. Máy mới dùng control/schema.sql. Cấu hình ADB theo docs/Jupyter-ADB.md. Không đưa wallet hay khóa vào gói web.
- Với IAM, xác thực qua gateway và kiểm tra quyền nghiệp vụ của từng người bằng Fusion. Giới hạn theo chủ thể, phân hệ, kho và mã bản ghi. Dịch vụ nhập chỉ nhận ownerId đã được tính phía máy chủ từ danh tính đã xác minh. Chủ thể phải duy nhất giữa các tenant. Không dùng chung cấu hình hay schema giữa tenant có namespace chủ thể trùng nhau.
- X-Fusion-Privileges do proxy tin cậy cấp, ví dụ erp.overview.revenue.read hoặc ERP_WIDGET_READ cho toàn phân hệ. Không cho trình duyệt tự khai các header tin cậy. Khi ghép lợi nhuận với doanh thu, máy chủ cần quyền trên cả hai. Phiên ủy quyền không tự nhận các số mẫu của bộ widget. Quyền thiết kế, chạy và duyệt vẫn riêng biệt. Tài khoản máy bị chặn tại đường đọc widget.
- STUDIO_WIDGET_FACT lưu snapshot đã chọn theo owner, phân hệ, site, record, widget. Một snapshot của một widget chỉ chứa các điểm thuộc phạm vi bản ghi đó. STUDIO_WIDGET_ACCESS ghi sự kiện đọc, phân tích, yêu cầu xuất và nạp, không lưu nội dung chat. Áp dụng thời hạn lưu của tổ chức cho nhật ký.
- Chạy python -m control.widget_ingest path/to/batch.json để kiểm tra, thêm --apply để ghi trong một giao dịch. Chỉ chạy bằng tài khoản ETL tin cậy. Mỗi phần tử cần ownerId băm 64 ký tự hex, site, recordId hợp lệ theo mapping hiện có, widgetId, revision nguyên tăng dần, version bằng 1.0.0, unit khớp cấu hình và points. Mỗi điểm cần label và value hữu hạn. changeListWidget cần thêm baseline, sankeyWidget cần target, giá trị dương và đồ thị không chu trình. Một batch chứa tối đa 1.000 snapshot và mỗi snapshot tối đa 200 điểm. Bản ghi sai hoặc phiên bản cũ hủy cả giao dịch.
- M là triệu VND, USD là triệu USD, n là số đếm, d là ngày, h là giờ, % là phần trăm, x là hệ số. Dữ liệu nguồn phải được chuẩn hóa trước khi nạp. Chỉ đặt baseline của doanh thu ERP nếu đó là chi phí hoạt động được phép xem trong cùng bản ghi.
- Các thay đổi workflow được đọc lại qua SSE và truy vấn có cache theo ngữ cảnh. Với ETL ngoài tiến trình, nút làm mới truy vấn ngay, ứng dụng còn tự kiểm tra định kỳ. Trình duyệt đóng widget sẽ giải phóng biểu đồ, listener và cache truy vấn không dùng.

## Kiểm tra

Chạy npm run lint, npm run build và python -m unittest discover -s tests -v. Bộ kiểm thử kiểm tra toàn bộ danh mục, danh tính, phạm vi, tính nhất quán của số liệu, rollback khi nạp, drill-down, export, luồng Ask Oracle và màn hình nhỏ. Gói DEV được tạo bằng npm run release:frontend -- --with-runtime. Tệp HTML độc lập dùng dữ liệu minh họa, không chứa phiên IAM và không ghi giao dịch thật.
