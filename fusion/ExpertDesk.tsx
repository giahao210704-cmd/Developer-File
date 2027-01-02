import { DecisionCenter } from './DecisionCenter'
import { ScenarioDesk } from './ScenarioDesk'
import { LiveRecords } from './LiveRecords'
import { useState } from 'react'
import { ArrowRight, Bot, Check, ChevronRight, Search } from 'lucide-react'
import { areas, blocks, displayTotal, keywords, layerValue, localName, type Topic } from './areaData'
import { type Domain, type Business, t, offline } from './business'
import { canReadLayer, pillar } from './systemLink'
import { tr, locale } from './locale'
import { openSystemLayer, useStudio } from './store'

import { Window } from './ui'
import { ServiceGuide } from './ServiceGuide'

const controls = [
  ['Instructions', 'agents'],
  ['Topics', 'resources'],
  ['Tools', 'connectors'],
  ['Functions', 'actions'],
  ['Credentials', 'credentials'],
  ['Prompts', 'models'],
  ['Agent Teams', 'teams'],
  ['Workflow', 'workflows'],
  ['Human Approval', 'approvals'],
  ['Monitoring and Evaluation', 'monitor'],
] as const

type Props = { domain: Domain; workspace?: Business; choose: (topic: Topic, question?: string) => void }
function Tower({ b, choose }: { b: Business; choose: Props['choose'] }) {
  const role = useStudio((s) => s.role)
  const [inputs, change] = useState(['', '', ''])
  const rows = areas('scm').flatMap((a) => {
    const value = layerValue(b.layers, a.id, b.records, b.buffer)
    if (!value || !canReadLayer(b.app, a, role)) return []
    return [{ a, value }]
  })
  const inventory = rows.find((x) => x.a.id === 'inventory')?.value
  const replenish = blocks('scm')
    .flatMap((g) => g.topics)
    .find((v) => v.id === 'scm.stock-replenishment')!
  const canAsk = b.app.askEnabled !== false && !offline()
  const selected = ['inventory', 'supply', 'logistics', 'suppliers', 'orders', 'quality']
  const [filter, select] = useState(false)
  const points = inventory?.series
    .filter((p) => !filter || p.value > 0)
    .slice()
    .sort((a, b) => b.value - a.value)
  return (
    <div className="tower">
      <div className="towerFigures">
        {selected.map((id) => {
          const row = rows.find((x) => x.a.id === id)
          if (!row) return null
          return (
            <div key={id}>
              <span>{localName(row.a.metric)}</span>
              <strong>{displayTotal(row.value)}</strong>
              {row.value.sample && <small>{t('Illustrative', 'Minh họa')}</small>}
            </div>
          )
        })}
      </div>
      {inventory && (
        <>
          <div className="towerHeader">
            <strong>{t('Restock by item', 'Bổ sung theo mã hàng')}</strong>
            <label>
              <input type="checkbox" checked={filter} onChange={(e) => select(e.target.checked)} />
              {t('Shortages only', 'Chỉ mã thiếu hàng')}
            </label>
          </div>
          <div className="towerList">
            {points?.map((p) => {
              const r = b.records.find((v) => v.id === p.recordId)
              if (!r) return null
              return (
                <button
                  key={r.id}
                  disabled={!canAsk}
                  onClick={() => choose(replenish, r.id + ' · ' + localName(replenish.title))}
                >
                  <span>
                    <b>{r.id}</b> {(locale() === 'vi-VN' && r.vi) || r.name}
                  </span>
                  <meter min={0} max={Math.max(1, inventory.total)} value={p.value} />
                  <strong>{p.value}</strong>
                  <ChevronRight size={15} />
                </button>
              )
            })}
            {!points?.length && <p>{tr('No data')}</p>}
          </div>
          {canAsk && (
            <form
              className="eoq"
              onSubmit={(e) => {
                e.preventDefault()
                choose(replenish, 'EOQ D=' + inputs[0] + ' S=' + inputs[1] + ' H=' + inputs[2])
              }}
            >
              <strong>{t('Economic order quantity', 'Lượng đặt hàng kinh tế')} · EOQ</strong>
              <div>
                {[
                  t('Annual demand', 'Nhu cầu năm'),
                  t('Cost per order', 'Chi phí mỗi đơn'),
                  t('Holding cost per unit/year', 'Phí lưu kho mỗi đơn vị/năm'),
                ].map((label, i) => (
                  <label key={label}>
                    {label}
                    <input
                      required
                      type="number"
                      inputMode="decimal"
                      min="0.000001"
                      max="999999999999"
                      step="0.000001"
                      placeholder={['1200', '50', '3'][i]}
                      value={inputs[i]}
                      onChange={(e) => change(inputs.map((v, j) => (j === i ? e.target.value : v)))}
                    />
                  </label>
                ))}
                <button className="btn primary">{t('Calculate', 'Tính EOQ')}</button>
              </div>
            </form>
          )}
        </>
      )}
    </div>
  )
}

export function ExpertDesk({ domain, workspace: b, choose }: Props) {
  const groups = blocks(domain)
  const [section, select] = useState(groups[0].id)
  const [active, focus] = useState('')
  const [query, search] = useState('')
  const [page, view] = useState('topics')
  const role = useStudio((s) => s.role)
  const needle = keywords(query)
  const filtered = groups
    .filter((g) => needle || g.id === section)
    .flatMap((g) =>
      g.topics.filter((v) => {
        const metric = areas(domain).find((a) => a.id === v.layerId)!.metric
        return (
          !needle ||
          keywords([...v.title, ...g.title, ...metric, v.specialist, v.id].join(' ')).includes(needle)
        )
      }),
    )
  const topic = filtered.find((v) => v.id === active) ?? filtered[0]
  const a = areas(domain).find((item) => item.id === topic?.layerId)
  const canRead = !b || !!(a && canReadLayer(b.app, a, role))
  const value = b && a && canRead && layerValue(b.layers, a.id, b.records, b.buffer)
  const labels = [
    ['topics', t('Business functions', 'Nghiệp vụ')],
    ...(b && (domain === 'talent' || domain === 'cx' || domain === 'scm')
      ? [
          [
            'records',
            domain === 'talent'
              ? t('People & shifts', 'Nhân sự và ca làm')
              : domain === 'scm'
                ? t('Stock counts', 'Kiểm kê')
                : t('Opportunities', 'Cơ hội'),
          ],
        ]
      : []),
    ...(b?.models?.length ? [['models', t('Analysis', 'Phân tích')]] : []),
    ...(b && domain === 'scm' ? [['tower', 'Control Tower']] : []),
    ...(domain === 'scm' ? [['services', t('Data & models', 'Dữ liệu và mô hình')]] : []),
    ...(!b || b.canDesign ? [['configure', t('Agent settings', 'Cấu hình tác tử')]] : []),
  ]
  return (
    <div className="expertDesk">
      <nav>
        {labels.map(([id, name]) => (
          <button key={id} aria-pressed={page === id} onClick={() => view(id)}>
            {name}
          </button>
        ))}
      </nav>
      {page === 'topics' ? (
        <>
          <div className="expertSearch">
            {groups.length > 1 && (
              <select
                value={needle ? '' : section}
                aria-label={t('Business block', 'Khối nghiệp vụ')}
                onChange={(e) => {
                  select(e.target.value)
                  focus('')
                  search('')
                }}
              >
                {needle && (
                  <option disabled value="">
                    {t('All blocks', 'Tất cả các khối')}
                  </option>
                )}
                {groups.map((g, i) => (
                  <option key={g.id} value={g.id}>
                    {String(i + 1).padStart(2, '0')} · {localName(g.title)}
                  </option>
                ))}
              </select>
            )}
            <label>
              <Search size={16} />
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  search(e.target.value)
                  focus('')
                }}
                aria-label={tr('Search')}
                placeholder={t('Search all functions or agents', 'Tìm nghiệp vụ hoặc tác tử')}
              />
            </label>
          </div>
          {a && topic ? (
            <div className="expertBody">
              <div className="expertList" key={section + '-' + needle}>
                {filtered.map((v) => (
                  <button
                    key={v.id}
                    data-topic={v.id}
                    aria-pressed={v.id === topic.id}
                    onClick={() => focus(v.id)}
                  >
                    <span>{localName(v.title)}</span>
                    {v.id === topic.id ? <Check size={15} /> : <ChevronRight size={14} />}
                  </button>
                ))}
              </div>
              <div className="expertDetail" key={topic.id}>
                <div>
                  <Bot size={17} />
                  {topic.specialist}
                </div>
                <h3>{localName(topic.title)}</h3>
                <p>{localName(topic.step)}</p>
                <div className="expertSource">
                  <small>
                    {t('Related metric', 'Chỉ số liên quan')} · {localName(a.title)}
                  </small>
                  <b>{localName(a.metric)}</b>
                  {value && <strong>{displayTotal(value)}</strong>}
                  {value && value.sample && <small>{t('Illustrative', 'Minh họa')}</small>}
                  {b && !value && <small>{tr('Access restricted')}</small>}
                </div>
                {b && canRead && <DecisionCenter b={b} topicId={topic.id} />}
                <button
                  className="btn primary"
                  disabled={!!b && (!value || offline() || b.app.askEnabled === false)}
                  onClick={() => choose(topic)}
                >
                  {b ? 'Ask Oracle' : tr('Add section')}
                  <ArrowRight size={16} />
                </button>
              </div>
            </div>
          ) : (
            <p>{t('No matching functions', 'Không tìm thấy nghiệp vụ phù hợp')}</p>
          )}
        </>
      ) : page === 'models' && b ? (
        <ScenarioDesk b={b} choose={choose} />
      ) : page === 'records' && b ? (
        <LiveRecords b={b} choose={choose} />
      ) : page === 'tower' && b ? (
        <Tower b={b} choose={choose} />
      ) : page === 'services' ? (
        <ServiceGuide />
      ) : (
        <div className="expertControls">
          {controls.map(([label, screen], index) => (
            <button key={label} onClick={() => openSystemLayer(domain, screen, a?.agent)}>
              {t(
                label,
                [
                  'Chỉ dẫn',
                  'Chủ đề',
                  'Công cụ',
                  'Hàm xử lý',
                  'Thông tin xác thực',
                  'Mẫu lệnh',
                  'Nhóm tác tử',
                  'Quy trình',
                  'Phê duyệt',
                  'Giám sát và đánh giá',
                ][index],
              )}
              <ArrowRight size={15} />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function ExpertWindow({
  b,
  close,
  send,
}: {
  b: Business
  close: () => void
  send: (q: string, topicId: string) => boolean | undefined
}) {
  const [busy, mark] = useState(false)
  return (
    <Window wide close={close} title={pillar[b.domain] + ' · ' + t('Business functions', 'Nghiệp vụ')}>
      <ExpertDesk
        domain={b.domain}
        workspace={b}
        choose={(topic, q) => {
          if (send(q ?? localName(topic.title), topic.id)) close()
          else mark(true)
        }}
      />
      {busy && (
        <p role="status">
          {t('Wait for the current answer to finish.', 'Đợi câu trả lời hiện tại hoàn tất.')}
        </p>
      )}
    </Window>
  )
}
