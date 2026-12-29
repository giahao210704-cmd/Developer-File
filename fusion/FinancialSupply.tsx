import { sectionTitle } from './systemLink'
import { useState } from 'react'
import { ChevronRight, PackageOpen } from 'lucide-react'
import data from '../data/pillars.json'
import type { Context } from './BusinessWorkspace'
import { label, t } from './business'
import { locale } from './locale'
export function Art() {
  return (
    <svg className="bizArt" aria-hidden viewBox="0 0 480 250">
      <defs>
        <pattern
          id="grain"
          width="12"
          height="17"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(-24)"
        >
          <path
            d="M1 2l1 3m4 6l2 2m1-10v3"
            fill="none"
            stroke="#064547"
            strokeOpacity=".22"
            strokeWidth="2"
          />
        </pattern>
        <pattern
          id="leaves"
          width="25"
          height="42"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(-25)"
        >
          <path
            d="M12 0Q-8 24 12 42Q32 17 12 0M12 0v42"
            fill="none"
            stroke="#fffae8"
            strokeOpacity=".35"
          />
        </pattern>
        <linearGradient id="copper">
          <stop stopColor="#d49a58" />
          <stop offset="1" stopColor="#945532" />
        </linearGradient>
      </defs>
      <path fill="#bdd9ce" d="M11-13Q-8 111 159 134L430 2Z" />
      <path fill="url(#grain)" d="M11-13Q-8 111 159 134L430 2Z" />
      <path fill="#9cc5b3" d="M438 115C326-17 197-5 123 62C39 138 85 240 167 227Q276 205 438 115" />
      <path fill="url(#copper)" d="M181 136C142 72 295 67 358-16H487V145Q360 236 181 136" />
      <path fill="#eac991" d="M283 0C234 17 239 67 288 104C335 140 432 166 487 167V-6Z" />
      <path fill="url(#leaves)" d="M283 0C234 17 239 67 288 104C335 140 432 166 487 167V-6Z" />
      <path fill="#cc93a0" d="M381-10Q387 97 490 139V-10Z" />
    </svg>
  )
}
const money = (v: number, pct: boolean) =>
  pct ? v.toFixed(1) + '%' : '$' + (v >= 1000 ? (v / 1000).toFixed(2) + 'B' : v + 'M')
function Comparison({ margin }: { margin?: boolean }) {
  const revenue = data.accounts[1].amounts
  const gross = revenue.map((r, i) => r - data.accounts[2].amounts[i])
  const rows = margin
    ? [
        ...data.accounts.slice(1),
        { id: 'gross', amounts: gross, name: 'Gross Margin', vi: 'Lợi nhuận gộp' },
        {
          id: 'rate',
          amounts: gross.map((g, i) => (g / revenue[i]) * 100),
          name: 'Gross Margin %',
          vi: 'Biên lợi nhuận gộp',
        },
      ]
    : data.accounts.slice(0, 1)
  return (
    <div className="bizTable" data-pattern="comparison.table">
      <table>
        <thead>
          <tr>
            {[
              t('Metric', 'Chỉ số'),
              data.periods[0],
              data.periods[1],
              'MoM',
              data.periods[2],
              'YoY',
            ].map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            function delta(i: number) {
              const v = (r.amounts[0] / r.amounts[i] - 1) * 100
              return (
                <em className={v > 0 !== ['VAL', 'COGS'].includes(r.id) ? 'gain' : 'risk'}>
                  {v >= 0 ? '+' : ''}
                  {v.toFixed(1)}%
                </em>
              )
            }
            const format = (i: number) => money(r.amounts[i], r.id === 'rate')
            return (
              <tr key={r.id}>
                <th>{t(r.name, r.vi)}</th>
                <td>{format(0)}</td>
                <td>{format(1)}</td>
                <td>{delta(1)}</td>
                <td>{format(2)}</td>
                <td>{delta(2)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
export function ERP({ b, review, extra, all, panel }: Context) {
  const [ledger, select] = useState('')
  const open = b.records.filter((r) => !r.transactionId)
  return (
    <>
      <div className="bizSummary" hidden={!b.app.summary}>
        {t('Period close', 'Đóng kỳ')} · {data.periods[0]} · {open.length}{' '}
        {t('open categories', 'nhóm còn tồn đọng')} ·{' '}
        <b>{open.reduce((sum, r) => sum + (r.count ?? 0), 0).toLocaleString(locale())}</b>{' '}
        {t('pending transactions', 'giao dịch chờ xử lý')}.
      </div>
      {extra}
      <div className="bizGrid" hidden={all}>
        <div>
          {panel(0) && (
            <article>
              <h3>
                {sectionTitle(
                  b.app,
                  b.domain,
                  0,
                  t('Period Close Validation Exceptions', 'Ngoại lệ khi đóng kỳ'),
                )}
              </h3>
              <h2>{t('Cost Accounting Process Errors', 'Lỗi kế toán chi phí')}</h2>
              <p>
                {t(
                  'Resolve these process errors before closing the period.',
                  'Chọn một lỗi để xem số giao dịch cần xử lý.',
                )}
              </p>
              {b.records.map((r) => (
                <button
                  key={r.id}
                  className="bizRecord"
                  aria-pressed={b.selected.id === r.id}
                  onClick={() => b.pick(r.id)}
                >
                  <span>
                    <strong>{label(r)}</strong>
                    <small>{r.id} · {data.periods[0]}</small>
                  </span>
                  <em className={r.transactionId ? 'gain' : ''}>
                    {r.transactionId ? t('Posted', 'Đã hạch toán') : r.count?.toLocaleString(locale())}
                  </em>
                </button>
              ))}
            </article>
          )}
          {panel(2) && (
            <article>
              <h3>
                {sectionTitle(b.app, b.domain, 2, t('Subledger Period Status', 'Trạng thái sổ phụ'))}
              </h3>
              <h2>{t('Period', 'Kỳ')} · {data.periods[0]}</h2>
              {['General Ledger', 'Account Payables', 'Account Receivables', 'Cost Accounting'].map(
                (s) => (
                  <button className="bizRecord" key={s} onClick={() => select(s === ledger ? '' : s)}>
                    <span>
                      {s}
                      {ledger === s && <small>{t('Closing date', 'Ngày đóng sổ')} · 28/02/2026</small>}
                    </span>
                    <em className="caution">{t('Open', 'Mở')}</em>
                  </button>
                ),
              )}
            </article>
          )}
        </div>
        <div>
          {panel(1) && (
            <article>
              <h3>
                {sectionTitle(b.app, b.domain, 1, t('Inventory Valuations', 'Định giá hàng tồn kho'))}
              </h3>
              <h2>
                {t(
                  'Inventory Valuation Summary Across Key Periods and Changes',
                  'Biến động giá trị hàng tồn kho qua các kỳ',
                )}
              </h2>
              <p>
                {t(
                  'February inventory valuation is up slightly from January. Check pending cost distributions before final posting.',
                  'Giá trị hàng tồn kho tháng 2 tăng nhẹ so với tháng 1. Kiểm tra phân bổ chi phí trước khi hạch toán.',
                )}
              </p>
              <Comparison />
              <button className="bizSolid" onClick={() => review(b.selected)}>
                {b.selected.transactionId
                  ? t('Receipt', 'Biên nhận')
                  : t(b.selected.step!, b.selected.task!)}{' '}
                <ChevronRight />
              </button>
            </article>
          )}
          {panel(3) && (
            <article>
              <h3>{sectionTitle(b.app, b.domain, 3, t('Gross Margins', 'Biên lợi nhuận'))}</h3>
              <h2>
                {t(
                  'Gross Margin Trend Analysis: Revenue and Margin Changes',
                  'Biến động doanh thu và biên lợi nhuận gộp',
                )}
              </h2>
              <p>
                {t(
                  'Revenue rose while cost of goods sold declined. Gross margin reached 40% for the current period.',
                  'Doanh thu tăng trong khi giá vốn giảm. Biên lợi nhuận gộp đạt 40% trong kỳ.',
                )}
              </p>
              <Comparison margin />
            </article>
          )}
        </div>
      </div>
    </>
  )
}
export function SCM({ b, review, extra, all, panel }: Context) {
  const [filter, set] = useState('')
  const [mode, change] = useState(false)
  const list = b.records.filter((r) =>
    (label(r) + ' ' + r.id).toLowerCase().includes(filter.toLowerCase()),
  )
  const remaining = b.records.filter((r) => !r.transactionId)
  const current = list.find((r) => r.id === b.selected.id) ?? list[0] ?? b.selected
  return (
    <>
      <div className="bizSummary" hidden={!b.app.summary}>
        <h2>
          {t(
            'Kanban Shortages and Delays Require Immediate Attention',
            'Thiếu hàng và chậm luân chuyển thẻ Kanban',
          )}
        </h2>
        {remaining.length
          ? remaining.map(label).join(', ') + '. '
          : t('All items have requisitions. ', 'Đã lập yêu cầu mua cho tất cả mặt hàng. ')}
        {t('Replenish', 'Cần bổ sung')}{' '}
        <b>{remaining.reduce((n, r) => n + r.quantity! + b.buffer, 0)}</b>{' '}
        {t('units at', 'sản phẩm tại kho')} {data.sites[b.site].name}.
      </div>
      {extra}
      <div className="bizGrid" hidden={all}>
        <div>
          {panel(0) && (
            <article data-pattern="kanban.shortage">
              <h3>{sectionTitle(b.app, b.domain, 0, t('Stock Anomalies', 'Bất thường tồn kho'))}</h3>
              <h2>{t('Kanban items at risk', 'Mặt hàng có nguy cơ thiếu')}</h2>
              <input
                className="bizFilter"
                aria-label={t('Filter SKU', 'Lọc SKU')}
                placeholder={t('Filter SKU', 'Lọc SKU')}
                value={filter}
                onChange={(e) => {
                  const q = e.target.value
                  set(q)
                  const first = b.records.find((r) =>
                    (label(r) + ' ' + r.id).toLowerCase().includes(q.trim().toLowerCase()),
                  )
                  if (first) b.pick(first.id)
                }}
              />
              {list.map((r) => (
                <button
                  key={r.id}
                  className="bizRecord"
                  aria-pressed={r.id === current.id}
                  onClick={() => b.pick(r.id)}
                >
                  <span>
                    <strong>
                      {r.id} · {label(r)}
                    </strong>
                    <small>
                      {t('Available', 'Tồn')} {r.stock} / {r.target} ·{' '}
                      {r.ordered ? t('Ordered', 'Đã đặt') : t('Order', 'Đề xuất')}{' '}
                      {r.ordered ?? r.quantity! + b.buffer}
                    </small>
                  </span>
                  <em className={r.ordered ? 'gain' : r.stock ? 'caution' : ''}>
                    {r.ordered
                      ? t('Requested', 'Đã yêu cầu')
                      : r.stock
                        ? t('Partial shortage', 'Thiếu một phần')
                        : t('Shortage', 'Hết hàng')}
                  </em>
                </button>
              ))}
              {!list.length ? (
                <p>{t('No matching SKU', 'Không có SKU phù hợp')}</p>
              ) : (
                <button className="bizSolid" onClick={() => review(current)}>
                  <PackageOpen />
                  {current.transactionId
                    ? t('Receipt', 'Biên nhận')
                    : t('Review requisition', 'Xem yêu cầu mua')}{' '}
                  · {current.id}
                </button>
              )}
            </article>
          )}
          {panel(2) && (
            <article>
              <h3>
                {sectionTitle(b.app, b.domain, 2, t('Supplier Performance', 'Hiệu suất nhà cung cấp'))}
              </h3>
              <h2>{t('Kanban Supplier Lead Time Deviation', 'Độ trễ giao hàng Kanban')}</h2>
              {b.records.map((r) => (
                <div className="leadTime" key={r.id}>
                  <span>{r.supplier}</span>
                  <meter value={r.days} max={5} />
                  <b>{r.days}d</b>
                </div>
              ))}
            </article>
          )}
        </div>
        <div>
          {panel(1) && (
            <article>
              <h3>{sectionTitle(b.app, b.domain, 1, t('Supply Exceptions', 'Ngoại lệ nguồn cung'))}</h3>
              <h2>{t('Top Unmoved Kanban Cards by Item', 'Các thẻ Kanban không dịch chuyển')}</h2>
              <p>
                {t(
                  'Items with delays exceeding 20% of lead time.',
                  'Thời gian chậm vượt 20% thời gian cung ứng.',
                )}
              </p>
              {b.records.map((r) => (
                <button className="bizRecord" key={r.id} onClick={() => b.pick(r.id)}>
                  <span>
                    <small className="late">
                      {t('No movement for', 'Không dịch chuyển trong')} {r.days} {t('days', 'ngày')}
                    </small>
                    <strong>{r.id}</strong>
                    <small>
                      {label(r)} · {r.supplier}
                    </small>
                  </span>
                  <ChevronRight />
                </button>
              ))}
            </article>
          )}
          {panel(3) && (
            <article>
              <h3>{sectionTitle(b.app, b.domain, 3, t('Kanban Planning', 'Kế hoạch Kanban'))}</h3>
              <h2>{label(b.selected)}</h2>
              <button className="bizSolid" onClick={() => change(!mode)}>
                {t('View details', 'Xem chi tiết')}
              </button>
              {mode && (
                <p>
                  {b.selected.id} ·{' '}
                  {b.selected.ordered ? (
                    t('Ordered', 'Đã đặt') + ' ' + b.selected.ordered
                  ) : (
                    <>
                      {b.selected.target} − {b.selected.stock} + {b.buffer} ={' '}
                      {b.selected.quantity! + b.buffer}
                    </>
                  )}{' '}
                  · {b.selected.supplier}
                </p>
              )}
            </article>
          )}
        </div>
      </div>
    </>
  )
}
