import { useState } from 'react'
import { t } from './business'
import { keywords } from './areaData'
const services = [
  ['OCI Autonomous AI Database', 'Inventory, orders and production', 'Tồn kho, đơn hàng và sản xuất'],
  ['Oracle AI Vector Search', 'Contract and SOP retrieval', 'Tìm hợp đồng và quy trình chuẩn'],
  ['OCI Generative AI', 'Agent reasoning and orchestration', 'Suy luận và điều phối tác tử'],
  ['OCI Data Science', 'Forecasting and optimization', 'Dự báo và tối ưu'],
  [
    'Oracle Machine Learning',
    'In-database analytics and AutoML',
    'Phân tích và AutoML trong cơ sở dữ liệu',
  ],
  ['OCI Compute VM', 'Application and agent runtime', 'Chạy ứng dụng và tác tử'],
  ['OCI Object Storage', 'Documents and images', 'Chứng từ và hình ảnh'],
  ['OCI Streaming', 'Operational event intake', 'Tiếp nhận sự kiện vận hành'],
  [
    'OCI Data Integration',
    'Data extraction, transformation and loading',
    'Trích xuất, chuyển đổi và nạp dữ liệu',
  ],
  ['OCI API Gateway', 'API routing and controls', 'Định tuyến và kiểm soát API'],
  ['OCI Functions', 'Serverless tasks', 'Tác vụ phi máy chủ'],
  ['OCI IAM', 'Identities and permissions', 'Danh tính và phân quyền'],
  ['OCI Vault', 'Credential protection', 'Bảo vệ thông tin xác thực'],
  ['OCI DevOps', 'Build and delivery', 'Đóng gói và triển khai'],
  ['OCI Monitoring', 'Service health and alarms', 'Giám sát và cảnh báo'],
]
const models = [
  [
    'XGBoost',
    'Demand from price, sales and promotions',
    'Dự báo nhu cầu từ giá, doanh số và khuyến mãi',
  ],
  ['ARIMA / SARIMA', 'Seasonal demand history', 'Dự báo nhu cầu theo mùa'],
  ['LSTM', 'Time series forecasting', 'Dự báo chuỗi thời gian'],
  ['Temporal Fusion Transformer', 'Multivariate planning', 'Hoạch định nhiều biến'],
  ['Linear Programming', 'Resource allocation under constraints', 'Phân bổ nguồn lực có ràng buộc'],
  ['Mixed Integer Programming', 'Production schedules and lot sizes', 'Lịch sản xuất và cỡ lô'],
  [
    'Vehicle Routing Problem',
    'Routes, capacity and time windows',
    'Tuyến, tải trọng và khung giao hàng',
  ],
  [
    'Economic Order Quantity',
    'Order sizing in Control Tower',
    'Tính lượng đặt hàng trong Control Tower',
  ],
  ['Isolation Forest', 'Outliers in operational data', 'Phát hiện bất thường trong vận hành'],
  ['Computer Vision', 'Visual defect inspection', 'Kiểm tra lỗi bằng hình ảnh'],
  ['Survival Analysis', 'Equipment lifetime', 'Tuổi thọ thiết bị'],
  ['Reinforcement Learning', 'Policy evaluation in simulation', 'Đánh giá chính sách trong mô phỏng'],
]
export function ServiceGuide() {
  const [term, search] = useState('')
  return (
    <div className="serviceGuide">
      <input
        type="search"
        placeholder={t('Find a use case', 'Tìm theo mục đích sử dụng')}
        aria-label={t('Search services and models', 'Tìm dịch vụ và mô hình')}
        value={term}
        onChange={(e) => search(e.target.value)}
      />
      <small>
        {t(
          'Architecture reference. Only EOQ runs in Control Tower.',
          'Danh mục kiến trúc. Control Tower hiện hỗ trợ tính EOQ.',
        )}
      </small>
      <div>
        {[services, models].map((list, i) => (
          <section key={i}>
            <h3>{i ? t('Models & algorithms', 'Mô hình và thuật toán') : 'OCI'}</h3>
            {list
              .filter((row) => keywords(row.join(' ')).includes(keywords(term)))
              .map(([id, en, vi]) => (
                <div key={id}>
                  <b>{id}</b>
                  <span>{t(en, vi)}</span>
                </div>
              ))}
          </section>
        ))}
      </div>
    </div>
  )
}
