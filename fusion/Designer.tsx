import { PromptTools } from './PromptTools'
import { DockMenu } from './Dock'
import { createContext, useContext, useState, useEffect, useRef, useMemo } from 'react'
import { useQuietMotion } from './motion'
import {
  ReactFlow,
  Handle,
  MarkerType,
  Position,
  ReactFlowProvider,
  useReactFlow,
  type Node,
  type NodeProps,
} from '@xyflow/react'
import {
  Bot,
  Box,
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  CodeXml,
  Database,
  ExternalLink,
  FileCheck,
  FileText,
  GitBranch,
  History,
  Layers,
  PanelLeft,
  PanelRight,
  Home,
  PenLine,
  Eye,
  Settings2,
  ZoomIn,
  ZoomOut,
  ArrowUp as SubmitArrow,
  ListChecks,
  Mail,
  Maximize2,
  MessageSquare,
  Minimize2,
  Network,
  Pause,
  Play,
  Plus,
  Redo2,
  Repeat,
  RotateCcw,
  Save,
  ScanSearch,
  ShieldCheck,
  SkipForward,
  Split,
  Square,
  Timer,
  Trash2,
  Undo2,
  Workflow,
  X,
  type LucideIcon,
} from 'lucide-react'
import type { App } from './schema'
import { uid } from './schema'
import { modal, useStudio, edit, notify, go, save, undo, audit } from './store'
import { Logo, Field, Icon, Select, Toggle } from './ui'
import { languages, useLanguage, tr } from './locale'
import {
  arrange,
  callControl,
  catalog,
  controls,
  defaults,
  finished,
  getHistory,
  inspectGraph,
  invoiceGraph,
  ports,
  runControl,
  type Block,
  type Graph,
  type Port,
  type Run,
  type Command,
} from './control'

const glyph: Record<string, LucideIcon> = {
  Agent: Bot,
  LLM: Bot,
  'Multi-agent': Bot,
  'RAG Document Tool': ScanSearch,
  Workflow,
  'Send Email': Mail,
  'Business Object Function': Box,
  'Document Processor': FileText,
  'External REST': ExternalLink,
  Tool: FileCheck,
  'Vector DB Reader': Database,
  'Vector DB Writer': Database,
  Code: CodeXml,
  'Set Variable': ListChecks,
  'Policy Node': ShieldCheck,
  'Human Approval': ShieldCheck,
  Reference: FileText,
  'Reference Block': Layers,
  'If Condition': GitBranch,
  'For Loop': Repeat,
  Parallel: Split,
  Return: MessageSquare,
  Switch: Split,
  Wait: Timer,
  'While Loop': Repeat,
}
const labels: Record<string, string> = {
  'Set Variable': 'Capture the input or initialize context.',
  Code: 'Choose a registered business function. Scripts are never executed.',
  LLM: 'Identify intent using the simulated read-only policy.',
  Workflow: 'Route a validated request to the Payables specialist.',
  Switch: 'Choose a path based on the current context.',
  'If Condition': 'Allow only the matching branch to continue.',
  Return: 'End this path and return a result.',
  Wait: 'Pause until the operator continues.',
  'Human Approval': 'Require a decision before continuing.',
}
const colors = ['#b85f3e', '#bc5966', '#487f70', '#674b89', '#35809d']
const shade = (kind: string) => colors[Object.values(catalog.groups).findIndex((g) => g.includes(kind))]
// Highlighting and execution are presentation state. React Flow discards the
// measured handles if a controlled node is rebuilt without its dimensions.
type CardNode = Node<Block, 'step'>
const cardSize = { width: 252, height: 57 }
const StepView = createContext<{
  focus: string
  related: Set<string>
  playing: string
  paused?: string
  completed: Set<string>
  toggle: (block: Block) => void
} | null>(null)

function StepCard({ data: n }: NodeProps<CardNode>) {
  useLanguage()
  const view = useContext(StepView)!
  const focused = view.focus === n.id
  const related = view.related.has(n.id)
  const state =
    view.playing === n.id
      ? 'running'
      : view.paused === n.id
        ? 'paused'
        : view.completed.has(n.id)
          ? 'done'
          : ''
  const Glyph = glyph[n.kind]
  const outputs = ports(n.kind)
  if (n.kind === 'Switch') outputs.reverse()
  return (
    <div className={'stepCard ' + (focused ? 'focus ' : '') + (related ? 'related ' : '') + state}>
      <Handle type="target" position={Position.Top} />
      <b className="stepIcon" style={{ backgroundColor: shade(n.kind) }}>
        <Glyph />
      </b>
      <span>
        <strong>{tr(n.title || 'Untitled')}</strong>
        <small>
          {tr(n.kind)}
          {n.mock ? ' · Mock' : ''}
        </small>
      </span>
      <button
        className={'nodrag bpDot ' + (n.breakpoint ? 'bpOn' : '')}
        aria-label={'Breakpoint · ' + n.title}
        aria-pressed={n.breakpoint}
        onClick={(e) => {
          e.stopPropagation()
          view.toggle(n)
        }}
      />
      {state === 'done' && <Check />}
      {outputs.map((id, i) => (
        <Handle
          key={id}
          type="source"
          position={Position.Bottom}
          id={id}
          title={id}
          style={{ left: outputs.length === 1 ? '50%' : i ? '72%' : '28%' }}
        />
      ))}
    </div>
  )
}
const nodeTypes = { step: StepCard }
type Panel = 'nodes' | 'edit' | 'test' | 'history' | 'setup' | 'validation' | ''
const sourceKey = 'application/x-studio-step'
function DesignerCanvas({ app }: { app: App }) {
  const quiet = useQuietMotion()
  const base = useMemo(invoiceGraph, [])
  const graph = app.control ?? base
  const { past, future } = useStudio()
  const rf = useReactFlow()
  const lang = useLanguage()
  const samples = [languages[lang].example, ...catalog.samples.slice(1)]
  const [chat, reveal] = useState(() => window.innerWidth > 950)
  const [readonly, preview] = useState(false)
  const [results, inspect] = useState(false)
  const [turns, remember] = useState<{ question: string; answer: string }[]>([])
  const end = useRef<HTMLDivElement>(null)
  const [panel, show] = useState<Panel>(() => (window.innerWidth > 950 ? 'edit' : '')),
    [picked, select] = useState(
      graph.nodes.find((n) => n.kind === 'LLM')?.id || graph.nodes[0]?.id || '',
    ),
    [hover, light] = useState('')
  const [floating, move] = useState<{ id: string; x: number; y: number }>()
  const [search, filter] = useState(''),
    [run, display] = useState<Run>(),
    [busy, wait] = useState(false)
  const [question, ask] = useState(languages[lang].example),
    [error, fail] = useState(''),
    [wide, expand] = useState(false)
  const [issues, report] = useState<string[]>([]),
    [history, list] = useState<Run[]>([]),
    [storage, backend] = useState('')
  const [playing, play] = useState('')
  const [port, setPort] = useState('')
  const token = useRef(0)
  const canvas = useRef<HTMLDivElement>(null)
  const step = graph.nodes.find((n) => n.id === picked)
  const focus = hover || picked
  const locked = busy || readonly
  const trace = run?.trace.find((t) => t.id === picked)
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' })
  }, [turns, busy, chat])
  useEffect(() => {
    ask((q) => (Object.values(languages).some((l) => l.example === q) ? languages[lang].example : q))
  }, [lang])
  useEffect(() => {
    if (panel === 'edit' && !step) show('')
  }, [panel, step])
  function persist() {
    if (inspectGraph(graph).length) {
      void validate()
      return false
    }
    if (!app.control) edit({ control: graph, flowEdited: Date.now() })
    if (!save(true)) return false
    notify(tr('Draft saved on this device'))
    return true
  }

  const active = !!run && !finished(run)
  const fit = () =>
    requestAnimationFrame(
      () =>
        void rf.fitView({
          padding: 0.07,
          maxZoom: 1.12,
          duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 280,
        }),
    )
  useEffect(() => {
    let cancelled = false
    getHistory()
      .then((data) => {
        if (!cancelled) {
          list(data.runs)
          backend(data.storage)
        }
      })
      .catch((e) => {
        if (!cancelled) fail(e.message)
      })
    return () => {
      cancelled = true
      token.current = -1
    }
  }, [])
  const drawerOpen = !!panel
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (window.innerWidth > 950)
        void rf.fitView({
          padding: 0.06,
          maxZoom: 1.12,
          duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180,
        })
    }, 80)
    return () => window.clearTimeout(timer)
  }, [drawerOpen, wide, chat, rf])
  const fingerprint = JSON.stringify(graph)
  useEffect(() => {
    if (run && JSON.stringify(run.graph) !== fingerprint && !busy) {
      display(undefined)
      play('')
    }
  }, [fingerprint, run, busy])
  function change(next: Graph) {
    if (locked) return
    edit({ control: next, flowEdited: Date.now() })
    fail('')
    display(undefined)
    report([])
  }
  function patch(id: string, delta: Partial<Block>) {
    change({ ...graph, nodes: graph.nodes.map((n) => (n.id === id ? { ...n, ...delta } : n)) })
  }
  function pick(id: string) {
    select(id)
    inspect(!!run?.trace.some((t) => t.id === id) || readonly)
    show('edit')
    expand(false)
  }
  function add(kind: string, point?: { x: number; y: number }) {
    if (graph.nodes.length >= 60) return notify('Limit of 60 nodes.')
    const link = graph.links.find((e) => e.source === picked && e.port === 'next')
    const before = step ?? graph.nodes.at(-1)
    const target = point ?? { x: (before?.x ?? 0) + (link ? 290 : 0), y: (before?.y ?? 0) + 112 }
    const node = {
      ...target,
      kind,
      id: uid(),
      title: kind,
      setting: defaults(kind),
      mock: '',
      breakpoint: false,
    }
    let links = graph.links
    if (link && ports(kind).length === 1) {
      links = [
        ...links.filter((e) => e !== link),
        { ...link, target: node.id },
        { ...link, source: node.id },
      ]
    } else if (before) {
      const p = ports(before.kind).find(
        (p) => !links.some((e) => e.source === before.id && e.port === p),
      )
      if (p) links = [...links, { source: before.id, target: node.id, port: p }]
    }
    change({ ...graph, links, nodes: [...graph.nodes, node] })
    pick(node.id)
    if (!point) fit()
  }
  function connect(source: string, port: Port, target: string) {
    if (source === target) return
    const links = graph.links.filter((e) => e.source !== source || e.port !== port)
    if (target) links.push({ source, target, port })
    change({ ...graph, links })
  }
  async function validate() {
    const problems = inspectGraph(graph)
    if (!problems.length)
      try {
        await callControl({ command: 'validate', graph })
      } catch (e) {
        problems.push((e as Error).message)
      }
    report(problems)
    show('validation')
  }
  async function execute(command: Command, fromChat = false) {
    if (busy) return
    const problems = inspectGraph(graph)
    if (problems.length) {
      report(problems)
      show('validation')
      return
    }
    if (!question.trim()) {
      fail('Enter an invoice question.')
      show('test')
      return
    }
    const rev = ++token.current
    if (!fromChat || window.innerWidth <= 950) show('test')
    wait(true)
    fail('')
    try {
      const last = active ? run : undefined
      const result = await runControl(
        graph,
        question,
        command,
        last,
        turns.slice(-2).flatMap((t) => [t.question, t.answer.slice(0, 1000)]),
      )
      if (rev !== token.current) return
      backend(result.storage)
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        for (const t of result.trace.slice(last?.trace.length ?? 0)) {
          if (rev !== token.current) return
          play(t.id)
          setPort(t.port)
          await new Promise((resolve) => setTimeout(resolve, 150))
        }
      }
      if (rev !== token.current) return
      display(result)
      if (finished(result)) {
        remember((list) => [
          ...list.slice(-9),
          {
            question: result.question,
            answer: result.answer || result.trace.at(-1)?.output || tr(result.status),
          },
        ])
        if (fromChat) {
          ask('')
          if (window.innerWidth > 950) {
            select(result.trace.at(-1)?.id || '')
            inspect(true)
            show('edit')
          }
        }
      } else show('test')
      list((curr) => [result, ...curr.filter((h) => h.id !== result.id)].slice(0, 12))
      audit('Payables · ' + result.status, graph.name + ' · ' + result.trace.length + ' steps')
    } catch (e) {
      fail((e as Error).message)
    } finally {
      if (rev === token.current) {
        wait(false)
        play('')
      }
    }
  }
  const nodes = useMemo<CardNode[]>(
    () =>
      graph.nodes.map((n) => ({
        id: n.id,
        type: 'step',
        ...cardSize,
        measured: cardSize,
        position: floating?.id === n.id ? { x: floating.x, y: floating.y } : { x: n.x, y: n.y },
        data: n,
      })),
    [graph.nodes, floating],
  )
  const related = new Set<string>()
  for (const link of graph.links) {
    if (link.source === focus) related.add(link.target)
    if (link.target === focus) related.add(link.source)
  }
  const view = {
    focus,
    related,
    playing,
    paused: active ? run?.cursor : undefined,
    completed: new Set(run?.trace.map((t) => t.id)),
    toggle: (n: Block) => patch(n.id, { breakpoint: !n.breakpoint }),
  }
  const edges = useMemo(
    () =>
      graph.links.map((e) => {
        const selected = e.source === focus || e.target === focus
        const done = run?.trace.some((t) => t.id === e.source && t.port === e.port)
        const color = selected ? '#ffcf78' : done ? '#8dd5ac' : '#81b3c1'
        return {
          id: e.source + '-' + e.port,
          source: e.source,
          sourceHandle: e.port,
          target: e.target,
          type: 'default',
          animated: !quiet && playing === e.source && e.port === port,
          style: { stroke: color, strokeWidth: selected || done ? 2.6 : 1.4 },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color,
            markerUnits: 'userSpaceOnUse',
            width: 20,
            height: 20,
          },
          label: e.port === 'next' ? '' : e.port === 'yes' ? 'true' : 'false',
          labelStyle: { fontSize: 13, fill: '#05222c', fontWeight: 500 },
          labelBgStyle: { fill: color },
          labelBgPadding: [5, 3] as [number, number],
        }
      }),
    [graph.links, focus, playing, run, quiet, port],
  )
  const actions = (
    <>
      <button disabled={busy || run?.status === 'Approval'} onClick={() => void execute('step')}>
        <SkipForward />
        {tr('Step')}
      </button>
      <button
        className="darkRun"
        disabled={busy || run?.status === 'Approval'}
        onClick={() => void execute('run')}
      >
        <Play />
        {tr(active ? 'Continue' : 'Run')}
      </button>
    </>
  )
  function open(p: Panel) {
    show(panel === p ? '' : p)
    if (window.innerWidth <= 950) reveal(false)
    expand(false)
    fail('')
  }
  return (
    <section className="designPage">
      <div className="designTitle">
        <button aria-label={tr('Workflows')} title={tr('Workflows')} onClick={() => go('workflows')}>
          <Workflow />
        </button>
        <div>
          <h1>{tr(graph.name)}</h1>
          <small>
            {tr(
              graph.nodes.some((n) => n.setting === 'Invoice lookup')
                ? 'Check invoice status, payment dates and receipt holds with the Payables Agent.'
                : 'Workflow Builder',
            )}
          </small>
        </div>
        <div className="designTools">
          <Icon name="Zoom out" i={ZoomOut} on={() => void rf.zoomOut()} />
          <Icon name="Zoom in" i={ZoomIn} on={() => void rf.zoomIn()} />
          <Icon name="Fit canvas" i={Maximize2} on={fit} />
          <Icon
            name="Auto layout"
            i={Network}
            on={() => {
              change(arrange(graph))
              fit()
            }}
            disabled={locked}
          />
          <i />
          <Icon name="Undo" i={Undo2} on={() => undo()} disabled={locked || !past.length} />
          <Icon name="Redo" i={Redo2} on={() => undo(true)} disabled={locked || !future.length} />
          <i />
          <Icon
            name="Test and Chat"
            i={PanelLeft}
            active={chat}
            on={() => {
              reveal(!chat)
              if (window.innerWidth <= 950) show('')
            }}
          />
          <Icon
            name="Node details"
            i={PanelRight}
            active={!!panel}
            on={() => (panel ? show('') : pick(picked || graph.nodes[0]?.id || ''))}
          />
        </div>
        <Icon name="Run history" i={History} on={() => open('history')} />
        <Icon name="Workflow settings" i={Settings2} on={() => open('setup')} />
      </div>
      <div className={'flowDesk ' + (panel ? 'hasPane ' : '') + (chat ? 'hasChat' : '')}>
        {chat && (
          <aside className="testChat" aria-label={tr('Test and Chat')}>
            <div className="workHead">
              <h2>{tr('Test and Chat')}</h2>
              <Icon
                name="New chat"
                i={RotateCcw}
                disabled={active || busy}
                on={() => {
                  remember([])
                  display(undefined)
                  ask('')
                  fail('')
                }}
              />
              <Icon name="Hide chat" i={X} on={() => reveal(false)} />
            </div>
            <div className="chatStream" aria-live="polite">
              {!turns.length && !run && !busy && (
                <div className="chatIntro">
                  <Logo />
                  <strong>{tr('Payables Agent')}</strong>
                  <p>{tr('Try a question from your workflow data.')}</p>
                  {Object.keys(catalog.invoices).map((id) => (
                    <button
                      disabled={busy}
                      key={id}
                      onClick={() => ask(languages[lang].example.replace('INV-1042', id))}
                    >
                      {languages[lang].example.replace('INV-1042', id)}
                    </button>
                  ))}
                </div>
              )}
              {turns.map((row, i) => (
                <div key={i} className="turn">
                  <p dir="auto">{row.question}</p>
                  <div>
                    <Logo />
                    <p dir="auto">{row.answer}</p>
                  </div>
                </div>
              ))}
              {busy && (
                <p className="processing">
                  {tr('Running')} · {tr(graph.nodes.find((n) => n.id === playing)?.title || '')}
                </p>
              )}
              {active && !busy && (
                <button className="chatState" onClick={() => show('test')}>
                  {tr(run.status)} · {tr(graph.nodes.find((n) => n.id === run.cursor)?.title || '')}{' '}
                  <ChevronRight />
                </button>
              )}
              {error && panel !== 'test' && <p role="alert">{error}</p>}
              <div ref={end} />
            </div>
            <div className="chatBottom">
              {storage === 'adb' && <small>Autonomous Database</small>}
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  void execute('run', true)
                }}
              >
                <Logo />
                <textarea
                  dir="auto"
                  value={question}
                  rows={2}
                  maxLength={1000}
                  aria-label={tr('Ask me anything')}
                  disabled={busy || active}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault()
                      void execute('run', true)
                    }
                  }}
                  onChange={(e) => ask(e.target.value)}
                />
                <PromptTools value={question} change={ask} max={1000} disabled={busy || active} />
                <button
                  disabled={busy || !question.trim() || run?.status === 'Approval'}
                  aria-label={tr('Send')}
                >
                  <SubmitArrow />
                </button>
              </form>
            </div>
          </aside>
        )}
        <div
          className="designCanvas"
          dir="ltr"
          ref={canvas}
          onDragOver={(e) => {
            e.preventDefault()
            e.dataTransfer.dropEffect = 'copy'
          }}
          onDrop={(e) => {
            e.preventDefault()
            const kind = e.dataTransfer.getData(sourceKey)
            if (kind in glyph && Object.hasOwn(glyph, kind))
              add(kind, rf.screenToFlowPosition({ x: e.clientX - 90, y: e.clientY - 20 }))
          }}
        >
          <StepView.Provider value={view}>
            <ReactFlow<CardNode>
              proOptions={{ hideAttribution: true }}
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              fitView
              fitViewOptions={{ padding: 0.06, maxZoom: 1.12 }}
              minZoom={0.2}
              maxZoom={2.3}
              deleteKeyCode={null}
              nodesDraggable={!locked}
              nodesConnectable={!locked}
              onNodeMouseEnter={(_, node) => light(node.id)}
              onNodeMouseLeave={() => light('')}
              onNodeDrag={(_, node) => move({ id: node.id, ...node.position })}
              onNodeDragStop={(_, node) => {
                move(undefined)
                patch(node.id, node.position)
              }}
              onPaneClick={() => {
                select('')
                if (panel === 'edit') show('')
              }}
              onNodeClick={(_, node) => pick(node.id)}
              onConnect={(c) => connect(c.source, (c.sourceHandle ?? 'next') as Port, c.target)}
              onEdgeClick={(_, e) => pick(e.source)}
            />
          </StepView.Provider>
          <div className="canvasBadge">
            <button disabled={locked} onClick={() => open('nodes')}>
              <Plus />
              {tr('Nodes')}
            </button>
            <button aria-pressed={panel === 'test'} onClick={() => open('test')}>
              <ScanSearch />
              {tr('Debugger')}
            </button>
          </div>
        </div>
        {panel && (
          <aside
            className={'workDrawer ' + (wide ? 'wideDrawer' : '')}
            aria-label={tr('Workflow panel')}
          >
            <div className="workHead">
              <h2>
                {tr(
                  {
                    nodes: 'Node library',
                    edit: step ? tr(step.title) : 'Node properties',
                    test: 'Debugger',
                    history: 'Run history',
                    validation: 'Validation',
                    setup: 'Workflow settings',
                  }[panel],
                )}
              </h2>
              <Icon name="Expand panel" i={wide ? Minimize2 : Maximize2} on={() => expand(!wide)} />
              <Icon
                name="Close panel"
                i={X}
                on={() => {
                  show('')
                  select('')
                }}
              />
            </div>
            <div className="workInner" key={panel + picked}>
              {error && <p role="alert">{error}</p>}
              {panel === 'nodes' && (
                <>
                  <input
                    aria-label={tr('Search nodes')}
                    value={search}
                    placeholder={tr('Search 25 nodes')}
                    onChange={(e) => filter(e.target.value)}
                  />
                  <p>Drag onto the canvas or click to add. Select a step first to insert after it.</p>
                  {Object.entries(catalog.groups).map(([group, options]) => (
                    <div className="nodeGroup" key={tr(group)}>
                      <h3>{tr(group)}</h3>
                      {options
                        .filter((s) => (s + ' ' + tr(s)).toLowerCase().includes(search.toLowerCase()))
                        .map((kind) => {
                          const G = glyph[kind]
                          return (
                            <button
                              draggable
                              key={tr(kind)}
                              onDragStart={(e) => e.dataTransfer.setData(sourceKey, kind)}
                              onClick={() => add(kind)}
                            >
                              <i style={{ background: shade(kind) }}>
                                <G />
                              </i>
                              {tr(kind)}
                              <Plus />
                            </button>
                          )
                        })}
                    </div>
                  ))}
                </>
              )}
              {panel === 'edit' && step && (
                <div className="stack" key={step.id}>
                  <small>{tr(step.kind)}</small>
                  <div className="detailsTabs">
                    <button aria-pressed={results} onClick={() => inspect(true)}>
                      {tr('Results')}
                    </button>
                    <button aria-pressed={!results} onClick={() => inspect(false)}>
                      {tr('Configuration')}
                    </button>
                  </div>
                  {results ? (
                    trace ? (
                      <div className="nodeResults">
                        <b>{tr(run?.status || '')}</b>
                        {[
                          [
                            tr('Duration'),
                            trace.durationMs === undefined ? '—' : trace.durationMs.toFixed(2) + ' ms',
                          ],
                          [tr('Output'), trace.output],
                          [tr('Input'), trace.input],
                          [tr('Variables'), trace.context],
                          [
                            tr('Context'),
                            {
                              locale: run?.locale,
                              revision: run?.revision,
                              port: trace.port,
                              engine: trace.context.engine,
                            },
                          ],
                        ].map(([label, value]) => (
                          <div key={String(label)}>
                            <small>{String(label)}</small>
                            <pre dir="auto">
                              {typeof value === 'string' ? value : JSON.stringify(value, null, 2)}
                            </pre>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p>{tr('Run this node to see results.')}</p>
                    )
                  ) : (
                    <fieldset className="stack" disabled={locked}>
                      {['LLM', 'Agent', 'Multi-agent'].includes(step.kind) && (
                        <PromptSettings step={step} patch={(delta) => patch(step.id, delta)} />
                      )}
                      <p>
                        {tr(
                          labels[step.kind] || 'Local simulation. No external operation is performed.',
                        )}
                      </p>
                      <Field
                        title="Node name"
                        value={step.title}
                        change={(title) => patch(step.id, { title: title.slice(0, 100) })}
                      />
                      {step.kind === 'Code' || ports(step.kind).length === 2 ? (
                        <Select
                          title={step.kind === 'Code' ? 'Function' : 'Test'}
                          value={step.setting}
                          options={
                            step.kind === 'Code' ? ['Extract invoice', 'Format answer'] : controls
                          }
                          change={(setting) => patch(step.id, { setting })}
                        />
                      ) : ['Return', 'Set Variable', 'For Loop', 'While Loop'].includes(step.kind) ? (
                        <Field
                          title={
                            step.kind === 'Return'
                              ? 'Response (empty uses output)'
                              : step.kind === 'Set Variable'
                                ? 'Variable value'
                                : 'Iteration limit'
                          }
                          value={step.setting}
                          change={(setting) => patch(step.id, { setting: setting.slice(0, 500) })}
                        />
                      ) : (
                        <p>{tr(step.setting)}</p>
                      )}
                      {ports(step.kind).map((port) => (
                        <label className="field" key={port}>
                          {tr(
                            port === 'next'
                              ? 'Next node'
                              : port === 'yes'
                                ? 'True branch'
                                : 'False branch',
                          )}
                          <select
                            value={
                              graph.links.find((e) => e.source === step.id && e.port === port)?.target ||
                              ''
                            }
                            onChange={(e) => connect(step.id, port, e.target.value)}
                          >
                            <option value="">{tr('Disconnected')}</option>
                            {graph.nodes
                              .filter((n) => n.id !== step.id)
                              .map((n) => (
                                <option key={n.id} value={n.id}>
                                  {tr(n.title)}
                                </option>
                              ))}
                          </select>
                        </label>
                      ))}
                      <Toggle
                        title="Breakpoint"
                        value={step.breakpoint}
                        change={(breakpoint) => patch(step.id, { breakpoint })}
                      />
                      {!['Human Approval', 'Policy Node'].includes(step.kind) && (
                        <Field
                          title="Mock output"
                          value={step.mock}
                          placeholder="Leave empty to use sample logic"
                          change={(mock) => patch(step.id, { mock: mock.slice(0, 500) })}
                          rows={2}
                        />
                      )}
                      <button className="outlined" onClick={() => open('nodes')}>
                        <Plus />
                        {tr('Insert node')}
                      </button>
                      <button
                        className="removeStep"
                        onClick={() => {
                          const next = graph.links.find(
                            (l) => l.source === step.id && l.port === 'next',
                          )?.target
                          const links = graph.links
                            .filter((l) => l.source !== step.id && (l.target !== step.id || next))
                            .map((l) => (l.target === step.id && next ? { ...l, target: next } : l))
                          change({ ...graph, nodes: graph.nodes.filter((n) => n.id !== step.id), links })
                          select('')
                          show('')
                        }}
                      >
                        <Trash2 />
                        {tr('Remove node')}
                      </button>
                    </fieldset>
                  )}
                </div>
              )}
              {panel === 'setup' && (
                <>
                  <Field
                    title="Workflow name"
                    value={graph.name}
                    change={(name) => change({ ...graph, name })}
                  />
                  <h3>Control → Reason → Outcome</h3>
                  {Object.entries(catalog.blocks).map(([k, v]) => (
                    <div className="blockInfo" key={k}>
                      <strong>{k}</strong>
                      <p>{v}</p>
                    </div>
                  ))}
                  <button
                    className="outlined"
                    onClick={() => {
                      change(invoiceGraph())
                      fit()
                      notify('Example restored · Undo to recover the previous design')
                    }}
                  >
                    <RotateCcw />
                    {tr('Restore invoice example')}
                  </button>
                  <button onClick={() => go('teams')}>
                    {tr('Configure agent teams')} <ChevronRight />
                  </button>
                </>
              )}
              {panel === 'test' && (
                <>
                  <label className="field">
                    {tr('Sample data')}
                    <select
                      disabled={busy || active}
                      value={samples.includes(question) ? question : ''}
                      onChange={(e) => {
                        ask(e.target.value)
                        display(undefined)
                      }}
                    >
                      <option value="">{tr('Custom inquiry')}</option>
                      {samples.map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    {tr('Message')}
                    <textarea
                      aria-label={tr('Invoice question')}
                      rows={3}
                      disabled={busy || active}
                      maxLength={1000}
                      value={question}
                      onChange={(e) => {
                        ask(e.target.value)
                        display(undefined)
                      }}
                    />
                  </label>
                  <div className="row testControls">
                    {actions}
                    {active ? (
                      <Icon i={Square} name="Stop" on={() => void execute('stop')} disabled={busy} />
                    ) : (
                      <Icon
                        name="Clear trace"
                        i={RotateCcw}
                        disabled={busy}
                        on={() => display(undefined)}
                      />
                    )}
                  </div>
                  {busy ? (
                    <div role="status" className="runStatus">
                      <Play />
                      Running · {graph.nodes.find((n) => n.id === playing)?.title}
                    </div>
                  ) : (
                    run && (
                      <>
                        <div role="status" className="runStatus">
                          {active ? <Pause /> : <FileCheck />}
                          {tr(run.status)} · {run.trace.length} {tr('steps')}
                        </div>
                        {active && (
                          <strong>
                            {tr('Next ·')} {graph.nodes.find((n) => n.id === run.cursor)?.title}
                          </strong>
                        )}
                        {run.status === 'Approval' && (
                          <div className="row">
                            <button onClick={() => void execute('reject')}>{tr('Reject')}</button>
                            <button className="darkRun" onClick={() => void execute('approve')}>
                              {tr('Approve')}
                            </button>
                          </div>
                        )}
                        {run.answer && <p className="answerBox">{run.answer}</p>}
                        {[...run.trace].reverse().map((t, i) => (
                          <details key={t.id + '-' + run.revision} className="traceEntry" open={i === 0}>
                            <summary>
                              {run.trace.length - i}. {tr(t.title)}
                              {t.mocked ? ' · Mock' : ''}
                              <ChevronDown />
                            </summary>
                            <span>{tr('Input')}</span>
                            <pre>{JSON.stringify(t.input, null, 2)}</pre>
                            <span>{tr('Output')}</span>
                            <pre>{t.output}</pre>
                            <details>
                              <summary>{tr('Context')}</summary>
                              <pre>{JSON.stringify(t.context, null, 2)}</pre>
                            </details>
                          </details>
                        ))}
                      </>
                    )
                  )}
                  <small>Only sample data. Sessions and test inputs are stored by the DEV server.</small>
                </>
              )}
              {panel === 'history' && (
                <>
                  <p>
                    Open a saved run to inspect its graph or resume a pause. Undo restores your previous
                    design.
                  </p>
                  {history.map((r) => (
                    <button
                      className="historyLine"
                      key={r.id}
                      onClick={() => {
                        if (JSON.stringify(r.graph) !== fingerprint) edit({ control: r.graph })
                        ask(r.question)
                        display(r)
                        show('test')
                        fit()
                      }}
                    >
                      <strong>
                        {tr(r.status)} · {r.trace.length} {tr('steps')}
                      </strong>
                      {r.question}
                    </button>
                  ))}
                  {!history.length && <p>{tr('No executions in this session.')}</p>}
                </>
              )}
              {panel === 'validation' && (
                <>
                  {issues.length ? (
                    issues.map((message) => (
                      <p role="alert" key={message}>
                        {message}
                      </p>
                    ))
                  ) : (
                    <div className="runStatus">
                      <Check />
                      {tr('Workflow valid')}
                    </div>
                  )}
                  <p>
                    One entry point, connected branches, registered functions and a return on every path.
                  </p>
                </>
              )}
            </div>
          </aside>
        )}
      </div>
      <footer className="designFooter">
        <DockMenu />
        <Icon name="Studio home" i={Home} on={() => go('home')} />
        <Icon name="Workflows" i={Layers} on={() => go('workflows')} />
        <i />
        <Icon name="Save draft" i={Save} on={persist} disabled={locked} />
        <Icon name="Validate" i={FileCheck} on={() => void validate()} disabled={busy} />
        <Icon
          name="Step"
          i={SkipForward}
          on={() => void execute('step')}
          disabled={busy || run?.status === 'Approval'}
        />
        <Icon
          name={active ? 'Continue' : 'Run'}
          i={Play}
          on={() => void execute('run')}
          disabled={busy || run?.status === 'Approval'}
        />
        <i />
        <button
          onClick={() => {
            preview(!readonly)
            show('')
            reveal(true)
          }}
        >
          {readonly ? <PenLine /> : <Eye />}
          {tr(readonly ? 'Edit' : 'Preview')}
        </button>
        <button
          className="releaseFlow"
          disabled={busy}
          onClick={() => {
            if (persist()) modal('publish')
          }}
        >
          {tr('Publish')}
        </button>
      </footer>
    </section>
  )
}
export function Designer({ app }: { app: App }) {
  return (
    <ReactFlowProvider>
      <DesignerCanvas app={app} />
    </ReactFlowProvider>
  )
}

function PromptSettings({ step, patch }: { step: Block; patch: (v: Partial<Block>) => void }) {
  const options = [
    ['answerLocal', 'Answer in user’s language', true],
    ['useHistory', 'Include chat history', false],
  ] as const
  return (
    <div className="promptSettings">
      {options.map(([key, title, initial]) => (
        <div key={key}>
          <strong>{tr(title)}</strong>
          <div className="binaryChoice">
            {[true, false].map((v) => (
              <button
                key={String(v)}
                aria-pressed={(step[key] ?? initial) === v}
                onClick={() => patch({ [key]: v })}
              >
                {tr(v ? 'Yes' : 'No')}
              </button>
            ))}
          </div>
        </div>
      ))}
      {(['system', 'user'] as const).map((type) => {
        const key = type === 'system' ? 'systemPrompt' : 'userPrompt'
        const value = step[key] ?? tr(catalog.prompts[type])
        const title = tr(type === 'system' ? 'System Prompt' : 'User Prompt')
        return (
          <div key={key}>
            <strong>{title}</strong>
            <div className="editorField" dir="ltr">
              <div>
                <pre aria-hidden>
                  {Array.from({ length: value.split('\n').length }, (_, i) => i + 1).join('\n')}
                </pre>
                <textarea
                  spellCheck={false}
                  maxLength={3000}
                  rows={type === 'system' ? 7 : 8}
                  aria-label={title}
                  value={value}
                  onScroll={(e) => {
                    e.currentTarget.previousElementSibling!.scrollTop = e.currentTarget.scrollTop
                  }}
                  onChange={(e) => patch({ [key]: e.target.value })}
                />
              </div>
              <div className="editorActions">
                <button onClick={() => patch({ [key]: undefined })}>
                  <RotateCcw />
                  {tr('Reset')}
                </button>
                {type === 'system' && (
                  <button
                    disabled={value.includes(tr(catalog.prompts.system))}
                    onClick={() =>
                      patch({
                        systemPrompt: (value.trim() + '\n' + tr(catalog.prompts.system))
                          .trim()
                          .slice(0, 3000),
                      })
                    }
                  >
                    <Brain />
                    {tr('Optimize')}
                  </button>
                )}
              </div>
            </div>
          </div>
        )
      })}
      <small>{tr('Local rules are active unless GPT-OSS is enabled on the server.')}</small>
    </div>
  )
}
