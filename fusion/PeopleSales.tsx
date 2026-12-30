import { sectionTitle } from './systemLink'
import { useEffect, useRef, useState } from 'react'
import {
  X,
  Search,
  ArrowRight,
  Undo2,
  Redo2,
  Download,
  ChartScatter,
  MoreHorizontal,
} from 'lucide-react'
import { init, use as registerCharts, type EChartsCoreOption } from 'echarts/core'
import { BarChart, FunnelChart, ScatterChart } from 'echarts/charts'
import { GridComponent, TooltipComponent } from 'echarts/components'
import { SVGRenderer } from 'echarts/renderers'
import data from '../data/pillars.json'
import { t, useSaved, departments as jobs, offline } from './business'
import { locale, tr } from './locale'
import type { Context } from './BusinessWorkspace'
import { useQuietMotion } from './motion'

registerCharts([BarChart, FunnelChart, ScatterChart, GridComponent, TooltipComponent, SVGRenderer])
const groups = [
  'Evolving Talent',
  'Key Talent',
  'Top Talent',
  'Unproven Talent',
  'Core Talent',
  'Emerging Leaders',
  'Misaligned Talent',
  'Solid Talent',
  'Highly Effective',
  'Holding Area',
]
const plans = data.talentPlans
const assignment = data.talentGroups
export function Talent({ b, nav, navAsk, tools, review, extra, all, panel }: Context) {
  const [tab, select] = useState(2)
  const [list, table] = useState(false),
    [show, display] = useState(true)
  const [pool, setPool] = useState(false)
  const [query, find] = useState('')
  const [department, filter] = useState('')
  const [localGrids, move] = useSaved<Record<number, number[]>>(b.key + 'grids', {})
  const grids = offline() ? localGrids : (b.talent?.grids ?? {})
  const locked = !offline() && (!b.canStart || b.busy || b.loading)
  const group = grids[tab] ?? assignment
  const [localPlans, save] = useSaved<Record<string, string[]>>(b.key + 'plans', {})
  const saved = offline() ? localPlans : (b.talent?.plans ?? {})
  const [newTitle, create] = useState(''),
    [adding, add] = useState(false)
  const [chosen, choose] = useState<string[]>([])
  const [holding, hold] = useState(true)
  const names = pool ? data.talentPools : plans
  const choices = [
    ...names,
    ...Object.keys(saved).filter(
      (k) => !plans.includes(k) && k.startsWith(pool ? 'Pool · ' : 'Plan · '),
    ),
  ]
  const people = b.records.filter(
    (r) =>
      (!department || (r.department ?? jobs[+r.id % 4]) === department) &&
      r.name.toLowerCase().includes(query.trim().toLowerCase()),
  )
  const tabs = [
    'Overall Competencies',
    'Potential',
    sectionTitle(b.app, b.domain, 0, 'Performance Vs Potential'),
    'Talent Score',
    'Goals Vs Competencies',
  ]
  const key = (i: number) => group[i]
  async function place(index: number, ids: string[]) {
    if (!ids.length || locked) return
    if (!offline()) {
      if (await b.editTalent({ command: 'place', group: index, tab, people: ids })) choose([])
      return
    }
    move({ ...grids, [tab]: group.map((v, i) => (ids.includes(String(i)) ? index : v)) })
    choose([])
  }
  const first = b.selected.id
  const person = b.records.find((r) => r.id === first) ?? b.selected
  function toggle(id: string) {
    b.pick(id)
    choose(chosen.includes(id) ? chosen.filter((x) => x !== id) : [id, ...chosen])
  }
  return (
    <div className="people">
      <div className="workspaceMast">
        <div className="bizTop">
          {nav}
          <h1>{tr(b.app.name)}</h1>
          {tools}
          <button
            onClick={() => {
              choose([])
              find('')
              filter('')
            }}
          >
            {tr('Cancel')}
          </button>
          <button
            className="submitPeople"
            title={person.name}
            disabled={b.busy}
            onClick={() => review(person)}
          >
            {person.transactionId ? t('Receipt', 'Biên nhận') : t('Submit', 'Trình duyệt')}
          </button>
        </div>
        {navAsk}
      </div>
      <div className="workspaceBody" tabIndex={0} role="region" aria-label={tr(b.app.name)}>
        {b.error && (
          <button className="bizSolid" onClick={() => void b.send('load')}>
            {b.error} {tr('Retry')}
          </button>
        )}
        {extra}
        <div
          hidden={all}
          className={'peopleWork ' + (show && panel(1) ? '' : 'wide') + (!panel(0) ? ' plansOnly' : '')}
        >
          <div className="reviewBoard" hidden={!panel(0)}>
            <nav>
              {tabs.map((v, i) => (
                <button key={v} onClick={() => select(i)} aria-pressed={tab === i}>
                  {t(
                    v,
                    [
                      'Năng lực tổng thể',
                      'Tiềm năng',
                      'Hiệu suất và tiềm năng',
                      'Điểm nhân tài',
                      'Mục tiêu và năng lực',
                    ][i],
                  )}
                </button>
              ))}
            </nav>
            <div className="peopleTools">
              <button onClick={() => choose(chosen.length ? [] : people.map((r) => r.id))}>
                {chosen.length
                  ? t('Clear', 'Bỏ chọn') + ' (' + chosen.length + ')'
                  : t('Select All', 'Chọn tất cả')}
              </button>
              <button aria-pressed={holding} onClick={() => hold(!holding)}>
                {t('Holding Area', 'Chưa xếp loại')}
              </button>
              <button onClick={() => display(!show)}>
                {sectionTitle(b.app, b.domain, 1, t('Plans and Pools', 'Kế hoạch và nguồn lực'))}
              </button>
              <select
                aria-label={t('Move selection', 'Chuyển nhóm')}
                value=""
                disabled={!chosen.length || locked}
                onChange={(e) => place(+e.target.value, chosen)}
              >
                <option value="">{t('Actions', 'Thao tác')}</option>
                {groups.map((s, i) => (
                  <option key={s} value={i}>
                    {tr(s)}
                  </option>
                ))}
              </select>
              <div />
              <button aria-pressed={!list} onClick={() => table(false)}>
                {t('Graph', 'Ma trận')}
              </button>
              <button aria-pressed={list} onClick={() => table(true)}>
                {t('Table', 'Bảng')}
              </button>
            </div>
            <div className="talentSearch">
              <input
                placeholder={t('Search by display name', 'Tìm theo tên nhân viên')}
                value={query}
                onChange={(e) => find(e.target.value)}
              />
              <Search />
            </div>
            <div className="peopleFilters">
              {['', ...jobs].map((s) => (
                <button key={s} aria-pressed={s === department} onClick={() => filter(s)}>
                  {s ? tr(s) : t('All departments', 'Mọi phòng ban')}
                </button>
              ))}
              <span>
                {people.length} / {b.records.length}
              </span>
            </div>
            {!people.length ? (
              <p>{t('No matching employees', 'Không tìm thấy nhân viên')}</p>
            ) : list ? (
              <div className="peopleList">
                {people.map((r) => (
                  <button key={r.id} onClick={() => toggle(r.id)} aria-pressed={chosen.includes(r.id)}>
                    <strong>{r.name}</strong>
                    <span>{tr(r.department ?? jobs[+r.id % 4])}</span>
                    <span>{tr(groups[key(+r.id)])}</span>
                    <MoreHorizontal />
                  </button>
                ))}
              </div>
            ) : (
              <div className={'nineBox ' + (!holding ? 'hideHolding' : '')}>
                {groups.slice(0, holding ? 10 : 9).map((g, i) => {
                  const set = people.filter((r) => key(+r.id) === i)
                  return (
                    <article
                      key={g}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault()
                        const rid = e.dataTransfer.getData('application/x-fusion-person')
                        if (b.records.some((r) => r.id === rid)) place(i, [rid])
                      }}
                    >
                      <h4>
                        {tr(g)}{' '}
                        <span>
                          {set.length} / {((100 * set.length) / people.length).toFixed(1)}%
                        </span>
                      </h4>
                      <div>
                        {set.map((r) => (
                          <button
                            draggable={!locked && !r.transactionId}
                            title={r.name + ' · ' + tr(r.department ?? jobs[+r.id % 4])}
                            key={r.id}
                            onDragStart={(e) =>
                              e.dataTransfer.setData('application/x-fusion-person', r.id)
                            }
                            onClick={() => toggle(r.id)}
                            aria-pressed={chosen.includes(r.id)}
                          >
                            <b>
                              {r.name
                                .split(' ')
                                .map((n) => n[0])
                                .join('')}
                            </b>
                            <span>
                              {r.name}
                              {r.transactionId ? ' ✓' : ''}
                              <small>{tr(r.department ?? jobs[+r.id % 4])}</small>
                            </span>
                          </button>
                        ))}
                      </div>
                    </article>
                  )
                })}
                <span className="horizontalLabel">{t('Performance', 'Hiệu suất')} →</span>
                <span className="verticalLabel">{t('Potential', 'Tiềm năng')} →</span>
              </div>
            )}
          </div>
          {show && panel(1) && (
            <aside className="peopleSide">
              <div className="bizRow">
                <h2>
                  {sectionTitle(b.app, b.domain, 1, t('Plans and Pools', 'Kế hoạch và nguồn lực'))}
                </h2>
                <button aria-label={tr('Close')} onClick={() => display(false)}>
                  <X />
                </button>
              </div>
              <nav>
                <button aria-pressed={!pool} onClick={() => setPool(false)}>
                  {t('Succession Plans', 'Kế nhiệm')}
                </button>
                <button aria-pressed={pool} onClick={() => setPool(true)}>
                  {t('Talent Pools', 'Nguồn nhân tài')}
                </button>
              </nav>
              <div className="peopleTools">
                <button disabled={locked} onClick={() => add(!adding)}>
                  + {pool ? t('Create pool', 'Tạo nhóm') : t('Create plan', 'Tạo kế hoạch')}
                </button>
              </div>
              {adding && (
                <form
                  className="peopleTools"
                  onSubmit={async (e) => {
                    e.preventDefault()
                    const k = (pool ? 'Pool · ' : 'Plan · ') + newTitle.trim()
                    if (!newTitle.trim() || saved[k]) return
                    if (offline()) save({ ...saved, [k]: chosen })
                    else if (!(await b.editTalent({ command: 'createPlan', name: k, people: chosen })))
                      return
                    choose([])
                    create('')
                    add(false)
                  }}
                >
                  <input
                    aria-label={tr('Name')}
                    maxLength={80}
                    value={newTitle}
                    onChange={(e) => create(e.target.value)}
                  />
                  <button
                    disabled={
                      locked ||
                      !newTitle.trim() ||
                      !!saved[(pool ? 'Pool · ' : 'Plan · ') + newTitle.trim()]
                    }
                  >
                    {tr('Save')}
                  </button>
                </form>
              )}
              <p>
                {chosen.length
                  ? t('Assign the selection to a plan or pool.', 'Chọn kế hoạch để thêm nhân viên.')
                  : t(
                      'Select people on the matrix or drag them between groups.',
                      'Chọn nhân viên hoặc kéo thả giữa các ô.',
                    )}
              </p>
              {choices.map((n) => (
                <button
                  className="planLink"
                  key={n}
                  disabled={!!chosen.length && locked}
                  onClick={async () => {
                    if (chosen.length) {
                      if (offline())
                        save({ ...saved, [n]: [...new Set([...(saved[n] ?? []), ...chosen])] })
                      else if (!(await b.editTalent({ command: 'assignPlan', name: n, people: chosen })))
                        return
                      choose([])
                    } else {
                      choose(saved[n] ?? [])
                      if (saved[n]?.length) b.pick(saved[n][0])
                    }
                  }}
                >
                  <span>
                    {n}
                    <small>{(saved[n] ?? []).map((i) => data.people[+i]).join(', ')}</small>
                  </span>
                  <b>{saved[n]?.length ?? 0}</b>
                </button>
              ))}
            </aside>
          )}
        </div>
      </div>
    </div>
  )
}
const colors = ['#214f55', '#56afac', '#4c3e36', '#d8f3c5', '#f7d9df', '#ffd2ad']
const stages = [
  '02 - Discovery',
  '03 - Qualification',
  '04 - Design',
  '05 - Proposal',
  '06 - Negotiation',
  '07 - Won',
]
function Chart({
  options,
  pick,
  title,
}: {
  options: EChartsCoreOption
  pick?: (i: number) => void
  title: string
}) {
  const ref = useRef<HTMLDivElement>(null),
    quiet = useQuietMotion()
  const callback = useRef(pick)
  const spec = JSON.stringify(options)
  useEffect(() => {
    callback.current = pick
  }, [pick])
  useEffect(() => {
    const chart = init(ref.current!, undefined, { renderer: 'svg' })
    const ro = new ResizeObserver(() => chart.resize())
    ro.observe(ref.current!)
    chart.on('click', (p) => callback.current?.(p.dataIndex))
    chart.setOption({
      color: colors,
      animation: !quiet,
      animationDuration: 650,
      textStyle: { fontFamily: 'Inter Variable, sans-serif', color: '#34302b' },
      tooltip: { trigger: 'item', renderMode: 'richText' },
      ...JSON.parse(spec),
    })
    return () => {
      ro.disconnect()
      chart.dispose()
    }
  }, [quiet, spec])
  return (
    <section>
      <h2>{title}</h2>
      <div className="pipelineChart" role="img" aria-label={title} ref={ref} />
    </section>
  )
}
const initial = ['', '', '', '']
export function Pipeline({ b, nav, navAsk, tools, review, extra, all, panel }: Context) {
  const [tab, set] = useState(1)
  const [states, save] = useSaved(b.key + 'filters', [initial])
  const [index, move] = useState(states.length - 1)
  const [chosen, select] = useState(false)
  const f = states[index] || states.at(-1)!
  const labels = ['Opportunity Owner Name', 'Partner Name', 'Territory Name', 'Sales Stage Method Name']
  const scopedDeals = b.records.map((r) => {
    const row = data.pipeline[+r.id].slice()
    row[5] = r.amount ?? row[5]
    row[7] = r.probability ?? row[7]
    return { row, id: +r.id }
  })
  const deals = scopedDeals.filter(({ row }) => f.every((value, i) => !value || value === row[i + 1]))
  const quoted = new Map(b.layers?.cpq?.series.map((point) => [point.recordId, point.value]))
  const quotedTotal = deals.reduce((sum, deal) => sum + (quoted.get(String(deal.id)) ?? 0), 0)
  const open = deals.reduce((v, d) => v + Number(d.row[5]), 0)
  const probability = deals.length ? deals.reduce((v, d) => v + Number(d.row[7]), 0) / deals.length : 0
  const totals = [
    ...stages.map((s) => deals.filter((d) => d.row[4] === s).reduce((v, d) => v + Number(d.row[5]), 0)),
  ]
  const months = ['20/01', '27/01', '03/02', '10/02', '17/02', '24/02', '03/03']
  const grid = { left: 52, right: 12, bottom: 64, top: 30 }
  function choose(i: number) {
    if (deals[i]) {
      b.pick(String(deals[i].id))
      select(true)
    }
  }
  function download() {
    const a = document.createElement('a')
    a.download = 'sales-pipeline.csv'
    a.href =
      'data:text/csv;charset=utf-8,' +
      encodeURIComponent(
        [
          'Opportunity,Owner,Partner,Territory,Stage,USD millions,Days,Probability,Follow-up,Transaction',
          ...deals.map(({ id, row }) =>
            [
              ...row,
              b.records.find((r) => +r.id === id)?.followUp ?? '',
              b.records.find((r) => +r.id === id)?.transactionId ?? '',
            ]
              .map((v) => '"' + String(v).replaceAll('"', '""') + '"')
              .join(','),
          ),
        ].join('\n'),
      )
    a.click()
  }
  const table = (
    <section>
      <h2>{sectionTitle(b.app, b.domain, 1, t('Top Deals at Risk', 'Cơ hội có rủi ro'))}</h2>
      <div className="riskTable">
        <header>
          <span>{t('Opportunity', 'Cơ hội')}</span>
          <span>{t('Sales Owner', 'Phụ trách')}</span>
          <span>{t('Revenue', 'Doanh thu')}</span>
        </header>
        {deals.map(({ row, id }, i) => (
          <button
            key={id}
            onClick={() => choose(i)}
            style={{
              background: 'hsl(258 34% ' + (25 + (44 * i) / Math.max(1, deals.length - 1)) + '%)',
            }}
          >
            <span>
              {row[0]}
              {b.records.find((r) => +r.id === id)?.followUp && (
                <small> · {t('Follow-up', 'Cần theo dõi')}</small>
              )}
            </span>
            <span>{row[1]}</span>
            <span>${row[5]}M</span>
          </button>
        ))}
      </div>
    </section>
  )
  const selected = deals.find((v) => v.id === +b.selected.id)
  return (
    <div className={'sales ' + (tab === 2 ? 'present' : '')}>
      <div className="workspaceMast">
        <div className="bizTop">
          {nav}
          <ChartScatter />
          <h1>{tr(b.app.name)}</h1>
          <nav>
            {['Data', 'Visualize', 'Present'].map((s, i) => (
              <button key={s} aria-pressed={i === tab} onClick={() => set(i)}>
                {t(s, ['Dữ liệu', 'Biểu đồ', 'Trình chiếu'][i])}
              </button>
            ))}
          </nav>
          <div className="cxTools">
            <button disabled={!index} aria-label={tr('Undo')} onClick={() => move(index - 1)}>
              <Undo2 />
            </button>
            <button
              disabled={index >= states.length - 1}
              aria-label={tr('Redo')}
              onClick={() => move(index + 1)}
            >
              <Redo2 />
            </button>
            <button aria-label={tr('Download')} onClick={download}>
              <Download />
            </button>
            {tools}
          </div>
        </div>
        {navAsk}
      </div>
      <div className="workspaceBody" tabIndex={0} role="region" aria-label={tr(b.app.name)}>
        {extra}
        {tab !== 2 && !all && (
          <div className="dealFilters">
            {labels.map((l, i) => (
              <label key={l}>
                {t(l, ['Người phụ trách', 'Đối tác', 'Khu vực', 'Giai đoạn bán hàng'][i])}
                <select
                  value={f[i]}
                  onChange={(e) => {
                    const filters = f.map((v, j) => (i === j ? e.target.value : v))
                    const next = [...states.slice(0, index + 1), filters].slice(-20)
                    save(next)
                    move(next.length - 1)
                    select(false)
                  }}
                >
                  <option value="">{tr('All')}</option>
                  {[...new Set(scopedDeals.map(({ row: d }) => String(d[i + 1])))].map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        )}
        <div className="dealMetrics" hidden={all || !panel(0)}>
          {[
            [
              'Open Opportunity Revenue',
              '$' +
                open.toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }) +
                'M',
            ],
            [
              'Quoted Opportunity Revenue',
              '$' +
                (b.layers?.cpq ? quotedTotal : totals[3]).toLocaleString(locale(), {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                }) +
                'M',
            ],
            ['# of Open Opportunities', String(deals.length)],
            ['Average Win Probability', probability.toFixed(2) + '%'],
          ].map(([l, v], i) => (
            <section key={l}>
              <h2>
                {t(
                  l,
                  [
                    'Doanh thu cơ hội mở',
                    'Giá trị đã báo giá',
                    'Số cơ hội đang mở',
                    'Xác suất thắng trung bình',
                  ][i],
                )}
              </h2>
              <b key={v}>{v}</b>
            </section>
          ))}
        </div>
        {!deals.length ? (
          <button
            className="noDeals"
            onClick={() => {
              save([initial])
              move(0)
            }}
          >
            {t('No matching deals. Clear filters', 'Không có cơ hội phù hợp. Xóa bộ lọc')}
          </button>
        ) : (
          <div hidden={all} className={tab && panel(0) ? 'dealGraphs' : 'dataOnly'}>
            {tab !== 0 && panel(0) && (
              <>
                <Chart
                  title={sectionTitle(
                    b.app,
                    b.domain,
                    0,
                    t('Open Opportunity Revenue Trend', 'Xu hướng doanh thu cơ hội'),
                  )}
                  options={{
                    grid,
                    xAxis: { type: 'category', data: months, axisLabel: { rotate: 45, interval: 0 } },
                    yAxis: { type: 'value', axisLabel: { formatter: '${value}M' } },
                    series: totals.map((v, i) => ({
                      type: 'bar',
                      stack: 'a',
                      name: stages[i],
                      data: months.map(
                        (_, j) => +(v * [0.38, 0.63, 0.52, 0.75, 0.93, 0.69, 1][j]).toFixed(1),
                      ),
                    })),
                  }}
                />
                <Chart
                  title={t('Open Opportunity Revenue', 'Giá trị theo giai đoạn')}
                  options={{
                    series: [
                      {
                        type: 'funnel',
                        sort: 'none',
                        top: '12%',
                        bottom: '9%',
                        left: '4%',
                        width: '92%',
                        gap: 3,
                        minSize: '15%',
                        maxSize: '100%',
                        label: { position: 'inside', formatter: '${c}M', fontSize: 14 },
                        data: totals
                          .map((_, i) => ({
                            label: { color: i === 0 || i === 2 ? '#fff' : '#211e1a' },
                            value: +totals
                              .slice(i)
                              .reduce((a, v) => a + v, 0)
                              .toFixed(2),
                            name: stages[i],
                          }))
                          .filter((d) => d.value),
                      },
                    ],
                  }}
                />
                <Chart
                  title={t('Top Stalled Deals - Win Probability', 'Cơ hội đình trệ và xác suất thắng')}
                  pick={choose}
                  options={{
                    grid: { ...grid, bottom: 104 },
                    xAxis: {
                      type: 'category',
                      data: deals.map((d) => d.row[0]),
                      axisLabel: { rotate: 65, interval: 0, width: 94, overflow: 'truncate' },
                    },
                    yAxis: { type: 'value', name: 'Days' },
                    series: [
                      {
                        type: 'scatter',
                        symbolSize: 14,
                        itemStyle: { color: '#4a2364' },
                        data: deals.map(({ row }) => ({
                          name: row[0] + ' · ' + row[7] + '%',
                          value: row[6],
                        })),
                      },
                    ],
                  }}
                />
              </>
            )}
            {panel(1) && table}
          </div>
        )}
        {chosen && selected && !all && (
          <div className="dealSelected">
            <strong>
              {selected.row[0]} · {selected.row[7]}%
            </strong>
            <button onClick={() => review(b.selected)}>
              {b.selected.transactionId ? t('Receipt', 'Biên nhận') : t('Review deal', 'Xem xét cơ hội')}
              <ArrowRight />
            </button>
            <button aria-label={tr('Close')} onClick={() => select(false)}>
              <X />
            </button>
          </div>
        )}
        <footer>{t('Pipeline Analysis', 'Phân tích bán hàng')}</footer>
      </div>
    </div>
  )
}
