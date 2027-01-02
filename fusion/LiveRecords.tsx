import { useState } from 'react'
import { Search, Check, ArrowRight } from 'lucide-react'
import { type Business, departments, offline, t } from './business'
import { topicFor, keywords, type RecordChange, type Topic, areas } from './areaData'
import { fieldLabel, valueLabel } from './RecordChange'
import { canReadLayer } from './systemLink'
import { useStudio } from './store'
import { tr } from './locale'

type Field = RecordChange['field']
const fields: Record<Field, [string, string, string]> = {
  stock: ['scm.inventory-control', 'stock', 'tồn kho'],
  department: ['talent.department-management', 'department', 'phòng ban'],
  shift: ['talent.shift-scheduling', 'shift', 'ca'],
  amount: ['cx.sales-pipeline', 'amount', 'giá trị'],
  probability: ['cx.opportunities', 'probability', 'xác suất'],
  discount: ['cx.discount-management', 'discount', 'chiết khấu'],
  contractMonths: ['cx.contract-management', 'contract term', 'thời hạn hợp đồng'],
}
const options: Partial<Record<Field, string[]>> = {
  department: departments,
  shift: ['Morning', 'Afternoon', 'Night', 'Off'],
}
type Props = { b: Business; choose: (topic: Topic, question?: string) => void }

export function LiveRecords({ b, choose }: Props) {
  const role = useStudio((s) => s.role)
  const [query, search] = useState('')
  const [group, filter] = useState('')
  const [field, set] = useState<Field>(b.domain === 'talent' ? 'shift' : 'discount')
  const [value, change] = useState('')
  const [key, pick] = useState(b.selected.id)
  const hr = b.domain === 'talent'
  const inventory = b.domain === 'scm'
  const list = (Object.keys(fields) as Field[]).filter((k) => {
    const topic = topicFor(fields[k][0])
    const layer = areas(b.domain).find((a) => a.id === topic?.layerId)
    return topic && fields[k][0].startsWith(b.domain + '.') && layer && canReadLayer(b.app, layer, role)
  })
  const active = list.includes(field) ? field : list[0]
  if (!active) return <p>{tr('Access restricted')}</p>
  const [id, en, vi] = fields[active]
  const items = b.records.filter(
    (r) =>
      keywords(r.name + ' ' + r.id).includes(keywords(query)) &&
      (!group || r.department === group || r.shift === group),
  )
  const row = items.find((r) => r.id === key) ?? items[0]
  const ready =
    !!row && !offline() && b.canEdit && !row.transactionId && b.app.askEnabled !== false && !b.busy
  const choices = options[active]
  const max = active === 'contractMonths' ? 120 : inventory || active === 'amount' ? 1000000 : 100
  function submit() {
    const target = topicFor(id)
    if (!target || !ready || !value) return
    const token = choices
      ? valueLabel(active, value)
      : value +
        (inventory
          ? ''
          : active === 'amount'
            ? ' M USD'
            : active === 'contractMonths'
              ? t(' months', ' tháng')
              : '%')
    choose(
      target,
      t(
        'Set ' + en + ' for ' + (inventory ? row.id : row.name) + ' to ',
        'Đổi ' + vi + ' của ' + (inventory ? row.id : row.name) + ' thành ',
      ) + token,
    )
  }
  return (
    <>
      <div className="expertSearch">
        <label>
          <Search size={16} />
          <input
            type="search"
            placeholder={
              inventory
                ? t('Find SKU', 'Tìm mã hàng')
                : hr
                  ? t('Find employee', 'Tìm nhân viên')
                  : t('Find opportunity', 'Tìm cơ hội')
            }
            aria-label={tr('Search')}
            value={query}
            onChange={(e) => {
              search(e.target.value)
              change('')
            }}
          />
        </label>
        {hr ? (
          <select
            aria-label={t('Department or shift', 'Phòng ban hoặc ca')}
            value={group}
            onChange={(e) => {
              filter(e.target.value)
              change('')
            }}
          >
            <option value="">{t('All departments and shifts', 'Tất cả phòng ban và ca')}</option>
            {(['department', 'shift'] as const).map((k) => (
              <optgroup key={k} label={fieldLabel(k)}>
                {options[k]?.map((v) => (
                  <option key={v} value={v}>
                    {valueLabel(k, v)} · {b.records.filter((r) => r[k] === v).length}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        ) : inventory ? (
          <span className="liveTotal">{items.length} SKU</span>
        ) : (
          <span className="liveTotal">
            {items.length} {t('opportunities', 'cơ hội')} ·{' '}
            {valueLabel(
              'amount',
              items.reduce((s, r) => s + (r.amount ?? 0), 0),
            )}
          </span>
        )}
      </div>
      <div className="expertBody">
        <div className="expertList liveList">
          {items.map((r) => (
            <button
              key={r.id}
              aria-pressed={row.id === r.id}
              onClick={() => {
                pick(r.id)
                change('')
              }}
            >
              <span>
                {inventory && r.id + ' · '}
                {r.name}
                <small>
                  {list
                    .slice(0, 2)
                    .map((k) => valueLabel(k, r[k] ?? ''))
                    .join(' · ')}
                </small>
              </span>
              {row.id === r.id && <Check size={16} />}
            </button>
          ))}
          {!items.length && <p>{tr('No data')}</p>}
        </div>
        {row && (
          <div className="expertDetail liveDetail">
            <div>
              {inventory
                ? row.id
                : hr
                  ? t('Employee directory', 'Danh bạ nhân viên')
                  : t('Opportunity', 'Cơ hội')}{' '}
              · {t('Revision', 'Phiên bản')} {b.stateRevision}
            </div>
            <h3>{row.name}</h3>
            <dl>
              {list.map((k) => (
                <div key={k}>
                  <dt>{fieldLabel(k)}</dt>
                  <dd>{valueLabel(k, row[k] ?? '')}</dd>
                </div>
              ))}
            </dl>
            {ready ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  submit()
                }}
              >
                <label>
                  {t('Propose a change', 'Đề xuất thay đổi')}
                  <select
                    value={active}
                    onChange={(e) => {
                      set(e.target.value as Field)
                      change('')
                    }}
                  >
                    {list.map((k) => (
                      <option key={k} value={k}>
                        {fieldLabel(k)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {t('New value', 'Giá trị mới')}
                  {choices ? (
                    <select value={value} onChange={(e) => change(e.target.value)} required>
                      <option value="" disabled>
                        {t('Select', 'Chọn')}
                      </option>
                      {choices.map((v) => (
                        <option key={v} disabled={v === row[active]} value={v}>
                          {valueLabel(active, v)}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      required
                      type="number"
                      value={value}
                      placeholder={
                        inventory
                          ? t('Units', 'Sản phẩm')
                          : active === 'amount'
                            ? 'M USD'
                            : active === 'contractMonths'
                              ? t('Months', 'Tháng')
                              : '%'
                      }
                      min={active === 'contractMonths' ? 1 : 0}
                      step={inventory || active === 'contractMonths' ? 1 : 0.01}
                      max={max}
                      onChange={(e) => change(e.target.value)}
                    />
                  )}
                </label>
                <button className="btn primary" disabled={!value || String(row[active]) === value}>
                  Ask Oracle <ArrowRight size={15} />
                </button>
              </form>
            ) : (
              <small>{t('Read only', 'Chỉ đọc')}</small>
            )}
          </div>
        )}
      </div>
    </>
  )
}
