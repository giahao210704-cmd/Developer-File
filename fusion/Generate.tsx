import { PromptInput } from './PromptInput'
import { executiveBrief, planChange } from './BusinessIntent'
import { tr } from './locale'
import { useRef, useState, useEffect } from 'react'
import { useMutation } from '@tanstack/react-query'
import { motion } from 'motion/react'
import { timing, usePaperMotion, useQuietMotion, revealStage } from './motion'
import {
  ArrowLeft,
  Bot,
  Check,
  LayoutDashboard,
  LoaderCircle,
  Package,
  Users,
  Wallet,
} from 'lucide-react'
import {
  createApp,
  samplePrompt,
  check,
  domains,
  sources,
  definition,
  type App,
  type Agent,
  label,
} from './schema'
import { orderBinding } from './source'
import { newMessage } from './schema'
import { match, priorities, readRetail, type Snapshot } from './retail'
import { activate, go } from './store'
import { Select } from './ui'
import { suggestions } from './suggestions'
import { RenderWidget } from './Canvas'

const templates = [
  ['Retail Executive Workspace', samplePrompt, LayoutDashboard],
  [
    'Stock & replenishment',
    'Monitor inventory, logistics, procurement and forecasting. Create a stock transfer approval.',
    Package,
  ],
  ['Workforce planning', 'Track workforce, attendance and payroll for store managers.', Users],
  [
    'Finance snapshot',
    'Review financial performance, cash flow and invoices. Prepare a CFO report.',
    Wallet,
  ],
] as const
export const stages = [
  'Submit prompt',
  'Analyzing business context',
  'Selecting agents',
  'Generating widget layout',
  'Configuring communications',
  'Preparing actions',
  'Validating application',
  'Application ready',
]
export function prepare(input: string, domain: string, source: App['source']) {
  if (
    /po[- ]?1001|purchase order|don mua hang/.test(label(input)) &&
    ['SCM', 'All modules'].includes(domain)
  ) {
    const app = createApp('Purchase Order Review', ['Procurement'], source, input, 'SCM')
    app.widgets[0] = {
      ...app.widgets[0],
      kind: 'Data Table',
      table: orderBinding,
      title: 'Purchase order · PO-1001',
    }
    app.nodes[0].title = 'Review requested'
    app.nodes[1].title = 'Read purchase order'
    app.nodes[1].inputWidget = app.widgets[0].id
    app.nodes[2].title = 'Amount ≥ USD 10,000'
    app.nodes[2].threshold = 10000
    app.nodes[3].title = 'Review summary'
    app.nodes[4].title = 'Prepare brief'
    app.comms = [
      newMessage('Email', 'Procurement summary', 'CFO'),
      newMessage('PDF', 'Purchase order brief', 'COO'),
    ]
    return app
  }
  const executive =
    /executive decision.support|exec command center|dieu hanh.*lanh dao/.test(label(input)) &&
    domain === 'All modules'
  const names = match(input, domain)
  const selected: Agent['id'][] =
    input === executiveBrief
      ? ['Logistics', 'Sales', 'Workforce']
      : input === samplePrompt && domain === 'All modules'
        ? ['Inventory', 'Sales', 'Workforce', 'Financial', 'Logistics']
        : names.length
          ? names
          : ['Inventory', 'Sales', 'Workforce', 'Financial', 'Logistics']
  const q = label(input)
  const title =
    input.match(/["“]([^"”]+)["”]/)?.[1] ||
    (executive
      ? 'Executive Decision Support Workspace'
      : domain !== 'All modules'
        ? domain + ' Workspace'
        : templates.find((t) => t[1] === input)?.[0] || selected[0] + ' Workspace')
  const result = createApp(title, selected, source, input, domain)
  if (/one column|mot cot/.test(q)) result.columns = 1
  if (/no summary|an tom tat/.test(q)) result.summary = false
  if (q.includes('sms')) result.comms[0].channel = 'SMS'
  if (/ceo|coo|cfo/i.test(q)) result.comms[0].recipients = [q.match(/ceo|coo|cfo/i)![0].toUpperCase()]
  const preferences = planChange(result, input).patch
  if (preferences.columns) result.columns = preferences.columns
  if (preferences.summary !== undefined) result.summary = preferences.summary
  if (preferences.widgets?.[0]?.orchestration === 'Supervisor Team')
    result.widgets[0].orchestration = 'Supervisor Team'
  if (preferences.comms) result.comms = [preferences.comms.at(-1)!]
  if (input === executiveBrief)
    result.widgets.forEach((w) => {
      w.span = 6
    })
  return result
}
export async function* generationPlan(app: App, signal: AbortSignal) {
  if (location.protocol.startsWith('http')) {
    const response = await fetch('/api/fusion/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(app),
      signal,
    })
    if (response.headers.get('content-type')?.startsWith('text/event-stream') && response.body) {
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
      let pending = '',
        index = 0
      try {
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          pending += value
          const lines = pending.split('\n')
          pending = lines.pop() || ''
          for (const line of lines)
            if (line.startsWith('data: ')) {
              const event = JSON.parse(line.slice(6))
              if (index >= stages.length || event.index !== index || event.ok !== true)
                throw Error('Generation interrupted. Retry your request.')
              if (index === stages.length - 1) Object.assign(app, definition.parse(event.schema))
              yield index++
            }
        }
      } finally {
        await reader.cancel()
      }
      if (index !== stages.length) throw Error('Generation interrupted. Retry your request.')
      return
    }
    if (![404, 405].includes(response.status))
      throw Error('Generation service is unavailable. Try again.')
  }
  for (const i of stages.keys()) yield i
}
export function GenerationProgress({ step }: { step: number }) {
  const quiet = useQuietMotion()
  const stage = Math.max(0, step)
  const label = tr(stages[stage])
  return (
    <div className="generateMeter" data-stage={stage}>
      <div className="generationLabel" role="status" aria-atomic="true">
        {stage === stages.length - 1 ? <Check /> : <LoaderCircle className="spin" />}
        <motion.span
          key={label}
          initial={quiet ? false : { opacity: 0.3, y: 3 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: timing.hover }}
        >
          {label}
        </motion.span>
        <b dir="ltr">
          {stage + 1} / {stages.length}
        </b>
      </div>
      <div
        role="progressbar"
        aria-label={tr('Generating application')}
        aria-valuenow={stage + 1}
        aria-valuemin={0}
        aria-valuemax={stages.length}
        aria-valuetext={label}
      >
        <motion.div
          initial={quiet ? false : { scaleX: 0 }}
          animate={{ scaleX: (stage + 1) / stages.length }}
          transition={{ duration: quiet ? 0 : timing.hover, ease: timing.ease }}
        />
      </div>
    </div>
  )
}
export function Generate() {
  const [prompt, type] = useState('')
  const [source, choose] = useState<App['source']>(sources[0])
  const [domain, filter] = useState('All modules')
  const [step, progress] = useState(-1)
  const [preview, show] = useState<App>()
  const [data, setData] = useState<Snapshot>()
  const scene = useRef<HTMLElement>(null)
  const abort = useRef<AbortController | null>(null)
  const reduce = useQuietMotion()
  useEffect(() => () => abort.current?.abort(), [])
  const create = useMutation({
    mutationFn: async () => {
      const controller = new AbortController()
      abort.current = controller
      if (!prompt.trim()) throw Error('Describe the application first.')
      const draft = prepare(prompt.trim(), domain, source)
      const result: App = { ...draft, widgets: [], comms: [], nodes: [], edges: [] }
      progress(0)
      show(undefined)
      setData(undefined)
      for await (const i of generationPlan(draft, controller.signal)) {
        if (controller.signal.aborted) throw Error('Cancelled.')
        if (i === 1) {
          const snapshot = await readRetail(draft.source)
          controller.signal.throwIfAborted()
          setData(snapshot)
        }
        if (i === 2)
          result.agents = draft.agents.filter((a) => draft.widgets.some((w) => w.agent === a.id))
        if (i === 3) result.widgets = draft.widgets
        if (i === 4) result.comms = draft.comms
        if (i === 5) {
          result.nodes = draft.nodes
          result.edges = draft.edges
        }
        if (i === 6) {
          result.agents = draft.agents
          const issues = check(result)
          if (issues.length) throw Error(issues[0])
          definition.parse(result)
        }
        if (i === stages.length - 1) {
          const issues = check(draft)
          if (issues.length) throw Error(issues[0])
          Object.assign(result, draft)
        }
        progress(i)
        show({ ...result })
        await revealStage(controller.signal, reduce)
      }
      if (controller.signal.aborted) throw Error('Cancelled.')
      return result
    },
    onSuccess: (app) => activate(app, true),
  })
  usePaperMotion(scene, !create.isPending)
  if (create.isPending)
    return (
      <div className="generate generating">
        <div className="generation">
          <div className="stack">
            <h1>{tr('Generating application')}</h1>
            <GenerationProgress step={step} />
            <div className="stageList">
              {stages.map((name, i) => (
                <div
                  className={
                    'stage ' +
                    (i < step || step === stages.length - 1 ? 'finished' : i === step ? 'running' : '')
                  }
                  key={name}
                >
                  {i < step || step === stages.length - 1 ? (
                    <Check />
                  ) : i === step ? (
                    <LoaderCircle className="spin" />
                  ) : (
                    <span>{i + 1}</span>
                  )}
                  {tr(name)}
                </div>
              ))}
            </div>
            <button
              className="btn"
              onClick={() => {
                abort.current?.abort()
                create.reset()
                progress(-1)
                show(undefined)
              }}
            >
              {tr('Cancel')}
            </button>
          </div>
          <div className="sheet stack">
            <h2>{preview && tr(preview.name)}</h2>
            {step >= 2 && (
              <div className="chips">
                {preview?.agents
                  .filter((a) => step < 3 || preview.widgets.some((w) => w.agent === a.id))
                  .slice(0, 6)
                  .map((a) => (
                    <span key={a.id}>
                      <Bot />
                      {tr(a.name)}
                    </span>
                  ))}
              </div>
            )}
            {step >= 3 && preview && data ? (
              <div className="grid2">
                {preview.widgets.slice(0, 2).map((w) => (
                  <div className="tile" style={{ height: 235 }} key={w.id}>
                    <strong>{tr(w.title)}</strong>
                    <RenderWidget w={w} data={data} app={preview} />
                  </div>
                ))}
              </div>
            ) : (
              <div className="widgetGhost" aria-hidden="true">
                <i />
                <i />
                <i />
                <i />
                <i />
                <i />
              </div>
            )}
            {step >= 4 && (
              <p>
                {tr('Communications')} · {preview?.comms.length}
              </p>
            )}
            {step >= 5 && preview && data && (
              <p>
                {tr('Priority Actions')} · {priorities(preview, data).length} · {tr('Workflow')} ·{' '}
                {preview.nodes.length}
              </p>
            )}
          </div>
        </div>
      </div>
    )
  return (
    <section className="newWorkspace" ref={scene}>
      <button className="backToApps" onClick={() => go('apps')}>
        <ArrowLeft />
        {tr('Back to applications')}
      </button>
      <svg className="bloom" viewBox="0 0 520 630" aria-hidden="true">
        <defs>
          <filter id="fibres">
            <feTurbulence baseFrequency=".54" numOctaves="3" type="fractalNoise" />
          </filter>
          <linearGradient id="honey" x1="0" x2=".7" y1="0" y2="1">
            <stop stopColor="#e9ba73" />
            <stop offset="1" stopColor="#96512c" />
          </linearGradient>
          <clipPath id="bloomCut">
            <path d="M123 295C63 162 353 -92 419 283Q496 233 520 378V630H427L319 547Q12 461 123 295" />
          </clipPath>
        </defs>
        <path fill="#c0d7d8" d="M120 323C19 164 339 -108 413 235Q439 348 335 427Z" />
        <path
          data-petal=""
          fill="#95bab9"
          d="M322 552C-29 448 65 233 228 275Q402 299 468 526L430 615Z"
        />
        <path fill="url(#honey)" opacity=".94" d="M440 616Q253 300 436 259Q548 242 488 551Z" />
        <path fill="#d99083" d="M421 630Q452 498 554 410V630Z" />
        <path data-petal="" fill="#b57442" d="M441 629C240 576 194 293 319 378Q381 418 441 629Z" />
        <path data-petal="" fill="#f4d8a5" d="M420 630C253 490 409 318 449 476Q473 557 420 630Z" />
        <path clipPath="url(#bloomCut)" filter="url(#fibres)" opacity=".26" d="M0 0H520V630H0Z" />
        <g data-flock="">
          {Array.from({ length: 64 }, (_, i) => (
            <path
              key={i}
              d="M0 0q8-4 14 1L7 3Z"
              fill={['#f0c386', '#dc9884', '#e6d3b1', '#7e9d9c'][i % 4]}
              opacity={0.45 + (i % 6) / 12}
              transform={
                'translate(' +
                (i * 7 + 10) +
                ' ' +
                (101 + i * 2.3 + Math.sin(i * 41) * 40) +
                ') rotate(' +
                ((i % 5) * 9 - 8) +
                ') scale(' +
                (0.36 + (i % 4) * 0.2) +
                ')'
              }
            />
          ))}
        </g>
      </svg>
      <div className="newIntro">
        <h1>
          {tr('Let’s build')} <br />
          {tr('agentic apps together')}
        </h1>
        <PromptInput prompt={prompt} change={type} submit={() => create.mutate()} />
        {create.error && <p role="alert">{tr(create.error.message)}</p>}
        <div className="newScope">
          <Select
            inline
            title="Business domain"
            options={['All modules', ...domains]}
            value={domain}
            change={filter}
          />
          {/po[- ]?1001|purchase order|don mua hang/.test(label(prompt)) &&
          ['SCM', 'All modules'].includes(domain) ? (
            <span>GitHub · PO-1001</span>
          ) : (
            <Select inline title="Data source" options={sources} value={source} change={choose} />
          )}
        </div>
        <p>
          {tr('Need some inspiration?')}{' '}
          <button onClick={() => activate(createApp('Untitled workspace', [], source, '', domain))}>
            {tr('Start from scratch')}
          </button>
        </p>
        <div className="newChips">
          {[
            ['Exec Command Center', executiveBrief] as const,
            ...suggestions,
            ['Review PO-1001 from GitHub', 'Review PO-1001 from GitHub'] as const,
          ].map(([title, sample], i) => (
            <button
              key={title}
              style={{ animationDelay: i * 45 + 'ms' }}
              aria-pressed={prompt === sample}
              onClick={() => {
                filter('All modules')
                type(sample)
              }}
            >
              {tr(title)}
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
