import { AskBrand, PromptTools } from './PromptTools'
import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'motion/react'
import {
  Activity,
  ArrowUp,
  CheckCircle2,
  ChevronRight,
  Loader2,
  Server,
  ShieldCheck,
} from 'lucide-react'
import { z } from 'zod'
import { locale, tr } from './locale'
import { modal, useStudio } from './store'
import type { App } from './schema'
import { type Snapshot } from './retail'
import { reason } from './framework'
import { Window } from './ui'

const model = z.object({ model: z.string(), enabled: z.boolean(), ok: z.number(), error: z.number() })
const health = z.object({
  requests: z.number(),
  errors: z.number(),
  meanMs: z.number(),
  share: z.boolean(),
  providers: z.object({ openai: model, glm: model }),
})
const providers = ['local', 'openai', 'glm'] as const
const names = { local: 'Local rules', openai: 'OpenAI', glm: 'GLM' }
type Provider = (typeof providers)[number]
const colors = ['blue', 'green', 'violet'] as const
const release = z.object({
  revision: z.string().regex(/^[a-f0-9]{12}$/),
  weight: z.number().int().min(0).max(100),
  pinned: z.boolean(),
})
const deployment = z
  .object({
    session: z.enum(colors),
    tracks: z.record(z.enum(colors), release),
  })
  .refine((v) => colors.reduce((total, key) => total + v.tracks[key].weight, 0) === 100)

function DeploymentStatus() {
  const { data, isError } = useQuery<z.infer<typeof deployment> | null>({
    queryKey: ['deployment'],
    enabled: location.protocol.startsWith('http'),
    retry: false,
    refetchInterval: (q) => (q.state.data === null ? false : 15000),
    queryFn: async ({ signal }) => {
      const response = await fetch('/api/devops/deployment', { signal, cache: 'no-store' })
      if (response.status === 404) return null
      if (!response.ok) throw Error('Deployment status unavailable')
      return deployment.parse(await response.json())
    },
  })
  if (isError) return <small role="status">{tr('Deployment status unavailable')}</small>
  if (!data) return null
  return (
    <section className="releaseStatus" aria-label={tr('Rainbow deployment')}>
      <h3>{tr('Rainbow deployment')}</h3>
      <small>{tr('New sessions')}</small>
      <div className="trafficBar" aria-hidden="true">
        {colors.map((key) => (
          <i key={key} data-track={key} style={{ width: data.tracks[key].weight + '%' }} />
        ))}
      </div>
      {colors.map((key) => {
        const track = data.tracks[key]
        return (
          <div className="trackRow" key={key} data-current={data.session === key}>
            <i data-track={key} />
            <span>{key}</span>
            <code title={track.revision}>{track.revision.slice(0, 7)}</code>
            <b>{track.weight}%</b>
          </div>
        )
      })}
      <small>
        {tr('This session')} · {data.session}
      </small>
    </section>
  )
}

export function Operations({
  app,
  data,
  scope,
}: {
  app: App
  data: Snapshot
  scope: 'operations' | 'agent'
}) {
  const { role, selected } = useStudio()
  const [provider, pick] = useState<Provider>('local')
  const [topic, choose] = useState<'operations' | 'agent' | 'retail'>(scope)
  const [prompt, type] = useState('')
  const [answer, show] = useState<{ question: string; text: string; model: string }>()
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  const token = useRef<HTMLInputElement>(null)
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  const { data: stats, isFetching } = useQuery({
    queryKey: ['gateway'],
    enabled: location.protocol.startsWith('http'),
    refetchInterval: 15000,
    queryFn: async ({ signal }) => {
      const r = await fetch('/api/devops/status', { cache: 'no-store', signal })
      if (!r.ok) throw Error('Unavailable')
      return health.parse(await r.json())
    },
  })
  const remote = provider === 'local' ? undefined : stats?.providers[provider]
  const slot = app.widgets.find((w) => w.id === selected) ?? app.widgets[0]
  const blocked = provider !== 'local' && !remote?.enabled
  const labels = { operations: 'Operations', retail: 'Retail intelligence', agent: 'Agent' }
  const shortcuts = ['Check gateway health', 'Review inventory risks', 'Recommended next step']
  async function run() {
    if (busy || blocked || !prompt.trim()) return
    const question = prompt.trim()
    fail('')
    wait(true)
    try {
      let text = '',
        name = tr(names[provider])
      if (provider === 'local') {
        const intent = /inventory|kho|在庫|مخزون/i.test(question)
          ? 'retail'
          : /gateway|latency|cổng|ゲートウェイ|البوابة/i.test(question)
            ? 'operations'
            : topic
        if (intent === 'operations') {
          if (!stats) throw Error(tr('Gateway offline'))
          text = [
            tr('Requests') + ' · ' + stats.requests,
            tr('Server errors') + ' · ' + stats.errors,
            tr('Mean latency') + ' · ' + stats.meanMs + ' ms',
            tr(stats.errors ? 'Review server logs' : 'No server errors recorded'),
          ].join('\n')
        } else {
          const widget = intent === 'retail' ? app.widgets.find((w) => w.binding === 'Inventory') : slot
          if (!widget) throw Error(tr('Access restricted'))
          const result = reason(app, widget, data, role)
          text = [result.primary.insight, result.evidence, result.recommendation]
            .filter(Boolean)
            .join('\n')
          name = tr(widget.title) + ' · ' + name
        }
      } else {
        const access = token.current?.value ?? ''
        if (!access || /^sk-/i.test(access)) throw Error(tr('Use a gateway token, never a model key.'))
        const controller = new AbortController()
        pending.current = controller
        const res = await fetch('/api/devops/ask', {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + access },
          body: JSON.stringify({ provider, scope: topic, prompt: question, locale: locale() }),
        })
        if (!res.ok)
          throw Error(
            tr(res.status === 401 ? 'Access denied' : 'No verified model response') + ' · ' + res.status,
          )
        const out = z.object({ model: z.string(), text: z.string() }).parse(await res.json())
        text = out.text
        name = out.model
      }
      show({ question, text, model: name })
      type('')
    } catch (e) {
      fail(e instanceof Error ? e.message : tr('No verified model response'))
    } finally {
      wait(false)
    }
  }
  return (
    <Window title="Operations console" wide>
      <div className="opsConsole">
        <div className="opsConversation">
          <div className="opsTitle">
            <Activity />
            {tr(app.name)} <small>{role}</small>
            <button className="infraLaunch" onClick={() => modal('infrastructure')}>
              <Server />
              {tr('Infrastructure')}
            </button>
          </div>
          <div className="opsThread" aria-live="polite">
            {busy ? (
              <div role="status">
                <Loader2 className="opsWorking" /> {tr('Processing')}
              </div>
            ) : answer ? (
              <motion.div
                key={answer.question}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
              >
                <p className="opsQuestion">{answer.question}</p>
                <article className="opsReport">
                  <strong>
                    <CheckCircle2 /> {answer.model}
                  </strong>
                  <p>{answer.text}</p>
                </article>
              </motion.div>
            ) : (
              <>
                <h2>{tr('What needs attention?')}</h2>
                {shortcuts.map((label, i) => (
                  <button
                    className="opsSuggestion"
                    key={label}
                    onClick={() => {
                      type(tr(label))
                      choose((['operations', 'retail', 'agent'] as const)[i])
                      fail('')
                    }}
                  >
                    {tr(label)}
                    <ChevronRight />
                  </button>
                ))}
              </>
            )}
          </div>
          {error && <p role="alert">{error}</p>}
          <form
            className="opsCompose promptStack"
            onSubmit={(e) => {
              e.preventDefault()
              void run()
            }}
          >
            <AskBrand name="Context" current={labels[topic]}>
              <select
                aria-label={tr('Context')}
                value={topic}
                onChange={(e) => choose(e.target.value as typeof topic)}
              >
                {Object.entries(labels).map(([id, title]) => (
                  <option key={id} value={id}>
                    {tr(title)}
                  </option>
                ))}
              </select>
            </AskBrand>
            <textarea
              aria-label={tr('Ask AI')}
              maxLength={4000}
              rows={3}
              value={prompt}
              onChange={(e) => type(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  void run()
                }
              }}
            />
            <div>
              <PromptTools value={prompt} change={type} disabled={busy} />
              <button aria-label={tr('Ask')} disabled={busy || blocked || !prompt.trim()}>
                <ArrowUp />
              </button>
            </div>
          </form>
        </div>
        <aside>
          <h3>{tr('Models')}</h3>
          <button className="opsSuggestion" onClick={() => modal('agent-runtime')}>
            {tr('Agent runtime')}
            <ChevronRight />
          </button>
          <div className="opsModels">
            {providers.map((id) => (
              <button
                disabled={busy}
                aria-pressed={id === provider}
                onClick={() => {
                  pick(id)
                  fail('')
                  show(undefined)
                }}
                key={id}
              >
                {tr(names[id])}
              </button>
            ))}
          </div>
          {provider !== 'local' && (
            <>
              <strong>{remote?.model ?? names[provider]}</strong>
              {blocked ? (
                <p>{tr('Configure the model on the server.')}</p>
              ) : (
                <label>
                  {tr('Gateway access token')}
                  <input
                    ref={token}
                    type="password"
                    autoComplete="off"
                    placeholder={tr('Session only')}
                  />
                </label>
              )}
              <small>
                {tr(
                  topic === 'retail' && stats?.share
                    ? 'Prompt and approved retail totals'
                    : 'Only your prompt and language context are shared.',
                )}
              </small>
            </>
          )}
          <h3>
            <Activity /> DevOps
          </h3>
          {stats ? (
            (['requests', 'errors', 'meanMs'] as const).map((key, i) => (
              <div className="opsMetric" key={key}>
                {tr(['Requests', 'Server errors', 'Mean latency'][i])}
                <b>
                  {stats[key]}
                  {i === 2 ? ' ms' : ''}
                </b>
              </div>
            ))
          ) : (
            <small>{tr(isFetching ? 'Loading' : 'Gateway offline')}</small>
          )}
          <DeploymentStatus />
          <small>
            <ShieldCheck /> {tr('Read only')} · {tr('No external actions')}
          </small>
        </aside>
      </div>
    </Window>
  )
}
