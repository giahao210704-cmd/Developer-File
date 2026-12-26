import { useState } from 'react'
import {
  AlertCircle,
  ArrowRight,
  ChartNoAxesColumn,
  Boxes,
  Check,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  CircleHelp,
  ClipboardList,
  Filter,
  PackageCheck,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react'
import { count, percentage, delta, offline, type Account, type Plan } from './client'

export const colors = ['#6556df', '#20af99', '#5699ee', '#f3a152', '#d64c84', '#596270']
const names: Record<string, string> = {
  strategic: 'Strategic account',
  revenue: 'Annual revenue',
  sla: 'Contract priority',
  probability: 'Close probability',
  urgency: 'Delivery urgency',
}
const fills = ['#e4eafc', '#def3ea', '#f9ead4', '#eae6fa', '#f9e0e6', '#dff3f8']
const inks = ['#345abd', '#157761', '#96560f', '#6848b0', '#ae4567', '#15718d']

function Avatar({ row }: { row: Account }) {
  const i = (row.rank - 1) % fills.length
  return (
    <span className="initials" style={{ background: fills[i], color: inks[i] }}>
      {row.name
        .split(' ')
        .slice(0, 2)
        .map((w) => w[0])
        .join('')}
    </span>
  )
}
export function Breakdown({ row, p }: { row: Account; p: Plan }) {
  const inputs: Record<string, string> = {
    strategic: row.strategic ? 'Yes' : 'No',
    revenue: row.missingCX ? 'Unavailable' : '$' + count(row.revenue),
    sla: row.sla + '/100',
    probability: row.missingCX ? 'Unavailable' : row.probability + '%',
    urgency: row.days + ' days',
  }
  return (
    <div className="breakdown">
      <div className="flex items-center gap-3">
        <Avatar row={row} />
        <div>
          <h2>{row.name}</h2>
          <p>
            {row.id} · {row.region}
          </p>
        </div>
      </div>
      <div className="summary-strip">
        {[
          ['Demand', row.demand],
          ['Allocated', row.allocated],
          ['Unfilled', row.gap],
        ].map(([key, value]) => (
          <div key={key}>
            {key}
            <b>{count(Number(value))}</b>
          </div>
        ))}
      </div>
      <p className="callout">{row.reason}</p>
      <h3 className="flex justify-between">
        Priority score <span>{row.score} / 100</span>
      </h3>
      {Object.entries(row.points).map(([key, points]) => (
        <div className="factor" key={key}>
          <span>
            {names[key]}
            <small>{inputs[key]}</small>
          </span>
          <div className="bar">
            <i style={{ width: percentage(points, p.weights[key]) + '%' }} />
          </div>
          <b>
            {points} / {p.weights[key]}
          </b>
        </div>
      ))}
      <p className="note">
        {p.policy.id} · {row.contract} guarantees {count(row.minimum)} units. Revenue points cap at USD{' '}
        {count(Number(p.policy.revenueCapUSD))}. Urgency falls linearly over {p.policy.urgencyWindowDays}{' '}
        days. Ties use earliest delivery, then account ID.
      </p>
    </div>
  )
}

function Metrics({ p }: { p: Plan }) {
  const [a, b, c, d] = [p.demand, p.available, p.allocated, p.gap]
  const cards = [
    {
      title: 'Total demand',
      value: a,
      icon: ClipboardList,
      info: `Across ${p.rows.length} accounts`,
      accent: 'purple',
    },
    {
      title: 'Available supply',
      value: b,
      icon: Boxes,
      info: `${b >= p.prior ? '+' : ''}${count(b - p.prior)} vs prior scenario`,
      accent: 'blue',
    },
    {
      title: 'Allocated units',
      value: c,
      icon: PackageCheck,
      info: p.coverage + '% demand covered',
      accent: 'green',
    },
    {
      title: 'Unfilled demand',
      value: d,
      icon: AlertCircle,
      info: d ? `${p.rows.filter((r) => r.gap > 0).length} accounts affected` : 'All accounts covered',
      accent: 'orange',
    },
  ]
  return (
    <div className="metrics">
      {cards.map(({ title, value, icon: Icon, info, accent }) => (
        <section className="card metric" key={title}>
          <div className={'metric-icon ' + accent}>
            <Icon />
          </div>
          <h3>{title}</h3>
          <strong>{count(value)}</strong>
          <p>{info}</p>
        </section>
      ))}
    </div>
  )
}

function Accounts({ p, open }: { p: Plan; open: (r: Account) => void }) {
  const [query, setQuery] = useState('')
  const [find, search] = useState(false)
  const [mode, setMode] = useState('Top 10')
  const matches = p.rows.filter((r) =>
    (r.name + ' ' + r.region + ' ' + r.id).toLowerCase().includes(query.trim().toLowerCase()),
  )
  const rows =
    mode === 'Top 10'
      ? matches.slice(0, 10)
      : matches.filter(
          (r) => mode === 'All accounts' || (mode === 'Shortfall' ? r.gap > 0 : r.gap === 0),
        )
  return (
    <section className="card accounts">
      <div className="card-heading">
        <h2>Priority accounts</h2>
        <div className="flex items-center gap-2">
          <button
            className="plain icon"
            aria-label="Search accounts"
            onClick={() => {
              search(!find)
              setQuery('')
            }}
          >
            {find ? <X /> : <Search />}
          </button>
          <label className="choice">
            <Filter />
            <select value={mode} aria-label="Account filter" onChange={(e) => setMode(e.target.value)}>
              {['Top 10', 'All accounts', 'Shortfall', 'Fully covered'].map((option) => (
                <option key={option}>{option}</option>
              ))}
            </select>
            <span>{mode}</span>
            <ChevronDown />
          </label>
        </div>
      </div>
      {find && (
        <div className="px-5 pb-3">
          <input
            autoFocus
            type="search"
            aria-label="Search by account or region"
            placeholder="Search by account or region"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      )}
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Account</th>
              <th>Score</th>
              <th>Demand</th>
              <th>Allocated</th>
              <th>Fill rate</th>
              <th aria-label="Details" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} onClick={() => open(r)}>
                <td>
                  <button className="account">
                    <Avatar row={r} />
                    <span>
                      {r.name}
                      <small>{r.region}</small>
                    </span>
                  </button>
                </td>
                <td>
                  <span className="score">{Number(r.score.toFixed(1))}</span>
                </td>
                <td>{count(r.demand)}</td>
                <td className="quantity">{count(r.allocated)}</td>
                <td>
                  <div className={'fill ' + (r.gap ? 'partial' : '')}>
                    <div className="bar">
                      <i style={{ width: percentage(r.allocated, r.demand) + '%' }} />
                    </div>
                    <span>{Math.round(percentage(r.allocated, r.demand))}%</span>
                  </div>
                </td>
                <td>
                  <ChevronRight size={15} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && <p className="p-8 text-center">No matching accounts.</p>}
      {mode === 'Top 10' && matches.length > 10 && (
        <button className="text-link footer-link" onClick={() => setMode('All accounts')}>
          View all {matches.length} accounts <ArrowRight />
        </button>
      )}
    </section>
  )
}

function Regions({ p }: { p: Plan }) {
  const [picked, pick] = useState<number>()
  const current = picked === undefined ? undefined : p.regions[picked]
  let offset = 0
  return (
    <section className="card regions">
      <div className="card-heading">
        <h2>Regional allocation</h2>
        <span title="Share of all allocated units. Change is measured in percentage points against the prior supply scenario.">
          <CircleHelp size={16} />
        </span>
      </div>
      <div className="region-chart">
        <div className="donut">
          <svg viewBox="0 0 128 128" role="img" aria-label="Share of allocated units by region">
            <circle cx="64" cy="64" r="53" fill="none" stroke="#eceef5" strokeWidth="18" />
            {p.regions.map((r, i) => {
              const share = p.allocated ? (r.allocated * 100) / p.allocated : 0
              const start = offset
              offset += share
              return (
                <circle
                  key={r.name}
                  cx="64"
                  cy="64"
                  r="53"
                  pathLength="100"
                  fill="none"
                  stroke={colors[i % colors.length]}
                  strokeOpacity={picked === undefined || picked === i ? 1 : 0.35}
                  strokeWidth={picked === i ? 20 : 18}
                  strokeDasharray={Math.max(share - (share === 100 ? 0 : 0.42), 0) + ' 100'}
                  strokeDashoffset={-start}
                  transform="rotate(-90 64 64)"
                />
              )
            })}
          </svg>
          <div>
            <b>{count(current?.allocated ?? p.allocated)}</b>
            <small>{current ? 'units' : 'Allocated'}</small>
          </div>
        </div>
        <div className="legend">
          {p.regions.map((r, i) => (
            <button
              key={r.name}
              aria-pressed={picked === i}
              onClick={() => pick(picked === i ? undefined : i)}
            >
              <i style={{ background: colors[i % colors.length] }} />
              {r.name}
              <b>{r.share.toFixed(1)}%</b>
            </button>
          ))}
        </div>
      </div>
      <p className="comparison">
        <ChartNoAxesColumn size={17} />
        {current
          ? `${current.name} receives ${count(current.allocated)} of ${count(current.demand)} requested units. Share changes by ${delta(current.share - current.priorShare)} pp vs prior.`
          : !p.allocated
            ? 'No units available to distribute.'
            : `${p.regions[0].name} leads at ${p.regions[0].share}% (${delta(p.regions[0].share - p.regions[0].priorShare)} pp vs prior).`}
      </p>
    </section>
  )
}

export function Overview({
  p,
  open,
  review,
  recalculate,
}: {
  p: Plan
  open: (r: Account) => void
  review: () => void
  recalculate: () => void
}) {
  const [advice, setAdvice] = useState('')
  const [checking, setChecking] = useState(false)
  async function verify() {
    setChecking(true)
    try {
      const response = await fetch('/api/allocation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify', revision: p.revision }),
      })
      const reply = await response.json()
      setAdvice(response.ok ? reply.message + ' · ' + reply.source : reply.error)
    } catch {
      setAdvice('Verification unavailable. Retry when the service is reachable.')
    } finally {
      setChecking(false)
    }
  }
  const pending = p.status === 'Pending review'
  const partial = p.rows.find((row) => row.gap > 0)
  const hasDecision = p.permissions.includes('approve') && !offline
  return (
    <>
      <Metrics p={p} />
      {p.warnings.length > 0 && (
        <div className="warning">
          <AlertCircle />
          {p.warnings.join(' ')}
        </div>
      )}
      <div className="overview-grid">
        <Accounts p={p} open={open} />
        <div className="side-stack">
          <Regions p={p} />
          <section className="card insight">
            <h2>
              <Sparkles />
              Allocation insights
            </h2>
            <p>
              {!p.risk ? (
                <>
                  <b>{count(p.minimum)} units</b> reserved for contractual commitments.{' '}
                  {count(p.allocated - p.minimum)} additional units assigned by priority.
                </>
              ) : (
                <>
                  Commitments exceed supply by <b>{count(p.risk)} units</b>. Available stock was prorated
                  across contract minimums.
                </>
              )}
            </p>
            {p.risk ? (
              <p>Restore committed stock before assigning additional units by priority.</p>
            ) : partial ? (
              <p>
                <b>{partial.name}</b> is the highest-ranked account with unmet demand. Replenish{' '}
                {count(partial.gap)} units to close its gap.
              </p>
            ) : (
              <p>All orders are covered. {count(p.surplus)} units remain available.</p>
            )}
            <div className="risk-line">
              <ShieldCheck />
              {p.risk ? count(p.risk) + ' committed units at risk' : 'All contract minimums covered'}
            </div>
            {!offline && (
              <div className="mt-3">
                {advice ? (
                  <p role="status">{advice}</p>
                ) : (
                  <button className="text-link" disabled={checking} onClick={verify}>
                    {checking ? 'Checking…' : 'Verify next action'} <ArrowRight />
                  </button>
                )}
              </div>
            )}
          </section>
          <section className="card decision-box">
            <h2>{offline ? 'Scenario preview' : pending ? 'Plan review' : 'Decision recorded'}</h2>
            <p>
              {offline
                ? 'Open the DEV service to record approval decisions.'
                : pending
                  ? 'Review the proposed allocation before recording a decision.'
                  : p.reason + ' · ' + p.actor}
            </p>
            {pending && hasDecision ? (
              <button className="primary" onClick={review}>
                Review plan <ArrowRight />
              </button>
            ) : p.permissions.includes('recalculate') ? (
              <button className="outline" onClick={recalculate}>
                <Check />
                New scenario
              </button>
            ) : (
              <span className="flex items-center gap-2">
                <CircleCheck size={15} />
                {p.role} access
              </span>
            )}
          </section>
        </div>
      </div>
    </>
  )
}
