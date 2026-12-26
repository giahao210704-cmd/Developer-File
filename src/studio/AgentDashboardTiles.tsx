import { useState, type ReactNode } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Check,
  CircleAlert,
  GripVertical,
  MoreHorizontal,
  Plus,
  Sparkles,
} from 'lucide-react'
import {
  agents,
  insights,
  last,
  move,
  otherMetrics,
  overview,
  percent,
  sum,
  type Metrics,
  type Page,
  type Tile,
} from './catalog'

export function Wave() {
  return (
    <svg className="wave" viewBox="0 0 480 140" preserveAspectRatio="none" aria-hidden>
      <defs>
        <linearGradient id="silk" x1="0" y1=".7" x2="1" y2=".2">
          <stop stopColor="#327fff" stopOpacity="0" />
          <stop offset=".38" stopColor="#408dff" />
          <stop offset=".62" stopColor="#837afa" />
          <stop offset=".86" stopColor="#44cfff" />
          <stop offset="1" stopColor="#5693ff" stopOpacity=".25" />
        </linearGradient>
      </defs>
      {Array.from({ length: 35 }, (_, i) => (
        <path
          key={i}
          d={
            'M0 ' +
            (106 - i * 1.35) +
            ' C 115 ' +
            (35 + i * 1.6) +
            ' 157 ' +
            (156 - i * 2.9) +
            ' 243 ' +
            (68 + i * 0.9) +
            ' S 362 ' +
            (-13 + i * 4.15) +
            ' 494 ' +
            (76 - i * 2.2)
          }
          fill="none"
          stroke="url(#silk)"
          strokeWidth=".85"
          opacity={0.76 - i * 0.015}
        />
      ))}
    </svg>
  )
}
function Bars({ data }: { data: Metrics }) {
  const top = Math.max(1, ...data.actual, ...data.target) * 1.06
  return (
    <>
      <div className="bars">
        {data.actual.map((v, i) => (
          <div key={i} title={'Actual $' + v + 'M · Plan $' + data.target[i] + 'M'}>
            <i style={{ height: (v / top) * 100 + '%' }} />
            <i style={{ height: (data.target[i] / top) * 100 + '%' }} />
          </div>
        ))}
      </div>
      <Axis />
    </>
  )
}
function Axis() {
  return (
    <div className="axis">
      {['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'].map((m) => (
        <span key={m}>{m}</span>
      ))}
    </div>
  )
}
function Lines({ data, id }: { data: Metrics; id: string }) {
  const min = Math.min(...data.demand, ...data.capacity) * 0.78,
    top = Math.max(1, ...data.demand, ...data.capacity) * 1.05
  function line(values: number[]) {
    const y = (i: number) => 90 - (85 * (values[i] - min)) / (top - min)
    return (
      'M 0 ' +
      y(0) +
      values
        .slice(1)
        .map(
          (_, i) =>
            ' C ' +
            (i * 30 + 14) +
            ' ' +
            y(i) +
            ' ' +
            (i * 30 + 18) +
            ' ' +
            y(i + 1) +
            ' ' +
            (i + 1) * 30 +
            ' ' +
            y(i + 1),
        )
        .join('')
    )
  }
  return (
    <>
      <svg
        className="lineChart"
        viewBox="0 0 330 94"
        preserveAspectRatio="none"
        role="img"
        aria-label={'Demand ' + data.demand + ' and capacity ' + data.capacity + ' in thousands'}
      >
        <defs>
          <linearGradient id={'area' + id} x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#369fff" stopOpacity=".38" />
            <stop offset="1" stopColor="#369fff" stopOpacity=".02" />
          </linearGradient>
        </defs>
        <path d={line(data.demand) + ' L330 94 H0 Z'} fill={'url(#area' + id + ')'} />
        <path
          d={line(data.demand)}
          strokeWidth="2.3"
          fill="none"
          stroke="#55b4ff"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d={line(data.capacity)}
          strokeDasharray="5 4"
          strokeWidth="1.9"
          fill="none"
          stroke="#f4b05b"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <Axis />
    </>
  )
}
function Legend({ children, color }: { children: ReactNode; color: string }) {
  return (
    <span className="legend">
      <i style={{ background: color }} />
      {children}
    </span>
  )
}
function Chart({ tile: t, data: d }: { tile: Tile; data: Metrics }) {
  const issue = insights(t.kind, d)
  const flag = (
    <span className={'badge ' + (issue.risk ? 'risk' : 'good')}>
      {issue.risk ? 'At risk' : 'On track'}
    </span>
  )
  switch (t.kind) {
    case 'operations':
      return (
        <>
          <div className="metric">
            <b>{last(d.demand)}K</b>units in demand{flag}
          </div>
          <Lines data={d} id={t.id} />
          <div className="legends">
            <Legend color="#55b4ff">Demand</Legend>
            <Legend color="#f4b05b">Capacity</Legend>
          </div>
        </>
      )
    case 'sales': {
      const colors = ['#a28bff', '#5b9aff', '#40cace', '#efbc77']
      return (
        <>
          <div className="metric">
            <b>${sum(d.pipeline)}M</b>total pipeline
          </div>
          <div className="pipeline">
            {d.pipeline.map((v, i) => (
              <span key={i} style={{ background: colors[i], flex: v }} />
            ))}
          </div>
          <div className="stageList">
            {['Qualification', 'Proposal', 'Negotiation', 'Closing'].map((s, i) => (
              <div key={s}>
                <Legend color={colors[i]}>{s}</Legend>
                <strong>${d.pipeline[i]}M</strong>
              </div>
            ))}
          </div>
        </>
      )
    }
    case 'workforce': {
      const pct = Math.round(sum(d.readiness) / 3)
      return (
        <div className="readiness">
          <div
            className="donut"
            style={{ background: 'conic-gradient(#4ad7b0 ' + pct + '%, #2a4152 0)' }}
          >
            <div>
              <b>{pct}%</b>
              <span>Ready</span>
            </div>
          </div>
          <div className="stageList">
            {['Staffing', 'Training', 'Compliance'].map((s, i) => (
              <div key={s}>
                <span>{s}</span>
                <strong>{d.readiness[i]}%</strong>
              </div>
            ))}
            {flag}
          </div>
        </div>
      )
    }
    case 'finance': {
      const goal = last(d.target),
        x = last(d.actual)
      return (
        <>
          <div className="metric">
            <b>${x}M</b>revenue{' '}
            {goal > 0 && (
              <span className={'trend ' + (x < goal ? 'negative' : '')}>
                {x >= goal ? <ArrowUpRight /> : <ArrowDown />}
                {percent(Math.abs(((x - goal) / goal) * 100))}% vs plan
              </span>
            )}
          </div>
          <Bars data={d} />
          <div className="legends">
            <Legend color="#5aa9ff">Actual</Legend>
            <Legend color="#475d7b">Plan</Legend>
          </div>
        </>
      )
    }
    default: {
      const [rate, n] = d[t.kind]
      return (
        <>
          <div className="metric">
            <b>{rate}%</b>
            {otherMetrics[t.kind][0]}
            {flag}
          </div>
          <div className="pipeline">
            <span style={{ width: rate + '%', background: 'var(--tone)' }} />
          </div>
          <p>
            {n} {otherMetrics[t.kind][1]}
          </p>
        </>
      )
    }
  }
}
export function AgentDashboardTiles({
  page,
  data,
  editing,
  update,
  open,
  add,
  ask,
  summaryText,
}: {
  page: Page
  data: Metrics
  editing: boolean
  update: (p: Partial<Page>) => void
  open: (id: string) => void
  add: () => void
  ask: (s: string) => void
  summaryText: string
}) {
  const [over, setOver] = useState('')
  const summary = overview(page, data)
  const order = page.tiles.map((t) => t.id)
  if (page.summary) order.splice(page.summarySlot, 0, 'summary')
  function reorder(id: string, to: number) {
    const items = move(order, order.indexOf(id), to)
    update({
      tiles: items.filter((i) => i !== 'summary').map((i) => page.tiles.find((t) => t.id === i)!),
      summarySlot: Math.max(0, items.indexOf('summary')),
    })
  }
  return (
    <div className={'tiles columns' + page.columns + ' ' + page.pattern}>
      {order.map((id, i) => {
        const t = page.tiles.find((item) => item.id === id),
          label = t?.name || 'Summary',
          Icon = t ? agents[t.kind].icon : Sparkles
        const intent = () => open(id)
        return (
          <article
            className={
              'tile ' +
              (t ? agents[t.kind].tone : 'summary') +
              (t && !t.wide ? '' : ' wide') +
              (over === id ? ' over' : '')
            }
            key={id}
            draggable={editing}
            onDragStart={(e) => {
              e.dataTransfer.setData('application/x-section', id)
              e.dataTransfer.effectAllowed = 'move'
            }}
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes('application/x-section')) {
                e.preventDefault()
                setOver(id)
              }
            }}
            onDragEnd={() => setOver('')}
            onDrop={(e) => {
              e.preventDefault()
              const src = e.dataTransfer.getData('application/x-section')
              if (editing && order.includes(src)) reorder(src, i)
              setOver('')
            }}
          >
            <div className="tilehead">
              {editing && (
                <div className="grip" title="Drag to move section">
                  <GripVertical />
                </div>
              )}
              <span className="tileicon">
                <Icon />
              </span>
              <h3>{label}</h3>
              {editing ? (
                <>
                  <div className="sort">
                    <button
                      aria-label={'Move ' + label + ' up'}
                      disabled={!i}
                      onClick={() => reorder(id, i - 1)}
                    >
                      <ArrowUp />
                    </button>
                    <button
                      aria-label={'Move ' + label + ' down'}
                      disabled={i === order.length - 1}
                      onClick={() => reorder(id, i + 1)}
                    >
                      <ArrowDown />
                    </button>
                  </div>
                  <button
                    className="icon"
                    aria-label={'Edit ' + label}
                    title={'Edit ' + label}
                    onClick={intent}
                  >
                    <MoreHorizontal />
                  </button>
                </>
              ) : (
                t && (
                  <button
                    className="icon"
                    title={'Ask about ' + label}
                    onClick={() => ask('How is ' + agents[t.kind].name + ' performing?')}
                  >
                    <ArrowUpRight />
                  </button>
                )
              )}
            </div>
            {t ? (
              <Chart tile={t} data={data} />
            ) : (
              <div className={'alertline ' + (summary.risk ? '' : 'healthy')}>
                <span className="indicator">{summary.risk ? <CircleAlert /> : <Check />}</span>
                <div>
                  <strong>{summary.title}</strong>
                  <p>{summaryText || summary.text}</p>
                </div>
              </div>
            )}
          </article>
        )
      })}
      {!order.length && (
        <div className="empty wide">
          <Sparkles />
          <h2>Start your workspace</h2>
          <p>Add your first agent or describe your idea to Ask Oracle.</p>
        </div>
      )}
      {editing && (
        <button className="addSection wide" onClick={add}>
          <Plus /> Add section
        </button>
      )}
    </div>
  )
}
