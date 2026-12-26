import { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Check,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  Download,
  FileCode2,
  FileJson,
  Layers,
  PanelLeft,
  PanelRight,
  Play,
  ShieldCheck,
} from 'lucide-react'
import '@fontsource-variable/inter/index.css'
import '@xyflow/react/dist/style.css'
import './style.css'
import { Canvas } from './Canvas'
import { Inspector, type Tab } from './Inspector'
import { Library } from './Library'
import { Modal } from './ui'
import {
  newId,
  blankAgent,
  environments,
  initialProject,
  manifest,
  modules,
  simulate,
  validate,
  type Agent,
  type FusionModule,
  type Kind,
  type Project,
  type Trace,
} from './workflow'

const storageKey = 'fusion-app-builder.v1'
function loadProject(): Project {
  try {
    const saved = localStorage.getItem(storageKey)
    if (saved) {
      const project: Project = JSON.parse(saved)
      if (project.agents.some((agent) => agent.id === project.active)) return project
    }
  } catch {
    /* Storage may be disabled. */
  }
  return initialProject()
}

async function exportFile(agent: Agent, env: Project['env'], format: 'json' | 'yaml') {
  const data = manifest(agent, env)
  const body = format === 'json' ? JSON.stringify(data, null, 2) : (await import('yaml')).stringify(data)
  const url = URL.createObjectURL(new Blob([body], { type: 'application/' + format }))
  const link = document.createElement('a')
  link.href = url
  link.download = agent.name.trim().replace(/[^\p{Letter}\d_-]+/gu, '-') + '-' + env + '.' + format
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

type Dialog = 'New Agent' | 'Rename agent' | 'Keyboard shortcuts' | 'Schema validation'
const shortcuts = [
  ['Search library', '/'],
  ['New agent', 'Alt N'],
  ['Validate schema', 'Ctrl S'],
  ['Simulate run', 'Ctrl Enter'],
  ['Undo / Redo', 'Ctrl Z / Ctrl Shift Z'],
  ['Fit view', '0'],
  ['Remove selection', 'Delete'],
  ['Exit focus mode', 'Esc'],
]

function App() {
  const [project, setProject] = useState(loadProject)
  const { agents, active, env } = project
  const agent = agents.find((a) => a.id === active)!
  const [selected, select] = useState<string>()
  const [tab, setTab] = useState<Tab>('Prompt & System')
  const [dialog, setDialog] = useState<Dialog>()
  const [menu, setMenu] = useState<'env' | 'export'>()
  const [name, setName] = useState('')
  const [module, setModule] = useState<FusionModule>('ERP')
  const [trace, setTrace] = useState<Trace>()
  const approvals = useRef<string[]>([])
  const add = useRef<(kind: Kind) => void>(() => {})
  const [saved, setSaved] = useState(true)
  const [wide, setWide] = useState(false)
  const [hidden, hide] = useState(false)
  const [drawer, setDrawer] = useState<'library' | 'inspector'>()
  const history = useRef<{ past: Agent[]; future: Agent[]; group?: string; time: number }>({
    past: [],
    future: [],
    time: 0,
  })

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(project))
      setSaved(true)
    } catch {
      setSaved(false)
    }
  }, [project])

  function update(next: Agent, reset = true) {
    if (reset) setTrace(undefined)
    setProject((current) => ({
      ...current,
      agents: current.agents.map((a) => (a.id === next.id ? next : a)),
    }))
  }
  function edit(next: Agent, group?: string) {
    const h = history.current
    if (group !== 'selection') {
      if (!group || h.group !== group || (group !== 'move' && Date.now() - h.time > 600)) {
        h.past = [...h.past.slice(-49), agent]
      }
      h.future = []
      h.group = group
      h.time = Date.now()
    }
    update(next, group !== 'selection' && group !== 'move')
  }
  function travel(back: boolean) {
    const h = history.current
    const next = (back ? h.past : h.future).pop()
    if (!next) return
    const target = back ? h.future : h.past
    target.push(agent)
    h.group = undefined
    select(undefined)
    update(next)
  }
  function choose(id: string, newAgent?: Agent) {
    history.current = { past: [], future: [], time: 0 }
    select(undefined)
    setTab('Prompt & System')
    setTrace(undefined)
    setDrawer(undefined)
    setWide(false)
    setProject({ ...project, active: id, agents: newAgent ? [newAgent, ...agents] : agents })
  }
  function create(initial: FusionModule) {
    setName('')
    setModule(initial)
    setDialog('New Agent')
  }
  function showInspector(next: Tab) {
    setWide(false)
    hide(false)
    setTab(next)
    setDrawer(window.innerWidth < 1100 ? 'inspector' : undefined)
  }
  function run() {
    approvals.current = []
    showInspector('Test Runner')
    setTrace(simulate(agent))
  }
  function decide(accept: boolean) {
    if (!trace?.waiting) return
    if (!accept) {
      setTrace({ ...trace, waiting: undefined, rejected: true })
      return
    }
    approvals.current.push(trace.waiting)
    setTrace(simulate(agent, approvals.current))
  }
  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMenu(undefined)
        if (!dialog) {
          setWide(false)
          setDrawer(undefined)
        }
        return
      }
      if (dialog) return
      const mod = event.ctrlKey || event.metaKey
      if (mod && event.key === 'Enter') {
        event.preventDefault()
        run()
      }
      if (mod && event.key.toLowerCase() === 's') {
        event.preventDefault()
        setDialog('Schema validation')
      }
      if ((event.target as HTMLElement).matches('input,textarea,select')) return
      if (event.altKey && event.key.toLowerCase() === 'n') {
        event.preventDefault()
        create('ERP')
      }
      if (mod && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        travel(!event.shiftKey)
      }
      if (event.key === '/') {
        event.preventDefault()
        setWide(false)
        if (window.innerWidth < 881) setDrawer('library')
        requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.search input')?.focus())
      }
    }
    function outside(event: PointerEvent) {
      if (!(event.target as HTMLElement).closest('.dropdown')) setMenu(undefined)
    }
    window.addEventListener('keydown', key)
    window.addEventListener('pointerdown', outside)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('pointerdown', outside)
    }
  })
  const { errors } = validate(agent)
  const duplicate = agents.some(
    (a) =>
      a.name.toLowerCase() === name.trim().toLowerCase() && (dialog === 'New Agent' || a.id !== active),
  )
  const past = history.current.past.length,
    future = history.current.future.length
  return (
    <div className="app">
      <header className="topbar flex items-center">
        <div className="brand flex items-center">
          <span className="mark">
            <Layers size={25} strokeWidth={2.4} />
          </span>
          Agentic App Builder
        </div>
        <span className="suite">Oracle Fusion Applications</span>
        <div className="dropdown">
          <button
            className="env"
            aria-expanded={menu === 'env'}
            onClick={() => setMenu(menu === 'env' ? undefined : 'env')}
          >
            <i className={env} />
            {env}
            <ChevronDown size={14} />
          </button>
          {menu === 'env' && (
            <div className="menu left-0">
              {environments.map((value) => (
                <button
                  key={value}
                  onClick={() => {
                    setProject({ ...project, env: value })
                    setTrace(undefined)
                    setMenu(undefined)
                  }}
                >
                  <i className={value} />
                  {value}
                  {value === env && <Check className="ml-auto" />}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="actions ml-auto flex items-center gap-2.5">
          <button
            aria-label="Validate Schema"
            title="Validate Schema (Ctrl+S)"
            onClick={() => setDialog('Schema validation')}
          >
            <ShieldCheck />
            <span>Validate Schema</span>
          </button>
          <button
            aria-label="Simulate Run"
            className="simulate"
            title="Simulate Run (Ctrl+Enter)"
            onClick={run}
          >
            <Play />
            <span>Simulate Run</span>
          </button>
          <div className="dropdown">
            <button
              aria-label="Export Manifest"
              title="Export Manifest"
              aria-expanded={menu === 'export'}
              onClick={() => setMenu(menu === 'export' ? undefined : 'export')}
            >
              <Download />
              <span>Export Manifest</span>
              <ChevronDown size={14} />
            </button>
            {menu === 'export' && (
              <div className="menu right-0">
                {(['json', 'yaml'] as const).map((format) => (
                  <button
                    key={format}
                    onClick={() => {
                      exportFile(agent, env, format)
                      setMenu(undefined)
                    }}
                  >
                    {format === 'json' ? <FileJson /> : <FileCode2 />}Export {format.toUpperCase()}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </header>
      <main
        className={
          (wide ? 'focus-mode ' : '') +
          (hidden ? 'hide-inspector ' : '') +
          (drawer ? 'drawer-' + drawer : '')
        }
      >
        {drawer && (
          <button className="scrim" aria-label="Dismiss sidebar" onClick={() => setDrawer(undefined)} />
        )}
        <Library
          agents={agents}
          active={active}
          choose={choose}
          create={create}
          add={(kind) => add.current(kind)}
          shortcuts={() => setDialog('Keyboard shortcuts')}
        />
        <div className="center flex min-w-0">
          <button
            className="open-library"
            aria-label="Open library"
            onClick={() => setDrawer('library')}
          >
            <PanelLeft size={18} />
          </button>
          <Canvas
            key={active}
            agent={agent}
            edit={edit}
            selected={selected}
            select={select}
            registerAdd={(fn) => {
              add.current = fn
            }}
            startDrag={() => {
              history.current.group = undefined
            }}
            inspect={(id) => {
              select(id)
              showInspector('Tool Binding')
            }}
            rename={() => {
              setName(agent.name)
              setDialog('Rename agent')
            }}
            saved={saved}
            wide={wide}
            toggleWide={() => {
              setWide(!wide)
              setDrawer(undefined)
            }}
            undo={past ? () => travel(true) : undefined}
            redo={future ? () => travel(false) : undefined}
            complete={trace?.steps.map((s) => s.id) ?? []}
            waiting={trace?.waiting}
          />
          <button
            className="open-inspector"
            aria-label="Open inspector"
            onClick={() => showInspector(tab)}
          >
            <PanelRight size={18} />
          </button>
        </div>
        <Inspector
          key={active}
          agent={agent}
          selected={selected}
          edit={edit}
          select={select}
          tab={tab}
          setTab={setTab}
          trace={trace}
          run={run}
          decide={decide}
          close={() => {
            hide(true)
            setDrawer(undefined)
          }}
        />
      </main>
      {dialog && (
        <Modal title={dialog} close={() => setDialog(undefined)}>
          {(dialog === 'New Agent' || dialog === 'Rename agent') && (
            <form
              className="flex flex-col gap-5"
              onSubmit={(e) => {
                e.preventDefault()
                if (!name.trim() || duplicate) return
                if (dialog === 'New Agent') {
                  const fresh = blankAgent(name.trim(), module, newId())
                  choose(fresh.id, fresh)
                } else edit({ ...agent, name: name.trim() })
                setDialog(undefined)
              }}
            >
              <label>
                Agent name
                <input
                  autoFocus
                  required
                  maxLength={64}
                  className="mt-2"
                  placeholder="e.g. Contract Review"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
              {duplicate && <p className="danger">This name is already in use.</p>}
              {dialog === 'New Agent' && (
                <label>
                  Fusion module
                  <select
                    className="mt-2"
                    value={module}
                    onChange={(e) => setModule(e.target.value as FusionModule)}
                  >
                    {modules.map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </label>
              )}
              <div className="flex justify-end gap-2">
                <button type="button" className="outline-btn" onClick={() => setDialog(undefined)}>
                  Cancel
                </button>
                <button className="primary" disabled={!name.trim() || duplicate}>
                  {dialog === 'New Agent' ? 'Create Agent' : 'Rename'}
                </button>
              </div>
            </form>
          )}
          {dialog === 'Keyboard shortcuts' &&
            shortcuts.map(([label, key]) => (
              <div className="shortcut" key={key}>
                {label}
                <kbd>{key}</kbd>
              </div>
            ))}
          {dialog === 'Schema validation' && (
            <>
              <div className={'hint ' + (errors.length ? 'danger' : 'success')}>
                {errors.length ? <CircleAlert /> : <CircleCheck />}
                <div>
                  <b>{errors.length ? 'Schema needs attention' : 'Schema is valid'}</b>
                  {errors.length ? (
                    errors.map((message) => (
                      <p key={message} className="mt-2">
                        {message}
                      </p>
                    ))
                  ) : (
                    <p>
                      {agent.nodes.length} nodes and {agent.edges.length} connections validated for {env}
                      .
                    </p>
                  )}
                </div>
              </div>
              <button className="primary ml-auto mt-5" onClick={() => setDialog(undefined)}>
                Done
              </button>
            </>
          )}
        </Modal>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
