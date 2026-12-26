# Agentic Apps với Jupyter và Oracle Autonomous Database

Trong **Applications → New Application**, chọn phân hệ và nguồn dữ liệu. Hai ô mặc định là **All modules** và **Vietnam retail network**. Trên điện thoại, hai ô tự xuống hàng khi thiếu chỗ. Bản HTML mở trực tiếp dùng mẫu ngoại tuyến. Bản có máy chủ hỗ trợ **Ask Oracle → Retail intelligence** (Phân tích bán lẻ).

## Đường đi của dữ liệu

| Bước | Thành phần | Quyền và kết quả |
|---|---|---|
| Xuất | DataFrame tổng hợp, `notebooks/retail_export.ipynb` | Ghi CSV nguyên tử vào thư mục riêng. Không chạy notebook trong pipeline. |
| Nạp | `python -m control.retail_sync` | Kiểm tra tệp trước khi mở kết nối. Chỉ ghi khi chỉ định đích và `--apply`. |
| Lưu | `control/retail_feed.sql` | Một phiên bản hiện hành trong STUDIO_RETAIL_FEED, khóa hàng và đọc kiểm tra trong cùng giao dịch. SHA-256 dùng để nhận biết nội dung trùng, không thay cho xác thực nguồn. |
| Truy vấn | `control/storage.py` và `control/http.py` | Proxy IAM xác thực, kiểm tra team và vai trò. Máy chủ đọc dữ liệu tổng hợp, lọc thành phố rồi trả về trình duyệt. |
| Hỏi đáp | `POST /api/fusion/retail/ask` | Người dùng chọn Retail intelligence. GPT-OSS tùy chọn chỉ nhận câu hỏi và ngôn ngữ. Máy chủ kiểm tra tên chỉ số, tính kết quả và đối chiếu phiên bản. |
| Ứng dụng | Generator, Canvas, Workflow | Dùng chung nguồn. Khi phiên bản thay đổi trong lúc chờ duyệt, luồng dừng và cần chạy lại. |

## 1. Xuất từ Jupyter

Đặt thư mục gốc dự án trong `PYTHONPATH`, đặt `RETAIL_EXPORT_PATH` tới tệp ngoài Git, ví dụ `/srv/studio-export/retail.csv`. Dùng thư mục riêng đã có, chỉ cho tài khoản chạy notebook ghi. Trong notebook đang chứa DataFrame tổng hợp `df`, chạy ô mã trong [mẫu](../notebooks/retail_export.ipynb). Tệp xuất dùng UTF-8 và có đúng sáu cột theo thứ tự sau.

```csv
district,city,revenue_bn,stock_risk,readiness,fulfilment
Quận 1,Hồ Chí Minh City,12.4,6,94,87
Hoàn Kiếm,Hà Nội,9.3,4,92,88
Hải Châu,Đà Nẵng,5.2,2,95,93
```

- Tối đa 64 KiB và 1–100 quận có tên duy nhất. Thành phố phải khớp một trong ba tên trên. Xuất đầy đủ các quận cần phục vụ mỗi lần. Thành phố vắng dữ liệu sẽ báo lỗi.
- Doanh thu tính bằng tỷ VND với tối đa hai chữ số thập phân. Số SKU rủi ro là số nguyên. Tỷ lệ nhân sự và hoàn tất đơn hàng là số nguyên từ 0 đến 100. Hai tỷ lệ tổng hợp là trung bình cộng theo quận. Các chỉ tiêu ngoài bốn đại lượng này như dự báo, số cửa hàng và kế hoạch là ước tính DEV.
- Chỉ xuất dữ liệu đã kiểm tra và được phép chia sẻ với toàn bộ nhóm Studio. Bộ lọc thành phố là lựa chọn hiển thị. Chưa có phân quyền theo từng quận. Tránh đưa thông tin cá nhân vào tên quận hoặc câu hỏi.
- Không đưa tệp, đầu ra notebook hay wallet vào kho công khai hoặc artifact. Thư mục Jupyter và runner phải cùng đọc được bản xuất. Tệp được tạo ở chế độ 0600, vì vậy cần ánh xạ cùng UID khi gắn ổ chỉ đọc.

## 2. Thử nghiệm độc lập

Dùng Python 3.12 và cài `python -m pip install -r requirements.txt` tại thư mục gốc. Lệnh đầu chỉ kiểm tra. Lệnh thứ hai ghi vào SQLite DEV riêng. Chạy lại cùng tệp trả về `unchanged`.

```bash
python -m control.retail_sync "$RETAIL_EXPORT_PATH"
WORKFLOW_STORE=sqlite python -m control.retail_sync "$RETAIL_EXPORT_PATH" --target sqlite --db /tmp/studio-retail-dev.sqlite3 --apply
```

## 3. Kết nối ADB bằng mTLS

1. Trên máy chạy Python, xác nhận DNS của host trong TNS hoạt động và TCP tới cổng TCPS của wallet được phép. Gắn thư mục chứa `tnsnames.ora` và `ewallet.pem` dưới dạng chỉ đọc ngoài kho. Khóa riêng trong wallet xác thực máy khách. Trình điều khiển cần thêm tài khoản DB và mật khẩu. Khóa ký API OCI có mục đích khác.
2. Schema owner áp dụng [schema cơ sở](../control/schema.sql) cho cơ sở mới. Chỉ áp dụng [bảng nguồn Jupyter](../control/retail_feed.sql) một lần nếu đã có các bảng Studio. Không chạy lại phần khởi tạo trên schema đang dùng.
3. Tách hai tài khoản. Runtime cần SELECT trên STUDIO_RETAIL_FEED và quyền hiện có trên bảng ứng dụng và workflow. Tài khoản đồng bộ cần SELECT và UPDATE trên ba cột revision, payload, updated_at của STUDIO_RETAIL_FEED. Cấu hình private synonym cùng tên tới bảng của owner nếu khác schema.
4. Đặt `WORKFLOW_STORE=adb`, `ADB_DSN` là alias trong wallet, `ADB_WALLET_DIR` là đường dẫn thư mục. Cấp `ADB_USER`, `ADB_PASSWORD` và `ADB_WALLET_PASSWORD` qua kho bí mật riêng cho mỗi tiến trình. Không truyền giá trị mật khẩu qua dòng lệnh.
5. Sau khi duyệt tệp, chạy dưới tài khoản ghi. Mỗi bản xuất thay thế toàn bộ bản hiện hành. Để khôi phục, nạp lại tệp xuất đã duyệt trước đó lưu riêng.

```bash
python -m control.retail_sync "$RETAIL_EXPORT_PATH" --target adb --apply
```

6. Dưới tài khoản đọc của ứng dụng, chọn `STUDIO_RETAIL_SOURCE=jupyter` và chạy `python -m control.check`. Lệnh kiểm tra kết nối, quyền đọc và nội dung. Khi ADB mất kết nối hoặc bản dữ liệu sai, API báo lỗi. Giá trị mặc định `sample` dùng bảng mẫu tách biệt.
7. Cấu hình proxy IAM trước khi khởi động, chặn truy cập trực tiếp vào cổng backend. Proxy phải xóa mọi tiêu đề `X-Studio-*` từ phía khách và đặt `X-Studio-Secret` khớp `STUDIO_PROXY_SECRET`, `X-Studio-Subject`, `X-Studio-Teams` chứa Studio và `X-Studio-Roles` chứa Studio Designer hoặc Studio Explorer. Giới hạn tần suất yêu cầu ở proxy. Docker dùng `ADB_WALLET_HOST_DIR` trên host và mount vào `/run/adb`.
8. Để bật phân loại câu hỏi qua GPT-OSS-120B, đặt `RETAIL_LLM=gpt-oss-120b`, `GPT_OSS_BASE_URL` tới dịch vụ HTTPS tương thích OpenAI có đường dẫn `/v1` và `GPT_OSS_API_KEY` ở backend. Mặc định là `local`, nhận biết từ khóa Anh, Việt, Nhật và Ả Rập. Không cho mô hình thực thi SQL, chạy mã hoặc sửa dữ liệu.

## 4. CI/CD

Quy trình `.github/workflows/agentic-retail.yml` chạy kiểm tra mã, build, kiểm thử trình duyệt và tạo gói runtime trên nhánh tính năng. Bước đồng bộ cần nhánh main, cờ bật riêng và môi trường được bảo vệ. Push lên nhánh tính năng không cấp quyền ghi ADB.

- Cấu hình môi trường GitHub `retail-adb` chỉ cho main, có người duyệt và chặn tự duyệt. Cấp `ADB_WRITER_USER`, `ADB_WRITER_PASSWORD`, `ADB_WALLET_PASSWORD` qua secrets của môi trường và đặt biến `ADB_DSN`.
- Chỉ bật khi có runner dùng một lần trong VCN thuộc nhóm `studio-retail-vcn`, nhãn `retail-sync`, khóa quyền chạy vào đúng tệp workflow ở main. Cài sẵn Python 3.12 và oracledb 3.4.1. Mount CSV và wallet chỉ đọc vào `/run/jupyter/retail.csv` và `/run/adb`. Không gắn runner có quyền riêng vào tác vụ pull request công khai.
- Đặt biến kho `RETAIL_SYNC_ENABLED=true` sau khi có đủ các biện pháp trên. Chạy thủ công với `apply=false` trước, sau đó duyệt chạy với `apply=true`. Cờ tùy chọn `RETAIL_NIGHTLY=true` lên lịch 02:23 giờ Việt Nam, vẫn chịu kiểm soát môi trường. Tắt các cờ để dừng.
- Với kho cá nhân không hỗ trợ cô lập runner group, giữ các cờ tắt. Có thể chạy lệnh bước 3 trên máy OCI riêng sau khi kiểm tra phiên bản mã đã qua CI. Không đưa wallet lên máy chạy CI công khai.
