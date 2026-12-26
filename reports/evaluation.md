# Kết quả DEV · Smart Allocation

Runbook đã chạy 21 kiểm thử thành công, gồm kiểm thử Python, tích hợp HTTP và luồng Chromium. Các bài kiểm tra gateway dùng phản hồi giả lập. Bộ kiểm thử dùng cơ sở dữ liệu tạm.

| Nguồn cung | Đáp ứng | Thiếu cam kết | Kết quả |
|---:|---:|---:|---|
| 10.000 | 76,9% | 0 | Còn 3.000 đơn vị cần bổ sung |
| 9.200 | 70,8% | 0 | Còn 3.800 đơn vị cần bổ sung |
| 6.000 | 46,2% | 440 | Khóa phê duyệt, cấp theo tỷ lệ cam kết |
| 13.000 | 100% | 0 | Đáp ứng đủ nhu cầu |

## Kết quả đo

Bộ tính Python trên máy DEV đạt 400/400 lượt khớp ba chỉ tiêu kiểm chứng gồm tổng thiếu, thiếu cam kết và số tài khoản được đáp ứng đủ. Bốn kịch bản lặp 100 lần. P50 là 0,1366 ms và P95 là 0,2882 ms. Đây là độ trễ của một lần tính với 12 dòng mẫu. Phép tính tiêu thụ 0 token và 0 AI unit, chưa tính chi phí máy chủ. Dữ liệu gốc ở [baseline.json](baseline.json).

## Lựa chọn theo node

| Node | Chế độ đã chạy | Tiêu chí đánh giá khi có kết nối |
|---|---|---|
| Trigger, tải snapshot, kiểm tra quyền | Python và JSON | Đúng phiên bản và đơn vị nghiệp vụ |
| Tồn kho, hợp đồng, khách hàng | Ghép bản ghi và tính số nguyên | Tổng thiếu, thiếu cam kết, số tài khoản được cấp đủ |
| Chính sách, phân bổ | ALLOC-01, Python | Giữ giới hạn tồn kho, quota và thứ tự ưu tiên |
| Đề xuất | Quy tắc với bộ kiểm tra mã hành động | Mã và số lượng phải khớp. Quay về chính sách khi OCI lỗi hoặc trả sai |
| Báo cáo | Mẫu PDF, Excel, PowerPoint | Kiểm tra đủ ba chỉ tiêu và soát nội dung |
| Phê duyệt và nhật ký | Người dùng và SQLite | Một quyết định trên mỗi phiên bản. Từ chối ghi đè khi xung đột |

Chưa có kết quả gọi model thực trong tenancy, chưa có giá hoặc AI units của OCI. Chưa thể xếp hạng LLM. Công cụ tools/benchmark.py cho phép chạy bộ câu hỏi theo từng node với các ID và giá được xác minh. Bộ đo tự động chấm trường có cấu trúc. Cần đánh giá riêng độ rõ ràng của diễn giải và độ phù hợp nghiệp vụ trên dữ liệu đã được duyệt.
