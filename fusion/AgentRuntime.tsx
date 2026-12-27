import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'motion/react'
import { timing, useQuietMotion } from './motion'
import { useConversationScroll } from './Conversation'
import {
  ArrowUp,
  Bot,
  ChartNoAxesCombined,
  Check,
  ChevronRight,
  Database,
  FileText,
  Layers,
  LoaderCircle,
  Mail,
  MessageCircle,
  Plus,
  ShieldCheck,
  Workflow,
} from 'lucide-react'
import { z } from 'zod'
import { locale, tr } from './locale'
import { type App, type Widget } from './schema'
import { type Snapshot, summary } from './retail'
import { reason, prepareOutreach } from './framework'
import { modal, runWorkflow, set, useStudio } from './store'
import { Window } from './ui'
import { RenderWidget } from './Canvas'
import { OciServices } from './OciServices'

const capabilities = z.object({
  buildingBlocks: z.array(z.string()),
  services: z.record(z.string(), z.array(z.string())),
  local: z.boolean(),
  tokenRequired: z.boolean(),
  mcp: z.boolean(),
  share: z.boolean(),
  providers: z.array(z.object({ id: z.string(), model: z.string(), enabled: z.boolean() })),
  oci: z.array(z.string()),
})
const answer = z.object({
  id: z.string(),
  model: z.string(),
  output_text: z.string().optional(),
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })).optional(),
  metadata: z.object({ trace: z.array(z.string()), stored: z.boolean(), block: z.string() }),
  evidence: z
    .object({
      facts: z.array(z.object({ key: z.string(), label: z.string(), value: z.string() })),
      metric: z.string(),
      advice: z.string(),
    })
    .optional(),
  usage: z.object({ total_tokens: z.number() }).optional(),
})
type Turn = { question: string; text: string; result: z.infer<typeof answer> }
const blocks = [
  ['ask_oracle', 'Ask Oracle', MessageCircle],
  ['summary', 'Executive Summary', FileText],
  ['agent_slots', 'Agent slots', Bot],
  ['widgets', 'Widgets', ChartNoAxesCombined],
  ['actions', 'Actions', Workflow],
  ['communications', 'Communications', Mail],
] as const
const names: Record<string, string> = {
  retail_metrics: 'Retail metrics',
  file_search: 'File search',
  calculate: 'Calculator',
  mcp: 'MCP',
  none: 'No tools',
}
const modes = ['Responses API', 'Chat Completions']
const local = 'local-policy'
export function AgentRuntime({ app, data, initial }: { app: App; data: Snapshot; initial?: string }) {
  const role = useStudio((s) => s.role)
  const selected = useStudio((s) => s.selected)
  const slots = app.widgets.filter((w) => {
    if (w.table) return false
    try {
      reason(app, w, data, role)
      return true
    } catch {
      return false
    }
  })
  const [id, pick] = useState(initial || selected)
  const slot = slots.find((w) => w.id === id) ?? slots[0]
  const [area, open] = useState('Conversation')
  const [block, focus] = useState(app.askEnabled === false ? 'agent_slots' : 'ask_oracle')
  const documentInput = useRef<HTMLInputElement>(null)
  const token = useRef<HTMLInputElement>(null)
  const [draft, write] = useState('')
  const [busy, wait] = useState(false)
  const [model, select] = useState(local)
  const [chat, switchApi] = useState(false)
  const [turns, save] = useState<Turn[]>([])
  const [tool, chooseTool] = useState('retail_metrics')
  const [error, fail] = useState('')
  const [file, attach] = useState<File>()
  const controller = useRef<AbortController | null>(null)
  const conversation = useConversationScroll()
  const [submitted, remember] = useState('')
  const {
    data: info,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['agent-capabilities'],
    retry: false,
    queryFn: async ({ signal }) => {
      const r = await fetch('/api/devops/capabilities', { signal, cache: 'no-store' })
      if (!r.ok) throw Error()
      return capabilities.parse(await r.json())
    },
  })
  const last = turns.at(-1)
  const disabled = !info || !slot || (model === local && !info.local)
  const remote = model !== local
  const tools = [
    'retail_metrics',
    'file_search',
    'calculate',
    ...(remote ? ['none'] : []),
    ...(info?.mcp && model === info.providers[0].model && !chat ? ['mcp'] : []),
  ].filter((t) => t !== 'retail_metrics' || !remote || info?.share)
  const chosen = tools.includes(tool) ? tool : 'none'
  const getToken = () => token.current?.value.trim() ?? ''
  useEffect(() => () => controller.current?.abort(), [])
  function reset(clearInput = true) {
    conversation.follow()
    remember('')
    save([])
    fail('')
    if (clearInput) write('')
    if (documentInput.current) documentInput.current.value = ''
    attach(undefined)
  }
  async function run() {
    const question = draft.trim()
    if (!question || busy || disabled) return
    const access = getToken()
    if (info?.tokenRequired && (!access || /^sk-/i.test(access)))
      return fail('Use a gateway token, never a model key.')
    const task = new AbortController()
    controller.current = task
    remember(question)
    write('')
    fail('')
    wait(true)
    try {
      if (
        chosen === 'file_search' &&
        (!file || file.size > 24000 || !file.name.toLowerCase().endsWith('.txt'))
      )
        throw Error('Choose a .txt file up to 24 KB.')
      const common = {
        model,
        source: data.source,
        revision: data.revision ?? null,
        locale: locale(),
        app: app.id,
        agent: slot.agent,
        block,
        tools: chosen === 'none' ? [] : [chosen],
        tool_choice: chosen === 'none' ? 'none' : 'required',
        document: chosen === 'file_search' ? await file?.text() : undefined,
      }
      const messages = turns.slice(-6).flatMap((t) => [
        { role: 'user', content: t.question },
        { role: 'assistant', content: t.text },
      ])
      const requestBody = () =>
        JSON.stringify({
          ...common,
          ...(chat
            ? { messages: [...messages, { role: 'user', content: question }] }
            : { input: question, store: true, previous_response_id: last?.result.id }),
        })
      let body = requestBody()
      while (chat && messages.length && new Blob([body]).size > 64000) {
        messages.splice(0, 2)
        body = requestBody()
      }
      const result = await fetch(chat ? '/v1/chat/completions' : '/v1/responses', {
        method: 'POST',
        signal: task.signal,
        headers: {
          'Content-Type': 'application/json',
          ...(info?.tokenRequired ? { Authorization: 'Bearer ' + access } : {}),
        },
        body,
      })
      if (!result.ok)
        throw Error(
          (
            {
              400: chosen === 'calculate' ? 'Enter a single arithmetic expression' : 'Invalid request',
              401: 'Access denied',
              403: 'Access restricted',
              404: 'Conversation expired. Start a new chat.',
              409: 'Refresh the workspace',
              429: 'Rate limit',
              503: 'Gateway offline',
            } as Record<number, string>
          )[result.status] ?? 'No verified model response',
        )
      const payload = answer.parse(await result.json())
      const text = chat ? payload.choices?.[0]?.message.content : payload.output_text
      if (!text) throw Error('No verified model response')
      save((old) => [...old.slice(-19), { question, text, result: payload }])
      remember('')
    } catch (e) {
      if (!task.signal.aborted) {
        write(question)
        fail(e instanceof Error && !(e instanceof z.ZodError) ? e.message : 'No verified model response')
      }
    } finally {
      wait(false)
    }
  }
  const prompt =
    chosen === 'calculate'
      ? '125 * 48'
      : chosen === 'file_search'
        ? 'Search in the attached file'
        : slot
          ? {
              Inventory: 'Review inventory risks',
              Sales: 'Revenue',
              Workforce: 'Workforce readiness',
              Financial: 'Revenue',
              Operations: 'Fulfilment',
              Service: 'Fulfilment',
            }[slot.binding]
          : 'Ask AI'
  const access = (
    <label className="arAccess">
      {tr('Gateway access token')}
      <input ref={token} type="password" autoComplete="off" placeholder={tr('Session only')} />
    </label>
  )
  return (
    <Window title="Agent runtime" wide>
      <div className="agentRuntime">
        <aside>
          <div className="arSource">
            <Database />
            <div>
              <strong>{tr(app.name)}</strong>
              <small>
                {tr(data.source)} ·{' '}
                {data.storage === 'adb' ? 'ADB' : data.storage === 'sqlite' ? 'SQLite' : tr('Offline')}
              </small>
            </div>
          </div>
          <label className="arSelect">
            {tr('Agent slot')}
            <select
              disabled={busy || !slot}
              value={slot?.id ?? ''}
              onChange={(e) => {
                pick(e.target.value)
                reset()
              }}
            >
              {!slot && <option value="">{tr('No authorized slots')}</option>}
              {slots.map((w) => (
                <option key={w.id} value={w.id}>
                  {tr(w.title)}
                </option>
              ))}
            </select>
          </label>
          <nav aria-label={tr('Six building blocks')}>
            {blocks.map(([key, label, Icon]) => (
              <button
                key={key}
                aria-pressed={block === key}
                disabled={
                  busy ||
                  (key === 'summary' && !app.summary) ||
                  (key === 'ask_oracle' && app.askEnabled === false)
                }
                onClick={() => {
                  if (key !== block) {
                    focus(key)
                    reset()
                  }
                  open('Conversation')
                }}
              >
                <Icon />
                {tr(label)}
                <ChevronRight />
              </button>
            ))}
          </nav>
          <button className="arFramework" onClick={() => modal('framework:' + (slot?.id ?? ''))}>
            <Layers />
            {tr('App framework')}
          </button>
        </aside>
        <section className="arMain">
          <nav aria-label={tr('Agent runtime')}>
            {['Conversation', 'OCI AI Services', 'API trace'].map((t) => (
              <button disabled={busy} aria-pressed={area === t} key={t} onClick={() => open(t)}>
                {tr(t)}
              </button>
            ))}
            <button
              title={tr('New chat')}
              aria-label={tr('New chat')}
              disabled={busy}
              onClick={() => {
                reset()
                open('Conversation')
              }}
            >
              <Plus />
            </button>
          </nav>
          {isError ? (
            <div className="arEmpty" role="alert">
              {tr('Gateway offline')}
              <button className="btn" onClick={() => void refetch()}>
                {tr('Retry')}
              </button>
            </div>
          ) : !info ? (
            <div className="skeleton" />
          ) : area === 'OCI AI Services' ? (
            <OciServices
              services={info.services}
              enabled={info.oci}
              getToken={getToken}
              access={info.tokenRequired && access}
              onText={(v) => {
                reset()
                write(v)
                open('Conversation')
              }}
            />
          ) : area === 'API trace' ? (
            <div className="arTrace" dir="ltr">
              <strong>POST {chat ? '/v1/chat/completions' : '/v1/responses'}</strong>
              <p>{tr(chat ? 'History sent with each message' : 'Session memory · 15 min')}</p>
              {turns.length === 0 ? (
                <p>{tr('No runs yet')}</p>
              ) : (
                turns.map(({ result }, i) => (
                  <details key={result.id} open={result === last?.result}>
                    <summary>
                      {i + 1} · {result.model} · {result.metadata.trace.join(' → ') || tr('No tools')}
                    </summary>
                    <pre>
                      {JSON.stringify(
                        { id: result.id, ...result.metadata, usage: result.usage },
                        null,
                        2,
                      )}
                    </pre>
                  </details>
                ))
              )}
            </div>
          ) : (
            <>
              <div className="arToolbar">
                <select
                  aria-label="API"
                  disabled={busy}
                  value={Number(chat)}
                  onChange={(e) => {
                    switchApi(e.target.value === '1')
                    reset(false)
                  }}
                >
                  {modes.map((label, i) => (
                    <option key={label} value={i}>
                      {label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={tr('Model')}
                  value={model}
                  disabled={busy}
                  onChange={(e) => {
                    select(e.target.value)
                    reset(false)
                  }}
                >
                  <option value={local}>{tr('Local rules')}</option>
                  {info.providers.map((p) => (
                    <option key={p.id} value={p.model} disabled={!p.enabled}>
                      {p.model}
                      {p.enabled ? '' : ' · ' + tr('Not configured')}
                    </option>
                  ))}
                </select>
                <small>{tr(chat ? 'Stateless' : 'Session memory · 15 min')}</small>
              </div>
              {info.tokenRequired && access}
              <div
                className="arThread"
                ref={conversation.feed}
                onScroll={conversation.onScroll}
                aria-live="polite"
              >
                {!slot ? (
                  <div role="alert">{tr('No authorized slots')}</div>
                ) : (
                  !turns.length && !submitted && <BlockContext {...{ app, data, slot, block }} />
                )}
                {turns.map(({ question, text, result }) => (
                  <article key={result.id}>
                    <div className="arQuestion">{question}</div>
                    <strong>
                      <Bot />
                      {model === local ? tr('Local rules') : model}
                    </strong>
                    {result.evidence && model === local ? (
                      <>
                        <div className="arFacts">
                          {result.evidence.facts
                            .filter(
                              (f) =>
                                result.evidence!.metric === 'overview' ||
                                f.key === result.evidence!.metric,
                            )
                            .map((f) => (
                              <div key={f.key}>
                                {f.label}
                                <b>{f.value}</b>
                              </div>
                            ))}
                        </div>
                        <p>{result.evidence.advice}</p>
                      </>
                    ) : (
                      <p>{text}</p>
                    )}
                    <small>
                      <Check />
                      {result.metadata.trace.map((t) => tr(names[t] ?? t)).join(' · ')}{' '}
                      {result.usage && ' · ' + result.usage.total_tokens + ' tokens'}
                    </small>
                  </article>
                ))}
                {submitted && <div className="arQuestion">{submitted}</div>}
                {busy && (
                  <div role="status">
                    <LoaderCircle className="opsWorking" /> {tr('Preparing an answer')}
                  </div>
                )}
                {last && !busy && !submitted && slot && (
                  <div className="arFollow">
                    <button onClick={() => set({ modal: 'message:answer', replyDraft: last.text })}>
                      <Mail />
                      {tr('Review draft')}
                    </button>
                    <button onClick={() => runWorkflow(false, app, slot.actionId, slot.id)}>
                      <Workflow />
                      {tr('Test workflow')}
                    </button>
                  </div>
                )}
              </div>
              {conversation.jump}
              <div className="arCompose">
                {submitted && error && !busy && !disabled && draft.trim() === submitted && (
                  <button type="button" className="link" onClick={() => void run()}>
                    {tr('Retry')}
                  </button>
                )}
                {(error || disabled) && (
                  <p role="alert">{tr(error || (!slot ? 'No authorized slots' : 'Gateway offline'))}</p>
                )}
                {remote && (
                  <small>
                    <ShieldCheck />
                    {tr('The selected provider receives the chat and tool results.')}
                  </small>
                )}
                {!last && chosen !== 'none' && (
                  <button className="arPrompt" disabled={busy} onClick={() => write(tr(prompt))}>
                    {tr(prompt)}
                    <ChevronRight />
                  </button>
                )}
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    void run()
                  }}
                >
                  <textarea
                    rows={2}
                    aria-label={tr('Message')}
                    placeholder={tr(
                      chosen === 'calculate' ? 'Enter a single arithmetic expression' : 'Ask AI',
                    )}
                    disabled={busy}
                    value={draft}
                    maxLength={4000}
                    onChange={(e) => write(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault()
                        void run()
                      }
                    }}
                  />
                  <div>
                    <select
                      aria-label={tr('Tools')}
                      disabled={busy}
                      value={chosen}
                      onChange={(e) => {
                        chooseTool(e.target.value)
                        reset(false)
                      }}
                    >
                      {tools.map((t) => (
                        <option key={t} value={t}>
                          {tr(names[t])}
                        </option>
                      ))}
                    </select>
                    {chosen === 'file_search' && (
                      <input
                        key={slot?.id + model + block + chat}
                        ref={documentInput}
                        aria-label={tr('Open text file')}
                        type="file"
                        accept=".txt"
                        disabled={busy}
                        onChange={(e) => {
                          save([])
                          fail('')
                          attach(e.target.files?.[0])
                        }}
                      />
                    )}
                    <button
                      disabled={!busy && (disabled || !draft.trim())}
                      type={busy ? 'button' : 'submit'}
                      onClick={busy ? () => controller.current?.abort() : undefined}
                      aria-label={tr(busy ? 'Cancel' : 'Send message')}
                    >
                      {busy ? '■' : <ArrowUp />}
                    </button>
                  </div>
                </form>
              </div>
            </>
          )}
        </section>
      </div>
    </Window>
  )
}

function BlockContext({
  app,
  data,
  slot,
  block,
}: {
  app: App
  data: Snapshot
  slot: Widget
  block: string
}) {
  const role = useStudio((s) => s.role)
  const insight = reason(app, slot, data, role)
  const reduced = useQuietMotion()
  const agent = app.agents.find((a) => a.id === slot.agent)!
  const flow = app.actions?.find((a) => a.id === slot.actionId) ?? app
  const [, , Icon] = blocks.find((b) => b[0] === block)!
  let message
  try {
    message = prepareOutreach(app, slot, insight)
  } catch {
    message = undefined
  }
  return (
    <motion.div
      className="arIntro"
      key={block + slot.id}
      initial={reduced ? false : { opacity: 0.3, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduced ? 0 : timing.stage, ease: timing.ease }}
    >
      <div className="arKicker">
        <Icon />
        {tr(agent.name)}
      </div>
      <h2>
        {tr(block === 'ask_oracle' ? 'What needs attention?' : blocks.find((b) => b[0] === block)![1])}
      </h2>
      {block === 'ask_oracle' && <p>{insight.primary.insight}</p>}
      {block === 'summary' && <p>{summary(app, data)}</p>}
      {block === 'agent_slots' && (
        <>
          <p>{tr(agent.task)}</p>
          <p>
            {tr(slot.orchestration ?? 'Workflow')} ·{' '}
            {[agent.id, ...insight.contributors.map((c) => c.agent)].map((a) => tr(a)).join(' · ')}
          </p>
        </>
      )}
      {block === 'widgets' && (
        <div className="arWidget">
          <RenderWidget app={app} w={slot} data={data} />
        </div>
      )}
      {block === 'actions' && (
        <>
          <p>{flow.nodes.map((n) => tr(n.type)).join(' → ')}</p>
          <button className="btn" onClick={() => runWorkflow(false, app, slot.actionId, slot.id)}>
            <Workflow />
            {tr('Test workflow')}
          </button>
        </>
      )}
      {block === 'communications' &&
        (message ? (
          <>
            <p>{message.content}</p>
            <button
              className="btn"
              onClick={() =>
                set({
                  modal: 'message:review',
                  review: { message, generated: slot.outreach?.mode !== 'App-defined' },
                })
              }
            >
              <Mail />
              {tr('Review draft')} · {message.channel}
            </button>
          </>
        ) : (
          <p>{tr('Choose a communication')}</p>
        ))}
    </motion.div>
  )
}
