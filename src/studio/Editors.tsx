import { useState, type ReactNode } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Columns2,
  FileText,
  Grid2X2,
  LayoutPanelTop,
  Mail,
  MessageSquare,
  Navigation,
  Play,
  Plus,
  Podcast,
  Presentation,
  RefreshCw,
  Save,
  SendHorizontal,
  Trash2,
  X,
} from 'lucide-react'
import {
  formats,
  makePage,
  move,
  patterns,
  type Action,
  type Format,
  type Page,
  type StepKind,
  type StudioApp,
  type Template,
} from './catalog'
import { newId } from '../workflow'

export function Field({
  label,
  value,
  onChange,
  rows,
  placeholder,
}: {
  label: string
  value: string
  onChange: (s: string) => void
  rows?: number
  placeholder?: string
}) {
  return (
    <label className="field">
      {label}
      {rows ? (
        <textarea
          rows={rows}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      )}
    </label>
  )
}
export function Toggle({
  label,
  checked,
  change,
}: {
  label: string
  checked: boolean
  change: () => void
}) {
  return (
    <button className="toggle" role="switch" aria-checked={checked} onClick={change}>
      {label}
      <i />
    </button>
  )
}
function Fold({ name, children }: { name: string; children: ReactNode }) {
  return (
    <details>
      <summary>
        {name}
        <ChevronDown />
      </summary>
      <div className="stack">{children}</div>
    </details>
  )
}
export type AppUpdate = (change: Partial<StudioApp>) => void
export function Settings({
  app,
  page,
  update,
  patch,
  navigate,
  live,
  configure,
}: {
  app: StudioApp
  page: Page
  update: AppUpdate
  patch: (p: Partial<Page>) => void
  navigate: (s: string) => void
  live: () => void
  configure: (s: string) => void
}) {
  const [role, setRole] = useState('')
  function addRole() {
    const r = role.trim()
    if (r && !app.roles.includes(r)) update({ roles: [...app.roles, r] })
    setRole('')
  }
  return (
    <div className="settings">
      <div className="stack basic">
        <div>
          Layout
          <div className="layoutChoices">
            {([1, 2] as const).map((n) => (
              <button key={n} aria-pressed={page.columns === n} onClick={() => patch({ columns: n })}>
                {n === 1 ? <LayoutPanelTop /> : <Columns2 />}
                {n} column{n === 2 && 's'}
              </button>
            ))}
          </div>
        </div>
        <Field
          label="App Name"
          value={app.name}
          onChange={(name) => {
            update({
              name,
              pages: app.pages.map((p) =>
                p.id === page.id && p.title === app.name ? { ...p, title: name } : p,
              ),
            })
          }}
        />
        <Field
          label="Code"
          value={app.code}
          onChange={(s) => update({ code: s.toUpperCase().replace(/\s/g, '_') })}
        />
        <Field
          label="Description"
          value={app.description}
          rows={4}
          onChange={(description) => update({ description })}
        />
      </div>
      <Fold name="Pages & pattern">
        <label>
          Page
          <select value={page.id} onChange={(e) => navigate(e.target.value)}>
            {app.pages.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
        </label>
        <div className="row">
          <button
            className="thin"
            onClick={() => {
              const p = makePage('Page ' + (app.pages.length + 1), [])
              update({ pages: [...app.pages, p] })
              navigate(p.id)
            }}
          >
            <Plus />
            Add page
          </button>
          {app.pages.length > 1 && (
            <button
              className="thin danger"
              onClick={() => {
                const pages = app.pages.filter((p) => p.id !== page.id)
                update({
                  pages,
                  actions: app.actions.map((a) => ({
                    ...a,
                    steps: a.steps.map((s) =>
                      s.kind === 'Navigate' && s.value === page.id ? { ...s, value: pages[0].id } : s,
                    ),
                  })),
                })
                navigate(pages[0].id)
              }}
            >
              Remove page
            </button>
          )}
        </div>
        <Field label="Page title" value={page.title} onChange={(title) => patch({ title })} />
        <Field label="Subtitle" value={page.subtitle} onChange={(subtitle) => patch({ subtitle })} />
        <label>
          Page pattern
          <select
            value={page.pattern}
            onChange={(e) => patch({ pattern: e.target.value as Page['pattern'] })}
          >
            {patterns.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
      </Fold>
      <Fold name="Security roles">
        <div className="chips">
          {app.roles.map((r) => (
            <button key={r} onClick={() => update({ roles: app.roles.filter((x) => x !== r) })}>
              {r}
              <X />
            </button>
          ))}
        </div>
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault()
            addRole()
          }}
        >
          <input
            value={role}
            onChange={(e) => setRole(e.target.value)}
            placeholder="Add role"
            list="roleOptions"
          />
          <datalist id="roleOptions">
            {[
              'Executive',
              'Operations Manager',
              'Finance Manager',
              'Sales Manager',
              'HR Specialist',
            ].map((r) => (
              <option key={r}>{r}</option>
            ))}
          </datalist>
          <button className="thin" aria-label="Add role">
            <Plus />
          </button>
        </form>
        <small>
          Included in the manifest. Enforce these roles at your IAM gateway before sharing live data.
        </small>
      </Fold>
      <Fold name="Panels & prompts">
        <Toggle
          label="Ask Oracle"
          checked={app.showAsk}
          change={() => update({ showAsk: !app.showAsk })}
        />
        <Toggle
          label="Summary"
          checked={page.summary}
          change={() => patch({ summary: !page.summary })}
        />
        <Toggle
          label="Priority Actions"
          checked={app.showPriority}
          change={() => update({ showPriority: !app.showPriority })}
        />
        <Toggle
          label="Communications"
          checked={app.showComms}
          change={() => update({ showComms: !app.showComms })}
        />
        <Field label="Ask Oracle prompt" rows={4} value={app.ask} onChange={(ask) => update({ ask })} />
        <Field
          label="Summary prompt"
          rows={4}
          value={app.summaryPrompt}
          onChange={(summaryPrompt) => update({ summaryPrompt })}
        />
        {page.tiles.map((t) => (
          <button key={t.id} className="thin" onClick={() => configure(t.id)}>
            <Grid2X2 />
            {t.name}
          </button>
        ))}
      </Fold>
      <Fold name="Data source">
        <Toggle label="Live Fusion data" checked={app.live} change={live} />
        <small>
          {app.live
            ? 'Read-only Fusion metrics via gateway.'
            : 'Mock data is active. Live access requires a configured Fusion gateway.'}
        </small>
      </Fold>
    </div>
  )
}
const stepIcons = {
  Preserve: Save,
  Navigate: Navigation,
  'Send command': SendHorizontal,
  Refresh: RefreshCw,
}
const stepKinds = Object.keys(stepIcons) as StepKind[]
export const formatIcons = {
  Email: Mail,
  PowerPoint: Presentation,
  PDF: FileText,
  Text: MessageSquare,
  Podcast: Podcast,
}
export function Actions({
  app,
  update,
  run,
}: {
  app: StudioApp
  update: AppUpdate
  run: (a: Action) => void
}) {
  const [selected, select] = useState(app.actions[0]?.id)
  const action = app.actions.find((a) => a.id === selected) || app.actions[0]
  const [kind, setKind] = useState<StepKind>('Preserve')
  function edit(patch: Partial<Action>) {
    update({ actions: app.actions.map((a) => (a.id === action.id ? { ...a, ...patch } : a)) })
  }
  function values(k: StepKind) {
    return k === 'Navigate'
      ? app.pages.map((p) => [p.id, p.title])
      : (k === 'Send command'
          ? ['Draft update', 'Review priorities', 'Summarize page']
          : k === 'Preserve'
            ? ['Current page']
            : ['Workspace']
        ).map((v) => [v, v])
  }
  return (
    <div className="stack editor">
      <div className="row">
        <h3>Action Editor</h3>
        <button
          className="link"
          onClick={() => {
            const a = { name: 'New action', steps: [], id: newId() }
            update({ actions: [...app.actions, a] })
            select(a.id)
          }}
        >
          <Plus />
          New
        </button>
      </div>
      {action ? (
        <>
          <select aria-label="Select action" value={action.id} onChange={(e) => select(e.target.value)}>
            {app.actions.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <Field label="Action name" value={action.name} onChange={(name) => edit({ name })} />
          <div className="flow">
            <span className="start">
              <Play />
              Start
            </span>
            {action.steps.map((s, i) => {
              const Icon = stepIcons[s.kind],
                opts = values(s.kind)
              return (
                <div key={s.id} className="step">
                  <div className="row">
                    <Icon />
                    <b>{s.kind}</b>
                    <div className="row">
                      <button
                        aria-label="Move step up"
                        disabled={!i}
                        onClick={() => edit({ steps: move(action.steps, i, i - 1) })}
                      >
                        <ArrowUp />
                      </button>
                      <button
                        aria-label="Move step down"
                        disabled={i === action.steps.length - 1}
                        onClick={() => edit({ steps: move(action.steps, i, i + 1) })}
                      >
                        <ArrowDown />
                      </button>
                      <button
                        aria-label="Remove step"
                        onClick={() => edit({ steps: action.steps.filter((x) => x.id !== s.id) })}
                      >
                        <X />
                      </button>
                    </div>
                  </div>
                  {opts.length > 1 ? (
                    <select
                      aria-label={s.kind + ' target'}
                      value={s.value}
                      onChange={(e) =>
                        edit({
                          steps: action.steps.map((x) =>
                            x.id === s.id ? { ...s, value: e.target.value } : x,
                          ),
                        })
                      }
                    >
                      {opts.map(([v, t]) => (
                        <option key={v} value={v}>
                          {t}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <small>{opts[0][1]}</small>
                  )}
                </div>
              )
            })}
          </div>
          <div className="row">
            <select
              aria-label="Step type"
              value={kind}
              onChange={(e) => setKind(e.target.value as StepKind)}
            >
              {stepKinds.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
            <button
              className="thin"
              onClick={() =>
                edit({ steps: [...action.steps, { id: newId(), kind, value: values(kind)[0][0] }] })
              }
            >
              <Plus />
              Add step
            </button>
          </div>
          <button className="primary" disabled={!action.steps.length} onClick={() => run(action)}>
            <Play />
            Run action
          </button>
          <button
            className="danger"
            onClick={() => update({ actions: app.actions.filter((a) => a.id !== action.id) })}
          >
            <Trash2 />
            Delete action
          </button>
        </>
      ) : (
        <p>Create an action and add steps to the workflow.</p>
      )}
    </div>
  )
}
export function Templates({
  app,
  update,
  draft,
}: {
  app: StudioApp
  update: AppUpdate
  draft: (t: Template) => void
}) {
  const [selected, select] = useState(app.templates[0]?.id)
  const item = app.templates.find((t) => t.id === selected) || app.templates[0]
  function edit(patch: Partial<Template>) {
    update({ templates: app.templates.map((t) => (t.id === item.id ? { ...t, ...patch } : t)) })
  }
  return (
    <div className="stack editor">
      <div className="row">
        <h3>Template Editor</h3>
        <button
          className="link"
          onClick={() => {
            const t: Template = {
              name: 'New communication',
              format: 'Email',
              recipient: '',
              instruction: 'Summarize key performance and next steps.',
              id: newId(),
            }
            update({ templates: [...app.templates, t] })
            select(t.id)
          }}
        >
          <Plus />
          New
        </button>
      </div>
      {item ? (
        <>
          <select aria-label="Select template" value={item.id} onChange={(e) => select(e.target.value)}>
            {app.templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <Field label="Template name" value={item.name} onChange={(name) => edit({ name })} />
          <div>
            Format
            <div className="formatGrid">
              {formats.map((f: Format) => {
                const Icon = formatIcons[f]
                return (
                  <button
                    className="thin"
                    key={f}
                    aria-pressed={item.format === f}
                    onClick={() => edit({ format: f })}
                  >
                    <Icon />
                    {f}
                  </button>
                )
              })}
            </div>
          </div>
          {['Email', 'Text'].includes(item.format) && (
            <Field
              label="Recipient"
              value={item.recipient}
              placeholder={item.format === 'Email' ? 'name@company.com' : '+1 555 123 4567'}
              onChange={(recipient) => edit({ recipient })}
            />
          )}
          <Field
            label="Generation instructions"
            value={item.instruction}
            onChange={(instruction) => edit({ instruction })}
            rows={5}
          />
          <button className="primary" disabled={!item.instruction.trim()} onClick={() => draft(item)}>
            Generate {item.format === 'Podcast' ? 'script' : 'draft'}
          </button>
          <button
            className="danger"
            onClick={() => update({ templates: app.templates.filter((t) => t.id !== item.id) })}
          >
            <Trash2 />
            Delete template
          </button>
        </>
      ) : (
        <p>Create your first communication template.</p>
      )}
    </div>
  )
}
