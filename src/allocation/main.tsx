import { useState, useEffect, useRef, lazy, Suspense, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Activity,
  AlertCircle,
  Box,
  Check,
  ChevronDown,
  Download,
  FileSpreadsheet,
  FileText,
  History,
  LayoutDashboard,
  Presentation,
  RotateCw,
  SlidersHorizontal,
  Workflow as WorkflowIcon,
  X,
} from 'lucide-react'
import '@fontsource-variable/inter/index.css'
import {
  count,
  exportReport,
  offline,
  presets,
  request,
  type Account,
  type Action,
  type Format,
  type Plan,
} from './client'
import { Overview, Breakdown } from './Overview'
import './styles.css'

const Workflow = lazy(() => import('./Workflow'))
const pages = { Overview: LayoutDashboard, Workflow: WorkflowIcon, Activity: History }
const formats = {
  pdf: ['Executive brief', FileText],
  xlsx: ['Allocation workbook', FileSpreadsheet],
  pptx: ['PowerPoint slides', Presentation],
} as const
type Page = keyof typeof pages
type Dialog = 'Scenario' | 'Review' | Account

function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(event) => {
        if (event.target === ref.current) close()
      }}
    >
      <div className="dialog-inner">
        <div className="flex items-center justify-between mb-5">
          <h2>{title}</h2>
          <button aria-label="Close" className="icon" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

function App() {
  const [page, setPage] = useState<Page>('Overview')
  const [plan, setPlan] = useState<Plan>()
  const [dialog, show] = useState<Dialog>()
  const [available, supply] = useState('')
  const [reason, note] = useState('')
  const [busy, loading] = useState(false)
  const [error, fail] = useState('')
  const [menu, open] = useState(false)
  const exports = useRef<HTMLDivElement>(null)
  async function execute(action?: Action) {
    loading(true)
    fail('')
    try {
      const next = await request(
        action && plan
          ? { action, revision: plan.revision, available: Number(available), reason: reason.trim() }
          : undefined,
      )
      setPlan(next)
      show(undefined)
      if (action) setPage('Overview')
    } catch (e) {
      show(undefined)
      fail(e instanceof Error ? e.message : 'Could not load the plan.')
    } finally {
      loading(false)
    }
  }
  useEffect(() => {
    void execute()
    const outside = (e: PointerEvent) => {
      if (!exports.current?.contains(e.target as Node)) open(false)
    }
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') open(false)
    }
    window.addEventListener('pointerdown', outside)
    window.addEventListener('keydown', close)
    return () => {
      window.removeEventListener('pointerdown', outside)
      window.removeEventListener('keydown', close)
    }
  }, [])
  function recalculate() {
    supply(String(plan?.available))
    show('Scenario')
  }
  const warning = error && (
    <div role="alert" className="warning">
      <AlertCircle />
      {error}
      <button onClick={() => execute()}>Refresh</button>
    </div>
  )
  if (!plan) return <main className="boot">{warning || 'Loading allocation…'}</main>
  const p = plan
  return (
    <>
      <header className="top">
        <div className="frame">
          <div className="brand">
            <span className="logomark">
              <i />
              <i />
              <i />
            </span>
            Smart Allocation
          </div>
          <nav>
            {(Object.keys(pages) as Page[]).map((name) => {
              const Icon = pages[name]
              return (
                <button key={name} aria-current={page === name} onClick={() => setPage(name)}>
                  <Icon />
                  {name}
                </button>
              )
            })}
          </nav>
          <span className="source">
            <i />
            DEV · {p.source}
          </span>
          <span className="profile" title={p.definition.businessUnit + ' / ' + p.role}>
            {p.role.slice(0, 2).toUpperCase()}
          </span>
        </div>
      </header>
      <main className="frame">
        {warning}
        <div className="page-heading">
          <div>
            <div className="heading-line">
              <h1>
                {page === 'Overview'
                  ? 'Allocation overview'
                  : page === 'Activity'
                    ? 'Decision history'
                    : 'Agent workflow'}
              </h1>
              <span className={'status ' + p.status.split(' ')[0]}>{p.status}</span>
            </div>
            <div className="subtitle">
              <Box size={15} />
              {p.sku}
              <i /> {p.warehouse}
              <i />
              Revision {p.revision}
            </div>
          </div>
          <div className="actions">
            <div className="relative" ref={exports}>
              <button className="outline" onClick={() => open(!menu)} aria-expanded={menu}>
                <Download />
                Export brief
                <ChevronDown />
              </button>
              {menu && (
                <div className="export-menu">
                  {(Object.keys(formats) as Format[]).map((fmt) => {
                    const [label, Icon] = formats[fmt]
                    return (
                      <button
                        key={fmt}
                        onClick={() => {
                          open(false)
                          exportReport(p, fmt).catch((e) => fail(e.message))
                        }}
                      >
                        <Icon />
                        {label}
                        <small>{fmt.toUpperCase()}</small>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
            {p.permissions.includes('recalculate') && (
              <button className="primary" onClick={recalculate}>
                <SlidersHorizontal />
                Recalculate
              </button>
            )}
          </div>
        </div>
        {page === 'Overview' ? (
          <Overview
            key={p.revision}
            p={p}
            open={show}
            review={() => {
              note('')
              show('Review')
            }}
            recalculate={recalculate}
          />
        ) : page === 'Workflow' ? (
          <Suspense fallback="Loading workflow…">
            <Workflow p={p} />
          </Suspense>
        ) : (
          <section className="card accounts">
            <div className="card-heading">
              <h2>Plan activity</h2>
              <button className="outline" onClick={() => execute()}>
                <RotateCw />
                Refresh
              </button>
            </div>
            <div className="table-scroll">
              <table className="audit">
                <thead>
                  <tr>
                    {['Revision', 'Time (UTC)', 'Status', 'Actor', 'Supply', 'Unfilled', 'Note'].map(
                      (s) => (
                        <th key={s}>{s}</th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {p.history.map((e) => (
                    <tr key={e.revision}>
                      <td>#{e.revision}</td>
                      <td>{e.time.slice(0, 19).replace('T', ' ')}</td>
                      <td>{e.status}</td>
                      <td>{e.actor}</td>
                      <td>{count(e.available)}</td>
                      <td>{count(e.gap)}</td>
                      <td>{e.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
        <footer>
          <span>
            <Activity size={14} /> {p.definition.businessUnit} ·{' '}
            {offline ? 'Offline snapshot' : p.role + ' access'}
          </span>
          <span>Read-only Fusion data · {p.time.slice(0, 16).replace('T', ' ')} UTC</span>
        </footer>
      </main>
      {dialog && (
        <Modal
          title={
            dialog === 'Scenario'
              ? 'Recalculate allocation'
              : dialog === 'Review'
                ? 'Review allocation'
                : 'Account recommendation'
          }
          close={() => show(undefined)}
        >
          {dialog === 'Scenario' ? (
            <form
              onSubmit={(event) => {
                event.preventDefault()
                void execute('recalculate')
              }}
            >
              <p>
                {p.sku} · {count(p.demand)} units requested. Contract minimums total {count(p.minimum)}{' '}
                units.
              </p>
              <label className="field">
                Available units
                {offline ? (
                  <select value={available} onChange={(e) => supply(e.target.value)}>
                    {presets.map((n) => (
                      <option key={n} value={n}>
                        {count(n)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    autoFocus
                    required
                    type="number"
                    min={0}
                    max={1000000000}
                    step={1}
                    value={available}
                    onChange={(e) => supply(e.target.value)}
                  />
                )}
              </label>
              {!offline && (
                <div className="flex flex-wrap gap-2">
                  {[p.base, p.minimum, p.demand].map((n, i) => (
                    <button type="button" className="chip" key={i} onClick={() => supply(String(n))}>
                      {['Baseline', 'Minimum', 'Full demand'][i]}
                    </button>
                  ))}
                </div>
              )}
              <p className="note">
                {Number(available) < p.minimum
                  ? 'Supply is below commitments. The plan will be blocked for approval.'
                  : offline
                    ? 'Select a precomputed scenario.'
                    : 'This creates a new revision for review. Previous decisions stay in Activity.'}
              </p>
              <button className="primary ml-auto" disabled={busy}>
                <RotateCw />
                Recalculate
              </button>
            </form>
          ) : dialog === 'Review' ? (
            <>
              <p>
                Revision {p.revision} · {count(p.allocated)} units across {p.rows.length} accounts.{' '}
                {count(p.gap)} units remain unfilled.
              </p>
              <div className="callout my-4">
                {p.warnings.join(' ') ||
                  'All contract minimums are covered. This decision is logged in DEV only.'}
              </div>
              <label className="field">
                Decision note
                <input
                  required
                  maxLength={96}
                  placeholder="Summarize your decision"
                  value={reason}
                  onChange={(e) => note(e.target.value)}
                />
              </label>
              <div className="flex justify-end gap-3">
                <button
                  className="outline"
                  disabled={busy || !reason.trim()}
                  onClick={() => execute('reject')}
                >
                  <X />
                  Reject
                </button>
                <button
                  className="primary"
                  disabled={busy || !reason.trim() || !!p.warnings.length}
                  onClick={() => execute('approve')}
                >
                  <Check />
                  Approve plan
                </button>
              </div>
            </>
          ) : (
            <Breakdown row={dialog} p={p} />
          )}
        </Modal>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
