import { ExpertDesk } from './ExpertDesk'
import { areaWidget, LayerDisplay, LayerAnswer } from './AreaPanel'
import {
  areas,
  localName,
  askArea,
  suggestedDomain,
  topicDomain,
  layerValue,
  type Advice,
  type Context,
} from './areaData'
import { offline, loadSnapshot } from './business'
import { lead, pillar, canReadLayer, ownsBinding, selectedSite, workspaceFacts } from './systemLink'
import { BusinessValue } from './BusinessValue'
import { AskBrand, PromptTools } from './PromptTools'
import { examples, planChange } from './BusinessIntent'
import { reason, applicableMessages } from './framework'
import { PageFrame } from './PageFrame'
import { ChatHeader, useChatMemory } from './WorkspaceControls'
import { useConversationScroll } from './Conversation'
import { isWorkerRequest, workerNumber } from './worker-intent'
import { DecisionCard, RunProgress, useRunEvents, type RunReceipt } from './RunEvents'
import { tr, phrase, locale } from './locale'
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
} from 'react'
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  rectSortingStrategy,
  arrayMove,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { animate, motion } from 'motion/react'
import { timing, useQuietMotion } from './motion'
import {
  ArrowDown,
  Square,
  ArrowUp,
  ArrowUpRight,
  Boxes,
  Bot,
  PanelLeft,
  ChartNoAxesCombined,
  Check,
  ChevronRight,
  CircleAlert,
  Copy,
  Ellipsis,
  GripVertical,
  Landmark,
  Package,
  Plus,
  Settings2,
  Trash2,
  Truck,
  Headset,
  Users,
  X,
} from 'lucide-react'
import {
  type App,
  type Widget,
  type Binding,
  uid,
  kinds,
  makeWidget,
  agentNames,
  defaultBinding,
  check,
  label,
} from './schema'
import {
  evaluate,
  metric,
  summary,
  priorities,
  ask,
  askRetail,
  compact,
  records,
  type Snapshot,
} from './retail'
import { runControl, inspectGraph } from './control'
import { audit, go, edit, set, modal, notify, runWorkflow, useStudio } from './store'
import { Empty, Field, Icon, Pop, Select, Window, Logo } from './ui'
import { testTeam, templates } from './teams'
import { Corner } from './Art'
import { BoundTable } from './Sources'
import { Plot, Ring, legends } from './Plots'

const colors = {
  Inventory: '#27d2bf',
  Sales: '#70b3fe',
  Workforce: '#b8a1fc',
  Financial: '#f5b84b',
  Operations: '#84cc65',
  Service: '#df9382',
}
const icons = {
  Inventory: Package,
  Sales: ChartNoAxesCombined,
  Workforce: Users,
  Financial: Landmark,
  Operations: Truck,
  Service: Headset,
}
export function setWidget(app: App, id: string, change: Partial<Widget>) {
  edit({ widgets: app.widgets.map((w) => (w.id === id ? { ...w, ...change } : w)) })
}
export const agentMime = 'application/x-fusion-agent'
export function bindAgent(app: App, w: Widget, id: string) {
  const agent = app.agents.find((a) => a.id === id)
  if (!agent) return
  const allowed = agent.permissions ?? kinds
  if (!allowed.length || (w.table && !allowed.includes(w.kind)))
    return notify('Enable widget permissions for this agent first.')
  setWidget(app, w.id, {
    agent: agent.id,
    binding: defaultBinding(agent.id),
    kind: allowed.includes(w.kind) ? w.kind : allowed[0],
  })
  set({ selected: w.id })
}
export function Summary({ app, data }: { app: App; data: Snapshot }) {
  return (
    <motion.section layout="position" className="summary" data-block="summary">
      <svg viewBox="0 0 240 132" preserveAspectRatio="none" aria-hidden>
        {Array.from({ length: 19 }, (_, i) => (
          <path
            key={i}
            d={`M ${20 + i * 5} 150 Q ${60 + i * 7} ${65 - i * 3} ${115 + i * 4} ${75 - i * 3} T 255 ${12 - i * 5}`}
            stroke="#409991"
            opacity={0.38 - i * 0.011}
            strokeWidth=".9"
            fill="none"
          />
        ))}
      </svg>
      <div className="flex items-center gap-2">
        <Logo />
        <h3>{tr('Executive Summary')}</h3>
      </div>
      <p>{summary(app, data)}</p>
    </motion.section>
  )
}
function formatCount(value: number, unit: string) {
  return unit === 'B VND' ? compact(value) : Math.round(value) + (unit === '%' ? '%' : '')
}
function Count({ value, unit }: { value: number; unit: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const reduce = useQuietMotion()
  const displayed = useRef({ value: 0, unit })
  useEffect(() => {
    const el = ref.current!
    function render(n: number) {
      displayed.current = { value: n, unit }
      const text = formatCount(n, unit)
      if (el.textContent !== text) el.textContent = text
    }
    const from = displayed.current.unit === unit ? displayed.current.value : 0
    if (reduce || from === value) return render(value)
    render(from)
    const a = animate(from, value, {
      duration: timing.number,
      ease: timing.ease,
      onUpdate: render,
    })
    return () => a.stop()
  }, [value, unit, reduce])
  return (
    <span className="countValue" data-final={formatCount(value, unit)}>
      <span ref={ref} aria-hidden="true" />
      <span className="sr-only">{formatCount(value, unit)}</span>
    </span>
  )
}
function Key({ color, text }: { color: string; text: string }) {
  return (
    <span className="key">
      <i style={{ background: color }} />
      {tr(text)}
    </span>
  )
}
export function RenderWidget({
  w,
  data: d,
  app,
  pick,
}: {
  w: Widget
  data: Snapshot
  app: App
  pick?: (id: string) => void
}) {
  const metricDisplay = metric(d, w.binding)
  const agent = app.agents.find((a) => a.id === w.agent)!
  const role = useStudio((s) => s.role)
  const selected = useStudio((s) => s.selected)
  const logs = useStudio((s) => s.logs)
  const [record, choose] = useState(0)
  const rows = (d.rows ?? records).filter(
    (r) => d.source === 'Vietnam retail network' || r[1] === d.source,
  )
  const item = rows[record] || rows[0]
  if (!canReadLayer(app, w, role))
    return (
      <Empty>
        {tr('Access restricted')} · {tr(agent?.name ?? w.agent)}
      </Empty>
    )
  if (w.layerId) {
    const ctx = d.business
    const result = ctx && layerValue(ctx.layers, w.layerId, ctx.records, ctx.buffer)
    if (!ctx || ctx.domain !== app.business || !result) return <Empty>{tr('Access restricted')}</Empty>
    return <LayerDisplay domain={ctx.domain} value={result} kind={w.kind} pick={pick} />
  }
  if (
    !w.table &&
    d.business &&
    app.business === d.business.domain &&
    ownsBinding(d.business.domain, w.binding)
  )
    return <BusinessValue app={app} w={w} data={d} facts={d.business} role={role} pick={pick} />
  const { primary, contributors, recommendation } = reason(app, w, d, role)
  const m = {
    ...metricDisplay,
    ...primary,
    insight: contributors.length ? [primary.insight, recommendation].join(' · ') : primary.insight,
  }
  const number = (
    <div className="metric">
      <b>
        <Count value={m.value} unit={m.unit} />
      </b>
      {m.unit === 'at-risk SKUs' ? (
        <small>{tr('SKUs at risk')}</small>
      ) : m.unit === 'B VND' ? (
        <small>VND</small>
      ) : null}
      <span className={'trend ' + (m.risk ? 'warning' : 'success')}>
        {!m.risk && <ArrowUpRight />}
        {tr(m.change)}
      </span>
    </div>
  )
  const run = () => runWorkflow(false, app, w.actionId, w.id)
  if (w.table) return <BoundTable binding={w.table} />
  const text = /short|brief/i.test(w.prompt) ? m.insight.split('.')[0] + '.' : m.insight
  switch (w.kind) {
    case 'Sankey':
      return (
        <>
          <small>Revenue by city and district · billion VND</small>
          <Plot widget={w} data={d} />
        </>
      )
    case 'Message List':
      return (
        <div className="auto messageList">
          <p>{m.insight}</p>
          {rows.slice(0, 3).map((r, i) => (
            <button key={r[0]} className="record" onClick={() => modal('details:' + w.id)}>
              {r[0]}
              <small>
                {w.binding === 'Service'
                  ? ['Delivery delay', 'Return requested', 'Escalated case'][i]
                  : r[3] + ' stock exceptions'}
              </small>
            </button>
          ))}
        </div>
      )
    case 'Change List':
      return (
        <div className="auto messageList">
          <p>{w.binding} · recent changes</p>
          {logs.filter((l) => l.appId === app.id).length ? (
            logs
              .filter((l) => l.appId === app.id)
              .map((l, i) => (
                <div className="record" key={i}>
                  {l.title}
                  <small>{l.detail}</small>
                </div>
              ))
          ) : (
            <Empty>No changes recorded.</Empty>
          )}
        </div>
      )
    case 'Artifacts Review':
      return (
        <div className="auto messageList">
          {app.comms.map((c) => (
            <button className="record" key={c.id} onClick={() => modal('message:' + c.id)}>
              {c.title}
              <small>{c.channel} · Review</small>
            </button>
          ))}
          {!app.comms.length && <Empty>No templates available.</Empty>}
        </div>
      )
    case 'Multicard':
      return (
        <div className="grid2 auto multiCard">
          {rows.map((r) => (
            <div key={r[0]}>
              <small>{r[0]}</small>
              <h3>
                {w.binding === 'Workforce'
                  ? r[4] + '% ready'
                  : w.binding === 'Inventory'
                    ? r[3] + ' at risk'
                    : compact(r[2])}
              </h3>
            </div>
          ))}
        </div>
      )
    case 'Area Chart':
    case 'Line Chart':
    case 'Bar Chart':
    case 'Forecast Chart':
    case 'Heatmap':
      return (
        <>
          {number}
          <Plot widget={w} data={d} />
          {['Line Chart', 'Area Chart', 'Forecast Chart'].includes(w.kind) && (
            <div className="legend">
              <Key
                color={w.binding === 'Inventory' ? legends.teal : legends.blue}
                text={w.binding === 'Inventory' ? 'At risk' : 'Actual'}
              />
              <Key
                color={w.binding === 'Inventory' ? legends.gold : legends.teal}
                text={
                  w.kind === 'Forecast Chart'
                    ? 'Forecast'
                    : w.binding === 'Inventory'
                      ? 'Safety limit'
                      : 'Plan'
                }
              />
            </div>
          )}
        </>
      )
    case 'Donut Chart': {
      const v = Math.min(100, Math.round(m.value)),
        training = Math.round((100 - v) * 0.625)
      return (
        <div className="donut">
          <div>
            <Plot widget={w} data={d} />
            <Ring value={v} />
          </div>
          <div className="stack">
            {['Ready', 'Training', 'Open'].map((label, i) => (
              <div className="row" key={label}>
                <Key color={[legends.teal, legends.blue, legends.gold][i]} text={label} />
                <strong>{[v, training, 100 - v - training][i]}%</strong>
              </div>
            ))}
          </div>
        </div>
      )
    }
    case 'Data Table':
      if (w.binding === 'Financial')
        return (
          <div className="auto">
            <table>
              <thead>
                <tr>
                  <th>{tr('District')}</th>
                  <th>{tr('Plan')}</th>
                  <th>{tr('Actual')}</th>
                  <th>{tr('Change')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(([district, , revenue]) => (
                  <tr key={district}>
                    <td>{district}</td>
                    <td>{compact(revenue * 0.93)}</td>
                    <td>{compact(revenue)}</td>
                    <td className="success">+{compact(revenue * 0.07)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      return (
        <div className="auto">
          <table>
            <thead>
              <tr>
                <th>District</th>
                <th>VND</th>
                <th>{tr('Risk')}</th>
                <th>{tr('Ready')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r[0]}>
                  <td>{r[0]}</td>
                  <td>{compact(r[2])}</td>
                  <td>{r[3]}</td>
                  <td>{r[4]}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    case 'Record List':
      if (w.binding === 'Sales')
        return (
          <div className="auto dealRows">
            {rows.map(([district, city, revenue, risk], i) => (
              <button
                key={district}
                aria-expanded={record === i}
                className="record"
                onClick={() => choose(record === i ? -1 : i)}
              >
                <span>
                  <strong>
                    {district} · {compact(0.67 * revenue)}
                  </strong>
                  {record === i && (
                    <small>
                      {city} · {risk} {tr('SKUs at risk')}
                    </small>
                  )}
                </span>
                <b className={risk >= 7 ? 'danger' : risk >= 4 ? 'warning' : 'success'}>
                  {tr(risk >= 7 ? 'High risk' : risk >= 4 ? 'At risk' : 'Healthy')}
                </b>
                <ChevronRight />
              </button>
            ))}
          </div>
        )
      return (
        <div className="auto">
          {rows.map((r, i) => (
            <button className="record" key={r[0]} onClick={() => choose(i)}>
              {r[0]}
              <span>
                {record === i ? r[3] + ' at risk · ' : ''}
                {compact(r[2])}
              </span>
            </button>
          ))}
        </div>
      )
    case 'Record Detail':
      return (
        <div className="fill stack">
          <select aria-label="District" value={item[0]} onChange={(e) => choose(e.target.selectedIndex)}>
            {rows.map((r) => (
              <option key={r[0]}>{r[0]}</option>
            ))}
          </select>
          <p>
            {item[1]} · {compact(item[2])} revenue · {item[3]} at-risk SKUs · {item[4]}% ready
          </p>
        </div>
      )
    case 'Timeline':
      return (
        <div className="auto">
          {logs
            .filter((l) => l.appId === app.id)
            .slice(0, 6)
            .map((l, i) => (
              <p key={i}>✓ {l.title}</p>
            ))}
          {!logs.some((l) => l.appId === app.id) && <Empty>No activity yet.</Empty>}
        </div>
      )
    case 'Workflow Flow':
      return (
        <div className="auto">
          {app.nodes.map((n) => (
            <p key={n.id}>↓ {n.title}</p>
          ))}
        </div>
      )
    case 'Progress Tracker':
      return (
        <div className="fill">
          {number}
          <progress max="100" value={Math.min(m.value, 100)} />
          <p>{text}</p>
        </div>
      )
    case 'Priority List':
      return (
        <div className="auto">
          {priorities(app, d).map((p) => (
            <button key={p.title} onClick={() => modal('priority:' + p.binding)} className="record">
              {p.title}
              <ChevronRight />
            </button>
          ))}
        </div>
      )
    case 'Action Panel':
      return (
        <div className="fill stack">
          <button className="btn primary" onClick={run}>
            {tr('Run workflow')}
          </button>
          <button className="btn" onClick={() => modal('history')}>
            {tr('Execution history')}
          </button>
        </div>
      )
    case 'Approval Card':
      return (
        <div className="fill stack">
          <p>{text}</p>
          <button className="btn" onClick={() => modal('priority:' + w.binding)}>
            Review request
          </button>
        </div>
      )
    case 'Summary Card':
      return <p className="fill">{summary(app, d)}</p>
    case 'Insight Card':
      return (
        <div className="fill stack">
          <Logo />
          <p>{text}</p>
          <small>
            {tr(agent.name)} · {tr('Simulated')}
          </small>
        </div>
      )
    case 'Alert Card':
      return (
        <div className={'fill stack ' + (m.risk ? 'warning' : 'success')}>
          {m.risk ? <CircleAlert /> : <Check />}
          <strong>{text}</strong>
        </div>
      )
    case 'Recommendation Card':
      return (
        <div className="fill stack">
          <p>{text}</p>
          <button className="link" onClick={run}>
            Review recommended workflow <ArrowUpRight />
          </button>
        </div>
      )
    default:
      return (
        <div className="fill">
          {number}
          <p>{text}</p>
          {selected === w.id && <small>{tr(agent.name)}</small>}
        </div>
      )
  }
}
function Tile({
  app,
  w,
  index,
  layout,
  data,
  runtime,
}: {
  app: App
  w: Widget
  index: number
  layout: boolean
  data: Snapshot
  runtime: boolean
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: w.id,
    disabled: runtime,
  })
  const selected = useStudio((s) => s.selected === w.id)
  const [size, resize] = useState<{ height: number; span: number }>()
  const drag = useRef({ x: 0, y: 0, col: 50, start: 6 })
  const span = size?.span ?? (app.columns === 1 ? 12 : app.columns === 3 && w.span === 6 ? 4 : w.span)
  const move = (delta: number) =>
    edit({
      widgets: arrayMove(
        app.widgets,
        index,
        Math.max(0, Math.min(app.widgets.length - 1, index + delta)),
      ),
    })
  const open = () => set({ selected: w.id })
  const Symbol = icons[w.binding]
  const reduced = useQuietMotion()
  function start(e: PointerEvent<HTMLButtonElement>) {
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = {
      x: e.clientX,
      y: e.clientY,
      col: (e.currentTarget.closest('.grid12')?.clientWidth || 600) / 12,
      start: span,
    }
  }
  return (
    <div
      ref={setNodeRef}
      data-slot={w.id}
      data-block={layout ? 'agent' : 'widget'}
      className={'unit ' + (isDragging ? 'dragging' : '')}
      style={{
        gridColumn: 'span ' + span,
        height: layout ? Math.max(128, (size?.height ?? w.height) - 126) : (size?.height ?? w.height),
        transform: CSS.Transform.toString(transform),
        transition,
      }}
    >
      <motion.article
        layout={!isDragging && !size && !reduced ? 'position' : false}
        initial={reduced ? false : { opacity: 0, scale: 0.97, y: 5 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{
          duration: timing.widget,
          delay: Math.min(index, 5) * timing.stagger,
          ease: timing.ease,
          layout: { type: 'spring', duration: timing.reflow, bounce: 0.06 },
        }}
        className={'tile ' + (!runtime && selected ? 'selected' : '')}
        style={{ '--tint': colors[w.binding] } as CSSProperties}
        onClick={runtime ? undefined : open}
        onDragOver={
          runtime
            ? undefined
            : (e) => {
                if (e.dataTransfer.types.includes(agentMime)) {
                  e.preventDefault()
                  e.currentTarget.classList.add('slotDrop')
                }
              }
        }
        onDragLeave={(e) => e.currentTarget.classList.remove('slotDrop')}
        onDrop={
          runtime
            ? undefined
            : (e) => {
                e.currentTarget.classList.remove('slotDrop')
                const id = e.dataTransfer.getData(agentMime)
                if (!id) return
                e.preventDefault()
                bindAgent(app, w, id)
              }
        }
      >
        <div className="tileHead">
          {!runtime && (
            <button className="handle" {...attributes} {...listeners} aria-label={'Move ' + w.title}>
              <GripVertical />
            </button>
          )}
          <Symbol />
          <h3>{tr(w.title)}</h3>
          {runtime ? (
            <Icon i={ArrowUpRight} name={'Details ' + w.title} on={() => modal('details:' + w.id)} />
          ) : (
            <div onClick={(e) => e.stopPropagation()}>
              <Pop
                label={'Edit ' + w.title}
                trigger={<Ellipsis />}
                choices={[
                  ['Widget settings', open, Settings2],
                  ['App framework', () => modal('framework:' + w.id), Boxes],
                  ['Move up', () => move(-1), ArrowUp],
                  ['Move down', () => move(1), ArrowDown],
                  [
                    'Duplicate',
                    () =>
                      edit({ widgets: [...app.widgets, { ...w, title: w.title + ' copy', id: uid() }] }),
                    Copy,
                  ],
                  [
                    'Remove',
                    () => {
                      edit({ widgets: app.widgets.filter((t) => t.id !== w.id) })
                      set({ selected: '' })
                    },
                    Trash2,
                  ],
                ]}
              />
            </div>
          )}
        </div>
        {layout ? (
          <>
            <i className="shortRule" />
            <button className="agentTag" onClick={open}>
              <Bot />
              <span>
                <strong>{tr(app.agents.find((a) => a.id === w.agent)?.name || '')}</strong>
                <small>
                  {w.table
                    ? w.table.snapshot.provider + ' · ' + w.table.snapshot.rows.length + ' rows'
                    : tr(w.kind)}
                </small>
              </span>
            </button>
          </>
        ) : (
          <div className="tileViewport" role="region" tabIndex={0} aria-label={tr(w.title)}>
            <RenderWidget app={app} w={w} data={data} />
          </div>
        )}
        {!runtime && (
          <button
            className="resize"
            title="Resize widget"
            aria-label={'Resize ' + w.title}
            onPointerDown={start}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                const d = drag.current
                resize({
                  height: Math.max(200, Math.min(500, w.height + Math.round(e.clientY - d.y))),
                  span: Math.max(3, Math.min(12, d.start + Math.round((e.clientX - d.x) / d.col))),
                })
              }
            }}
            onPointerCancel={() => resize(undefined)}
            onPointerUp={() => {
              if (size) setWidget(app, w.id, size)
              resize(undefined)
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowLeft')
                setWidget(app, w.id, {
                  span: Math.max(3, Math.min(12, w.span + (e.key === 'ArrowRight' ? 1 : -1))),
                })
            }}
          />
        )}
      </motion.article>
    </div>
  )
}
function Ask({
  app,
  data,
  runtime,
  dock = false,
  header,
}: {
  header?: { close: () => void; toggle: () => void; scope: string }
  app: App
  data: Snapshot
  runtime: boolean
  dock?: boolean
}) {
  const [suggestion, suggest] = useState<{ answer: Advice; ctx: Context }>()
  const resultCard = suggestion &&
    (!app.business ||
      (app.business === suggestion.ctx.domain &&
        selectedSite(app.business) === suggestion.ctx.site)) && <LayerAnswer app={app} {...suggestion} />
  const [proposal, propose] = useState<{ base: App; patch: Partial<App>; changes: string[] }>()
  const [finance, recommend] = useState(false)
  const [scope, focus] = useState('')
  const [loading, wait] = useState(false)
  const [cancellable, setCancellable] = useState(false)
  const [review, mark] = useState(false)
  const [canShare, share] = useState(false)
  const routes = (app.teams ?? []).flatMap((t) =>
    t.release?.tools.includes('Integrate')
      ? t.release.workers.flatMap((id) => {
          const worker = app.agents.find((a) => a.id === id)
          return worker ? [{ id: t.id + '/' + id, team: t.release!, worker }] : []
        })
      : [],
  )
  const route = routes.find((r) => r.id === scope)
  const display =
    route &&
    app.widgets.find(
      (w) =>
        w.agent === route.worker.id &&
        !w.table &&
        (!route.worker.permissions || route.worker.permissions.includes(w.kind)),
    )
  const slot = app.widgets.find((w) => w.id === scope)
  const team = route?.team ?? app.teams?.find((t) => t.id === scope)?.release
  const record = (data.rows ?? records).find((r) => r[0] === scope)
  const memory = useChatMemory(header?.scope ?? '')
  const { messages } = memory
  const [mode, setMode] = useState('build')
  const [pending, submitted] = useState('')
  const [failure, fail] = useState('')
  const live = useRunEvents()
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])
  const conversation = useConversationScroll()
  const [input, type] = useState(''),
    [reply, setReply] = useState('')
  const role = useStudio((s) => s.role)
  async function submit(inputValue = input) {
    const input = inputValue
    if (!input.trim() || loading || memory.busy) return
    const respond = (answer: string, receipt?: RunReceipt) => {
      setReply(answer)
      if (answer && dock) {
        memory.append([input, answer, mode, receipt])
        submitted('')
      }
    }
    if (dock) {
      submitted(input)
      fail('')
    }
    mark(false)
    suggest(undefined)
    share(false)
    setReply('')
    try {
      if (isWorkerRequest(input)) {
        submitted('')
        modal('team-management:' + workerNumber(input))
        type('')
        return
      }
      const target =
        app.business ??
        (!runtime &&
        (topicDomain(input) ||
          /workflow|quy trình|widget|biểu đồ|chart|ワークフロー|سير العمل/i.test(input))
          ? suggestedDomain(input)
          : undefined)
      if (
        !offline() &&
        !team &&
        !route &&
        !record &&
        !slot?.table &&
        scope !== 'payables-flow' &&
        scope !== 'retail-insights' &&
        target &&
        (runtime ||
          mode !== 'build' ||
          ((target === 'talent' || target === 'cx') &&
            /\b(shift|department|discount|probability|amount|contract term|ca|phòng ban|chiết khấu|xác suất|giá trị|thời hạn hợp đồng)\b/i.test(
              input,
            )) ||
          !planChange(app, input).changes.length ||
          /workflow|quy trình|分析|سير العمل|widget|biểu đồ|chart/i.test(input))
      ) {
        const agent = app.agents.find((a) => a.id === lead(app, target))
        if (
          !agent?.roles.includes(role) ||
          !agent.tools.includes('Read retail snapshot') ||
          !app.roles.includes(role) ||
          app.askEnabled === false ||
          (slot && !canReadLayer(app, slot, role))
        )
          throw Error(tr('Access restricted'))
        const task = new AbortController()
        controller.current = task
        setCancellable(true)
        wait(true)
        propose(undefined)
        recommend(false)
        const fresh = await loadSnapshot(target, selectedSite(target), task.signal)
        const facts = workspaceFacts(target, fresh.records)
        const ctx = { domain: target, site: facts.site, recordId: facts.record.id, buffer: facts.buffer }
        const priorTopic =
          suggestion?.ctx.domain === ctx.domain &&
          suggestion.ctx.site === ctx.site &&
          suggestion.ctx.recordId === ctx.recordId &&
          fresh.stateRevision === suggestion.answer.stateRevision
            ? suggestion.answer.topicId
            : undefined
        const answer = await askArea(ctx, input, task.signal, slot?.layerId, slot?.topicId, priorTopic)
        if (task.signal.aborted) return
        if (!canReadLayer(app, areaWidget(ctx.domain, answer), role))
          throw Error(tr('Access restricted'))
        type('')
        respond(answer.text)
        suggest({ ctx: { ...ctx, recordId: answer.recordId }, answer })
        return
      }
      if (dock && mode !== 'build') {
        const agent = app.agents.find(
          (a) =>
            a.id === 'Inventory' && a.roles.includes(role) && a.tools.includes('Read retail snapshot'),
        )
        if (!agent) throw Error(tr('Access restricted'))
        const task = new AbortController()
        controller.current = task
        setCancellable(true)
        wait(true)
        type('')
        const prior = messages
          .filter(([, , context]) => context === mode)
          .slice(-3)
          .flatMap(([q, a]) => [
            { role: 'user', content: q.slice(0, 1500) },
            { role: 'assistant', content: a.slice(0, 1500) },
          ])
        const { result, receipt } = await live.request(
          '/v1/responses',
          JSON.stringify({
            model: 'local-policy',
            input: prior.length ? [...prior, { role: 'user', content: input.trim() }] : input.trim(),
            source: data.source,
            revision: data.revision ?? null,
            app: app.id,
            agent: agent.id,
            block: mode,
            locale: locale(),
            store: false,
            tools: ['retail_metrics'],
            tool_choice: 'required',
          }),
          '',
          task.signal,
        )
        if (typeof result?.output_text !== 'string') throw Error('No verified model response')
        const lines = result.output_text.split('\n')
        if (lines[0] === data.source) lines[0] = tr(data.source)
        respond(lines.join('\n'), receipt)
        return
      }
      if (scope === 'retail-insights') {
        if (
          !app.agents.some(
            (agent) => agent.roles.includes(role) && agent.tools.includes('Read retail snapshot'),
          )
        )
          throw Error(tr('Access denied'))
        wait(true)
        respond(await askRetail(data, input))
        type('')
        return
      }
      if (scope === 'payables-flow' && app.control) {
        const agent = app.agents.find((a) => a.id === 'Invoice')
        if (!agent?.roles.includes(role) || !agent.tools.includes('Read retail snapshot'))
          throw Error('Invoice Agent access restricted.')
        const issue = inspectGraph(app.control)[0]
        if (issue) throw Error(issue)
        wait(true)
        const result = await runControl(app.control, input, 'run')
        const detail =
          result.status === 'Approval'
            ? 'Open Approvals for human review.'
            : result.status === 'Blocked'
              ? result.trace.at(-1)?.output
              : 'Resume in Workflow Builder → Run history.'
        respond(
          (result.answer || detail) +
            '\nPayables Agent · ' +
            tr(result.status) +
            ' · ' +
            result.trace.length +
            ' ' +
            tr('steps'),
        )
        type('')
        audit('Ask Oracle · Payables', result.status)
        return
      }
      if (route) {
        const r = evaluate(route.worker, data, role, input)
        respond(route.team.format === 'JSON' ? JSON.stringify(r, null, 2) : r.insight + '\n' + r.source)
        share(true)
        type('')
        return
      }
      if (team) {
        wait(true)
        const result = await testTeam(
          team,
          team.template === templates[0] ? JSON.stringify({ learningCreationInput: input }) : input,
        )
        respond(
          team.format === 'JSON'
            ? JSON.stringify(result, null, 2)
            : result.text + '\n' + result.source + ' · Simulation',
        )
        mark(result.review)
        share(!result.review)
        type('')
        return
      }
      if (record) {
        respond(
          record[0] +
            ' · ' +
            record[1] +
            ' · ' +
            compact(record[2]) +
            ' revenue · ' +
            record[3] +
            ' at-risk SKUs · ' +
            record[4] +
            '% shift coverage · ' +
            record[5] +
            '% on-time delivery.',
        )
        type('')
        return
      }
      if (slot) {
        const agent = app.agents.find((a) => a.id === slot.agent)!
        if (
          !agent.roles.includes(role) ||
          !agent.tools.includes(slot.table ? 'Read bound table' : 'Read retail snapshot')
        )
          throw Error('Access restricted.')
        respond(ask('' + (slot.table ? 'table' : input), { ...app, widgets: [slot] }, role, data))
        type('')
        return
      }
      if (/explain.*app|giải thích.*ứng dụng|アプリ.*説明|اشرح التطبيق/i.test(input)) {
        respond(
          [
            tr(app.name),
            tr(app.description),
            ...app.widgets.map((w) => tr(w.title) + ' · ' + tr(w.kind)),
          ].join('\n'),
        )
        type('')
        return
      }
      const plan = planChange(app, input)
      const q = label(examples.find((x) => tr(x) === input) ?? input)
      if (
        !runtime &&
        dock &&
        /financ|tai chinh|財務|المالية/.test(q) &&
        /expert|which|what|who|nao|chuyen gia|どの|من/.test(q)
      ) {
        recommend(true)
        propose(undefined)
        respond(tr('Choose a finance specialist to add to the canvas.'))
      } else if (!runtime && plan.changes.length) {
        recommend(false)
        if (
          dock &&
          (plan.changes.length > 1 ||
            plan.changes.some((x) => x.startsWith('−')) ||
            !/^add |^them /.test(q))
        ) {
          propose({ ...plan, base: app })
          respond(tr('Review the proposed changes.'))
        } else {
          const errors = check({ ...app, ...plan.patch })
          if (errors.length) throw Error(errors[0])
          edit(plan.patch)
          propose(undefined)
          respond(plan.changes.map((x) => x.replace(/^\+ /, tr('Added') + ' ')).join(' · '))
        }
      } else respond(ask(input, app, role, data))
      type('')
    } catch (e) {
      if (controller.current?.signal.aborted) {
        submitted('')
        type(input)
        return
      }
      const message = tr(e instanceof Error ? e.message : String(e))
      if (dock) {
        type(input)
        fail(message)
      } else respond(message)
    } finally {
      wait(false)
      controller.current = null
      setCancellable(false)
    }
  }
  return (
    <>
      {header && (
        <ChatHeader
          memory={memory}
          locked={loading || live.unconfirmed}
          close={header.close}
          toggle={header.toggle}
        />
      )}
      {dock && (
        <div
          ref={conversation.feed}
          onScroll={conversation.onScroll}
          className="chatLog auto stack"
          aria-live="polite"
        >
          {app.description && <div className="userBubble">{tr(app.description)}</div>}
          <div className="chatBubble agentList">
            <p>
              {app.widgets.length
                ? tr('I matched your brief with these agents. Select one to adjust its settings.')
                : tr('Describe a section to start your application.')}
            </p>
            {app.widgets.map((w) => (
              <button className="workerMatch" key={w.id} onClick={() => set({ selected: w.id })}>
                <Bot />
                <span>
                  {tr(w.title)}
                  <small>{tr(w.kind)}</small>
                </span>
              </button>
            ))}
            <button className="reviewTeam" onClick={() => modal('delivery:map')}>
              <ArrowUpRight />
              {tr('Review dependencies')}
            </button>
          </div>
          {!messages.length && !pending && (
            <div className="chips">
              <button onClick={() => modal('team-management')}>{tr('Team Management Agent')}</button>
              {data.storage && (
                <button
                  onClick={() => {
                    setMode('actions')
                    type(tr('Review inventory risks'))
                  }}
                >
                  {tr('Review inventory risks')}
                </button>
              )}
              {[examples[3], examples[0], 'Add a budget bar chart'].map((t) => (
                <button
                  key={t}
                  onClick={() => {
                    setMode('build')
                    type(tr(t))
                  }}
                >
                  {tr(t)}
                </button>
              ))}
            </div>
          )}
          {messages.map(([q, a, , receipt], i) => (
            <div className="stack chatExchange" key={receipt?.ticket.id ?? i}>
              {q && <div className="userBubble">{q}</div>}
              <div className="chatBubble">{a}</div>
              {receipt?.snapshot.review && <DecisionCard receipt={receipt} access={() => ''} />}
            </div>
          ))}
          {pending && (
            <div className="stack chatExchange">
              <div className="userBubble">{pending}</div>
              {loading && <RunProgress progress={live.progress} />}
              {failure && (
                <div className="chatFailure" role="alert">
                  {failure}
                  <button
                    className="link"
                    onClick={() => {
                      type(pending)
                      void submit(pending)
                    }}
                  >
                    {tr(live.unconfirmed ? 'Check status' : 'Retry')}
                  </button>
                </div>
              )}
            </div>
          )}
          {finance && (
            <div className="financeChoices">
              <div className="chatBubble financeNotes">
                <strong>{tr('Financial Planning')}</strong>
                <p>
                  {phrase(
                    'Compare forecasts with actual spending and flag shortfalls.',
                    'So sánh dự báo với chi tiêu thực tế và phát hiện thiếu hụt.',
                    '実績と予測を比較し、不足を検出します。',
                    'قارن التوقعات بالإنفاق الفعلي وحدد النقص.',
                  )}
                </p>
                <strong>{tr('Budget')}</strong>
                <p>
                  {phrase(
                    'Find teams that are approaching their budget limits.',
                    'Xác định bộ phận sắp vượt ngân sách.',
                    '予算の上限に近い部門を特定します。',
                    'حدد الفرق التي تقترب من حدود الميزانية.',
                  )}
                </p>
                <strong>{tr('Cash Flow')}</strong>
                <p>
                  {phrase(
                    'Check upcoming payments against expected receipts.',
                    'Đối chiếu các khoản sắp thanh toán với dòng tiền dự kiến.',
                    '今後の支払いと入金予定を照合します。',
                    'قارن الدفعات المقبلة بالمقبوضات المتوقعة.',
                  )}
                </p>
              </div>
              {(['Financial', 'Budget', 'Cash Flow'] as const).map((id) => (
                <button
                  key={id}
                  onClick={() => {
                    const w = makeWidget(
                      id,
                      id === 'Financial' ? 'Bar Chart' : 'Line Chart',
                      tr(id === 'Financial' ? 'Financial Planning' : id),
                    )
                    propose({
                      base: app,
                      patch: { widgets: [...app.widgets, w] },
                      changes: ['+ ' + w.title],
                    })
                    recommend(false)
                  }}
                >
                  <ArrowUpRight />
                  {tr('Clone')} {tr(id === 'Financial' ? 'Financial Planning' : id)}
                </button>
              ))}
            </div>
          )}
          {resultCard}
          {proposal && (
            <div className="pendingChanges">
              {proposal.changes.map((c, i) => (
                <p key={i}>{c}</p>
              ))}
              {proposal.base !== app && (
                <small>{tr('The draft changed. Submit the request again.')}</small>
              )}
              <div>
                <button
                  className="btn primary"
                  disabled={proposal.base !== app}
                  onClick={() => {
                    const issues = check({ ...app, ...proposal.patch })
                    if (issues.length) {
                      notify(issues[0])
                      return
                    }
                    edit(proposal.patch)
                    audit(tr('Applied changes'), proposal.changes.join(' · '))
                    propose(undefined)
                    memory.append(['', tr('Applied changes') + ' · ' + proposal.changes.length, 'build'])
                  }}
                >
                  {tr('Apply changes')}
                </button>
                <button onClick={() => propose(undefined)}>{tr('Discard')}</button>
              </div>
            </div>
          )}
        </div>
      )}
      {dock && conversation.jump}
      <form
        className="ask cleanPrompt"
        data-block={runtime ? 'ask' : undefined}
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <AskBrand
          name={dock ? 'Chat options' : 'Ask Oracle options'}
          current={dock ? mode : scope || app.askPrompt || 'Ask Oracle'}
        >
          {!dock && (
            <select
              className="scope"
              aria-label={tr('Ask Oracle scope')}
              value={scope}
              disabled={loading}
              onChange={(e) => {
                if (e.target.value === 'models') {
                  modal('operations:agent')
                  return
                }
                if (e.target.value === 'team-management') {
                  modal('team-management')
                  return
                }
                focus(e.target.value)
                setReply('')
                mark(false)
              }}
            >
              <option value="">{tr('All records')}</option>
              {app.teams?.some((t) => t.release) && (
                <optgroup label={tr('Agent teams')}>
                  {app.teams
                    .filter((t) => t.release)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.release!.name}
                      </option>
                    ))}
                </optgroup>
              )}
              {routes.length > 0 && (
                <optgroup label={tr('Team workers')}>
                  {routes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.team.name} · {r.worker.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {app.control && (
                <optgroup label={tr('Workflow agents')}>
                  <option value="payables-flow">
                    {tr('Payables Agent')} · {tr(app.control.name)}
                  </option>
                </optgroup>
              )}
              <optgroup label={tr('Agent slots')}>
                {app.widgets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {tr(w.title)}
                  </option>
                ))}
              </optgroup>
              <optgroup label={tr('Selected records')}>
                {(data.rows ?? records)
                  .filter((r) => data.source === 'Vietnam retail network' || r[1] === data.source)
                  .map((r) => (
                    <option key={r[0]}>{r[0]}</option>
                  ))}
              </optgroup>
              <option value="models">OpenAI · GLM</option>
              <option value="team-management">HCM · {tr('Team Management Agent')}</option>
              {data.storage && <option value="retail-insights">{tr('Retail intelligence')}</option>}
            </select>
          )}
          {dock && data.storage && (
            <select
              className="composerMode"
              aria-label={tr('Chat mode')}
              value={mode}
              disabled={loading || live.unconfirmed}
              onChange={(e) => {
                setMode(e.target.value)
                fail('')
                submitted('')
              }}
            >
              <option value="build">{tr('Build')}</option>
              <option value="ask_oracle">{tr('Ask')}</option>
              <option value="actions">{tr('Actions')}</option>
            </select>
          )}
          <Icon name="Agent runtime" i={Bot} on={() => modal('agent-runtime:' + scope)} />
        </AskBrand>
        <input
          value={input}
          disabled={loading}
          maxLength={app.business ? 2000 : 4000}
          readOnly={live.unconfirmed}
          onChange={(e) => type(e.target.value)}
          aria-label={tr('Ask AI')}
          title={app.askPrompt || 'Ask Oracle'}
        />
        <PromptTools value={input} change={type} disabled={loading || live.unconfirmed} />
        {cancellable ? (
          <button
            key="stop"
            type="button"
            aria-label={phrase('Stop response', 'Dừng trả lời', '応答を停止', 'إيقاف الرد')}
            onClick={() => controller.current?.abort()}
          >
            <Square fill="currentColor" aria-hidden="true" />
          </button>
        ) : (
          <button
            key="submit"
            type="submit"
            aria-label={tr('Ask')}
            disabled={!input.trim() || loading || memory.busy}
          >
            <ArrowUp />
          </button>
        )}
      </form>
      {loading && !dock && (
        <div role="status" className={runtime ? 'skeleton' : 'response'}>
          {!dock && !runtime && tr('Preparing an answer')}
        </div>
      )}
      {reply && !dock && (
        <div className="response">
          <Icon i={X} on={() => setReply('')} name="Dismiss answer" />

          <p>{reply}</p>
          {resultCard}
          {team && review && (
            <div className="chips">
              {['Approve', 'Reject'].map((choice) => (
                <button
                  key={choice}
                  onClick={() => {
                    mark(false)
                    share(choice === 'Approve')
                    audit('Team review', choice + ' · ' + team.name)
                    setReply(reply + '\n' + choice + ' · Recorded locally. No external action.')
                  }}
                >
                  {choice}
                </button>
              ))}
            </div>
          )}
          {team && canShare && (
            <div className="chips">
              {display && team.tools.includes('Navigate') && (
                <button onClick={() => modal('details:' + display.id)}>Open display</button>
              )}
              {team.tools.includes('Communicate') && app.suggest !== false && (
                <button onClick={() => set({ modal: 'message:answer', replyDraft: reply })}>
                  {tr('Draft communication')}
                </button>
              )}
            </div>
          )}
          {scope === 'payables-flow' && (
            <div className="chips">
              <button onClick={() => go('designer')}>{tr('Workflow Builder')}</button>
              <button onClick={() => go('approvals')}>{tr('Approvals')}</button>
            </div>
          )}
          {!team && scope !== 'payables-flow' && scope !== 'retail-insights' && (
            <div className="chips">
              {slot && <button onClick={() => modal('details:' + slot.id)}>Open display</button>}
              <button onClick={() => runWorkflow(false, app, slot?.actionId, slot?.id)}>
                Run action
              </button>
              {app.comms.length > 0 && (
                <button onClick={() => modal('message:' + app.comms[0].id)}>
                  {tr('Draft communication')}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </>
  )
}
export function Canvas({
  app,
  data,
  runtime = false,
  initialized = true,
  heading,
  settings,
  controls,
}: {
  heading: ReactNode
  settings: (show?: boolean) => void
  controls: ReactNode
  app: App
  data: Snapshot
  runtime?: boolean
  initialized?: boolean
}) {
  const host = useRef<HTMLDivElement>(null)
  const [layout, design] = useState(!runtime)
  const quiet = useQuietMotion()
  const selected = useStudio((s) => s.selected)
  const guided = useStudio((s) => s.guided)
  const [dock, chat] = useState(() => !!guided && !runtime && window.innerWidth >= 1181)
  useEffect(() => {
    if (selected && !runtime && host.current && host.current.clientWidth < 620) chat(false)
  }, [selected, runtime])
  function closeChat() {
    chat(false)
    if (guided && !floating && window.innerWidth >= 1181) settings(true)
  }
  const [floating, float] = useState(false)
  const role = useStudio((s) => s.role)
  const scope = JSON.stringify([app.id, role, data.source, data.revision ?? null, locale()])
  const risk = app.widgets.some((w) => !w.table && w.binding === 'Inventory') && data.risk > 0
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  return (
    <div
      ref={host}
      className={'surface canvasHost ' + (runtime ? 'runtime' : layout ? 'blueprint' : '')}
    >
      {dock && (
        <motion.aside
          className={'assistantDock ' + (floating ? 'floatingChat' : '')}
          initial={quiet ? false : { opacity: 0, x: document.dir === 'rtl' ? 16 : -16 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: timing.panel, ease: timing.ease }}
        >
          <Ask
            key={scope}
            app={app}
            data={data}
            runtime={false}
            dock
            header={{ scope, close: closeChat, toggle: () => float(!floating) }}
          />
        </motion.aside>
      )}
      <div className="canvasColumn">
        {heading}
        {!runtime && (
          <div className="panelTitle">
            <Icon
              i={PanelLeft}
              name="Build chat"
              on={() => {
                set({ selected: '' })
                if (dock) closeChat()
                else chat(true)
              }}
              active={dock}
            />
            <h3>{tr('Application Canvas')}</h3>
            <div className="viewSwitch">
              <button aria-pressed={layout} onClick={() => design(true)}>
                {tr('Layout')}
              </button>
              <button aria-pressed={!layout} onClick={() => design(false)}>
                {tr('Data')}
              </button>
            </div>

            <button className="btn mini" onClick={() => modal('widget')}>
              <Plus />
              {tr('Add widget')}
            </button>
            <Icon name="Application settings" i={Settings2} on={() => settings()} />
          </div>
        )}
        {runtime && (
          <div className="runtimeHeading">
            <Corner />
            <div className="eyebrow">
              {app.widgets.length > 0 && app.widgets.every((w) => w.table)
                ? 'Read-only · ' +
                  Array.from(new Set(app.widgets.map((w) => w.table!.snapshot.provider))).join(' + ')
                : tr(app.source) +
                  ' · VND' +
                  (data.revision
                    ? ' · Jupyter · ' + data.revision.slice(0, 8) + ' · ' + tr('Includes estimates')
                    : '') +
                  (data.storage === 'adb' ? ' · Autonomous Database' : '')}
            </div>
            <h1>{tr(app.name)}</h1>
            {app.subtitle && <p>{app.subtitle}</p>}
          </div>
        )}
        <div className={'canvas ' + (runtime ? 'auto' : 'fixedCanvas')}>
          {dock && app.askEnabled !== false && (
            <button data-block="ask" className="canvasAsk" onClick={closeChat}>
              <span className="oracleRing" />
              {tr('Ask Oracle')}
              <ArrowUpRight />
            </button>
          )}
          {!dock && !runtime && (
            <div className="canvasPrompt" data-block="ask">
              <Ask app={app} data={data} runtime={false} />
            </div>
          )}
          {!dock && runtime && app.askEnabled !== false && <Ask app={app} data={data} runtime />}
          {app.summary &&
            (runtime ? (
              <motion.section
                data-block="summary"
                className={'execInsight ' + (risk ? 'atRisk' : '')}
                initial={quiet ? false : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: timing.widget, ease: timing.ease }}
              >
                <h2>
                  {risk
                    ? phrase(
                        data.risk + ' SKUs Need Replenishment Across ' + data.stores + ' Stores',
                        data.risk + ' SKU cần bổ sung tại ' + data.stores + ' cửa hàng',
                        data.stores + '店舗で' + data.risk + '品目の補充が必要です',
                        'يلزم تجديد مخزون ' + data.risk + ' صنفًا في ' + data.stores + ' متجرًا',
                      )
                    : tr('Executive Summary')}
                </h2>
                <p>{summary(app, data)}</p>
              </motion.section>
            ) : (
              <Summary app={app} data={data} />
            ))}
          <DndContext
            id="dashboard"
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={({ active, over }) => {
              if (!over || active.id === over.id) return
              edit({
                widgets: arrayMove(
                  app.widgets,
                  app.widgets.findIndex((w) => w.id === active.id),
                  app.widgets.findIndex((w) => w.id === over.id),
                ),
              })
            }}
          >
            {initialized ? (
              <SortableContext items={app.widgets} strategy={rectSortingStrategy}>
                <GridFrame runtime={runtime} selected={selected} key={String(layout)}>
                  <div className="grid12">
                    {app.widgets.map((w, i) => (
                      <Tile
                        key={w.id}
                        layout={layout}
                        w={w}
                        app={app}
                        data={data}
                        runtime={runtime}
                        index={i}
                      />
                    ))}
                  </div>
                </GridFrame>
              </SortableContext>
            ) : (
              <div className="skeleton" />
            )}
          </DndContext>
          {!app.widgets.length && (
            <Empty>
              <Boxes />
              <h3>{tr('Start with a widget')}</h3>Use Ask AI or choose a section from the library.
            </Empty>
          )}
          {!runtime && (
            <button className="dashed" onClick={() => modal('section')}>
              <Plus />
              {tr('Add section')}
            </button>
          )}
        </div>
        <footer className="canvasFooter">{controls}</footer>
      </div>
    </div>
  )
}
export function Library({ app, section }: { app: App; section: boolean }) {
  const [query, search] = useState('')
  const [agent, choose] = useState<Widget['agent']>(app.business ? lead(app, app.business) : 'Inventory')
  const [kind, select] = useState<Widget['kind']>('KPI Card')
  const [title, name] = useState('')
  const allowed = app.agents.find((a) => a.id === agent)?.permissions
  const entries = kinds.filter(
    (k) => (!allowed || allowed.includes(k)) && k.toLowerCase().includes(query.toLowerCase()),
  )
  const [specialists, expand] = useState(false)
  function add(
    k: Widget['kind'],
    id: Widget['agent'],
    t: string,
    b?: Binding,
    layerId?: string,
    topicId?: string,
  ) {
    const allowedKinds = app.agents.find((a) => a.id === id)?.permissions ?? kinds
    if (!allowedKinds.includes(k))
      return notify('This widget is disabled in ' + id + ' Agent permissions.')
    const w = makeWidget(id, k, t || undefined)
    if (layerId) {
      w.layerId = layerId
      w.topicId = topicId
      w.height = 320
    }
    w.binding = b || defaultBinding(id)
    if (section) w.span = 12
    if (app.business) {
      const first = applicableMessages(app, w)[0]
      if (first) w.outreach = { mode: 'App-defined', messageId: first.id }
      set({ agent: id })
    }
    edit({ widgets: [...app.widgets, w] })
    set({ selected: w.id })
    modal()
    notify('Added ' + w.title)
    requestAnimationFrame(() =>
      document.querySelector('.unit:last-child')?.scrollIntoView({ block: 'nearest' }),
    )
  }
  return (
    <Window title={section ? 'Add section' : 'Widget library'} wide>
      {section && app.business ? (
        <div className="areaLibrary">
          <div className="areaHead">
            <strong>{pillar[app.business]}</strong>
            <span>{tr(app.name)}</span>
            <button className="btn mini" aria-pressed={specialists} onClick={() => expand(!specialists)}>
              {specialists
                ? tr('Back')
                : phrase('Business functions', 'Nghiệp vụ', '業務機能', 'وظائف الأعمال')}
            </button>
          </div>
          {specialists ? (
            <ExpertDesk
              domain={app.business}
              choose={(topic) => {
                const area = areas(app.business!).find((a) => a.id === topic.layerId)!
                add(area.kind, area.agent, localName(topic.title), undefined, area.id, topic.id)
              }}
            />
          ) : (
            <>
              <input
                type="search"
                value={query}
                onChange={(e) => search(e.target.value)}
                aria-label={tr('Search')}
                placeholder={tr('Search')}
              />
              <div className="grid2">
                {areas(app.business)
                  .filter((a) =>
                    label([...a.title, ...a.terms, ...a.metric].join(' ')).includes(label(query.trim())),
                  )
                  .map((area) => {
                    const { agent: id, kind } = area
                    const title = localName(area.title)
                    const a = app.agents.find((a) => a.id === id)!
                    const disabled = a.permissions && !a.permissions.includes(kind)
                    return (
                      <button
                        key={title}
                        className="option"
                        disabled={disabled}
                        title={disabled ? tr('Check Security and Tools') : tr(a.name) + ' · ' + tr(kind)}
                        onClick={() => add(kind, id, title, undefined, area.id)}
                      >
                        <Plus />
                        <span>{tr(title)}</span>
                        <small>{localName(area.metric)}</small>
                      </button>
                    )
                  })}
                <button className="option" onClick={() => modal('widget')}>
                  <Settings2 />
                  <span>{tr('Custom widget')}</span>
                  <small>
                    {tr('Agent')} · {tr('Widget type')}
                  </small>
                </button>
              </div>
            </>
          )}
        </div>
      ) : section ? (
        <div className="grid2">
          {(
            Object.entries({
              Inventory: ['Inventory Intelligence', 'Area Chart'],
              Sales: ['Sales Pipeline', 'Bar Chart'],
              Workforce: ['Workforce Readiness', 'Donut Chart'],
              Financial: ['Financial Planning', 'Line Chart'],
              Operations: ['Operations Activities', 'Progress Tracker'],
              Service: ['Service Health', 'Message List'],
            }) as [Binding, [string, Widget['kind']]][]
          ).map(([binding, [t, k]]) => {
            const Icon = icons[binding]
            return (
              <button
                className="option"
                key={t}
                onClick={() =>
                  add(
                    k,
                    binding === 'Service'
                      ? 'Customer Service'
                      : binding === 'Operations'
                        ? 'Logistics'
                        : binding,
                    t,
                    binding,
                  )
                }
              >
                <Icon />
                {t}
                <small>
                  {
                    {
                      Inventory: 'Availability and supply signals',
                      Sales: 'Pipeline risk and deal momentum',
                      Operations: 'Capacity and fulfillment',
                      Workforce: 'Staffing and training',
                      Financial: 'Spend, budget and forecasts',
                      Service: 'Open issues and customer health',
                    }[binding]
                  }
                </small>
              </button>
            )
          })}
          <button className="option" onClick={() => modal('widget')}>
            <Plus />
            Custom widget
          </button>
        </div>
      ) : (
        <>
          <div className="grid2">
            <Select title="Agent" options={agentNames} value={agent} change={choose} />
            <Field title="Widget title" value={title} change={name} placeholder={agent + ' · ' + kind} />
          </div>
          <input
            placeholder={tr('Search widgets…')}
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <div className="grid3">
            {entries.map((k) => (
              <button key={k} className="option" aria-pressed={kind === k} onClick={() => select(k)}>
                {k}
              </button>
            ))}
          </div>
          {!entries.length && <Empty>No widget matches your search.</Empty>}
          <button
            className="btn primary"
            disabled={!entries.length}
            onClick={() => add(entries.includes(kind) ? kind : entries[0], agent, title)}
          >
            <Plus />
            {tr('Add widget')}
          </button>
        </>
      )}
    </Window>
  )
}

function GridFrame({
  runtime,
  children,
  selected,
}: {
  runtime: boolean
  children: React.ReactNode
  selected: string
}) {
  return runtime ? (
    <>{children}</>
  ) : (
    <PageFrame label="Application Canvas" items=".unit" focus={selected}>
      {children}
    </PageFrame>
  )
}
