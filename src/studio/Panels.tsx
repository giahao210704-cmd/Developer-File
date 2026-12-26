import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowUp,
  ArrowUpRight,
  Bell,
  ChevronRight,
  CircleCheck,
  History,
  MessagesSquare,
  Mic,
  Paperclip,
  Play,
  Plus,
  Send,
  Sparkles,
  SquarePen,
  X,
} from 'lucide-react'
import {
  agents,
  kinds,
  presets,
  type ChatLine,
  type Kind,
  type Project,
  type StudioApp,
  type Action,
  type Template,
} from './catalog'
import { formatIcons } from './Editors'
import { offline, priorities, type defaults } from './runtime'
import { Wave } from './AgentDashboardTiles'

export function Modal({
  title,
  close,
  children,
  wide = false,
}: {
  title: string
  close: () => void
  children: ReactNode
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      className={wide ? 'large' : ''}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialogBody">
        <div className="row">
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
export function Mark() {
  return (
    <span className="mark">
      <Sparkles />
    </span>
  )
}
type Recognizer = {
  start: () => void
  stop: () => void
  onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void
  onerror: () => void
  onend: () => void
}
export function Composer({
  send,
  pending,
  notice,
  placeholder = 'Ask Oracle…',
}: {
  send: (s: string) => void
  pending: boolean
  notice: (s: string) => void
  placeholder?: string
}) {
  const [text, input] = useState('')
  const [mic, listen] = useState<Recognizer>()
  const file = useRef<HTMLInputElement>(null)
  function voice() {
    if (mic) {
      mic.stop()
      listen(undefined)
      return
    }
    const w = window as Window & {
      SpeechRecognition?: new () => Recognizer
      webkitSpeechRecognition?: new () => Recognizer
    }
    const Voice = w.SpeechRecognition || w.webkitSpeechRecognition
    if (!Voice) {
      notice('Voice input requires a browser with speech recognition and microphone access.')
      return
    }
    const m = new Voice()
    m.onresult = (e) => input((s) => s + ' ' + e.results[0][0].transcript)
    m.onerror = () => notice('Voice unavailable. Check microphone access or type your request.')
    m.onend = () => listen(undefined)
    try {
      m.start()
      listen(m)
    } catch {
      notice('Microphone unavailable.')
    }
  }
  useEffect(() => () => mic?.stop(), [mic])
  function submit() {
    if (!pending && text.trim()) {
      send(text.trim())
      input('')
    }
  }
  return (
    <div className="composer">
      <textarea
        rows={2}
        maxLength={5000}
        placeholder={mic ? 'Listening…' : placeholder}
        value={text}
        onChange={(e) => input(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            submit()
          }
        }}
      />
      <div className="row">
        <input
          hidden
          ref={file}
          type="file"
          accept=".txt,.md,.csv,.json"
          onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            if (f.size > 5000 || f.size + text.length > 5000) {
              notice('The prompt and file must fit within 5,000 characters.')
              return
            }
            input(text + '\n' + (await f.text()))
          }}
        />
        <button className="icon" title="Insert text file" onClick={() => file.current?.click()}>
          <Paperclip />
        </button>
        <div className="row">
          <button
            className={'icon ' + (mic ? 'negative' : '')}
            title={mic ? 'Stop listening' : 'Voice input'}
            onClick={voice}
          >
            <Mic />
          </button>
          <button
            className="send"
            aria-label="Send prompt"
            disabled={pending || !text.trim()}
            onClick={submit}
          >
            <ArrowUp />
          </button>
        </div>
      </div>
    </div>
  )
}
export function Chat({
  chat,
  send,
  pending,
  notice,
  open,
  focus,
  model,
}: {
  chat: ChatLine[]
  send: (s: string) => void
  pending: boolean
  notice: (s: string) => void
  open: (s: string) => void
  focus: (k: Kind) => void
  model: boolean
}) {
  const bottom = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (chat.length > 2 || pending) bottom.current?.scrollIntoView({ block: 'nearest' })
  }, [chat, pending])
  return (
    <aside className="chat">
      <header>
        <Mark />
        <h2>Ask Oracle</h2>
        <button className="icon" disabled={pending} title="App history" onClick={() => open('history')}>
          <History />
        </button>
        <button className="icon" disabled={pending} title="New application" onClick={() => open('new')}>
          <SquarePen />
        </button>
      </header>
      <div className="thread">
        {chat.map((line, i) =>
          line.from === 'me' ? (
            <div key={i} className="bubble">
              {line.text}
            </div>
          ) : (
            <div key={i} className="answer">
              <div className="byline">
                <Mark />
                Ask Oracle
              </div>
              <p>{line.text}</p>
              {!!line.linked?.length && (
                <div className="agentList">
                  {line.linked.map((k) => {
                    const { name, icon: Icon, tone } = agents[k]
                    return (
                      <button key={k} className={tone} onClick={() => focus(k)}>
                        <span className="tileicon">
                          <Icon />
                        </span>
                        {name}
                        <CircleCheck />
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          ),
        )}
        {pending ? (
          <div className="generating">
            <Sparkles />
            Generating content…
          </div>
        ) : (
          <div className="suggest">
            <button onClick={() => send('What are the key risks?')}>
              What are the key risks?
              <ArrowUpRight />
            </button>
            <button onClick={() => open('add')}>
              <Plus />
              Add another agent
            </button>
          </div>
        )}
        <div ref={bottom} />
      </div>
      <div className="composeBox">
        <Composer send={send} pending={pending} notice={notice} placeholder="Describe what to build…" />
        <button className="model" onClick={() => open('architecture')}>
          <span className={model ? 'online' : ''} /> GPT-OSS-120B{' '}
          <span>{model ? 'Configured' : 'Template mode'}</span>
          <ChevronRight />
        </button>
      </div>
    </aside>
  )
}
export function NewApp({
  create,
  notice,
}: {
  create: (n: number, s?: string) => void
  notice: (s: string) => void
}) {
  return (
    <>
      <div className="hero">
        <Wave />
        <h1>
          Let’s build
          <br />
          agentic apps together
        </h1>
      </div>
      <Composer
        send={(s) => create(-1, s)}
        notice={notice}
        pending={false}
        placeholder="What would you like to build?"
      />
      <div className="row">
        <h3>Start from a template</h3>
        <button className="link" onClick={() => create(-1)}>
          Start from scratch
        </button>
      </div>
      <div className="presets">
        {presets.map((p, i) => {
          const agent = agents[p.kinds[0]]
          return (
            <button key={p.name} className={agent.tone} onClick={() => create(i)}>
              <span className="tileicon">
                <agent.icon />
              </span>
              {p.name}
            </button>
          )
        })}
      </div>
    </>
  )
}
export function Catalog({ add, summary }: { add: (kind: Kind | 'summary') => void; summary: boolean }) {
  const [filter, search] = useState('')
  return (
    <>
      <input
        placeholder="Find an agent or module…"
        value={filter}
        onChange={(e) => search(e.target.value)}
      />
      <div className="chips">
        {['CX', 'ERP', 'HCM', 'SCM', 'Industry', 'OCI'].map((s) => (
          <button key={s} aria-pressed={filter === s} onClick={() => search(filter === s ? '' : s)}>
            {s}
          </button>
        ))}
      </div>
      <div className="agentList">
        {!summary && !filter && (
          <button onClick={() => add('summary')}>
            <Sparkles />
            Summary
          </button>
        )}
        {kinds
          .filter((k) =>
            (agents[k].name + ' ' + agents[k].module).toLowerCase().includes(filter.toLowerCase()),
          )
          .map((k) => {
            const a = agents[k]
            return (
              <button className={a.tone} key={k} onClick={() => add(k)}>
                <span className="tileicon">
                  <a.icon />
                </span>
                {a.name}
                <small>{a.module}</small>
                <Plus />
              </button>
            )
          })}
      </div>
    </>
  )
}
export function Architecture({ config }: { config: typeof defaults }) {
  return (
    <>
      <div className="layers">
        {[
          ['AI Agent Studio', 'AI Assistant → AI Agent → Workflow Agent → Agentic Application'],
          ['Fusion Applications', 'CX · ERP · HCM · SCM'],
          ['Industry & Data Intelligence', 'Industry Operations · Data Intelligence'],
          ['Oracle Cloud Infrastructure', 'AI Database · AI Vector Search · AI Data Platform · Compute'],
        ].map(([l, v]) => (
          <div key={l}>
            <strong>{l}</strong>
            <p>{v}</p>
          </div>
        ))}
      </div>
      <h3>Server connections</h3>
      {Object.entries({
        'GPT-OSS-120B': config.model,
        'Fusion metrics': config.live,
        'Vector context': config.vector,
        Sentry: config.telemetry,
      }).map(([name, on]) => (
        <div key={name} className="row">
          {name}
          <span className={on ? 'good' : 'sub'}>{on ? 'Configured' : 'Not configured'}</span>
        </div>
      ))}
      <small>
        Template mode uses local rules and sample metrics. Configured inference sends prompts and metrics
        to the server-side endpoint.
      </small>
      {!offline && (
        <div className="row">
          {[
            ['/allocation/', 'Smart Allocation'],
            ['/builder/', 'Workflow Builder'],
            ['/hcm/', 'HCM'],
          ].map(([href, label]) => (
            <a className="link" key={href} href={href}>
              {label}
              <ArrowUpRight />
            </a>
          ))}
        </div>
      )}
    </>
  )
}
export type Priority = ReturnType<typeof priorities>[number]
export function RightPanel({
  app,
  items,
  review,
  decisions,
  draft,
  run,
}: {
  app: StudioApp
  items: Priority[]
  review: (p: Priority) => void
  decisions: Project['decisions']
  draft: (t: Template) => void
  run: (a: Action) => void
}) {
  return (
    <aside className="reviewPanel">
      {app.showPriority && (
        <section>
          <header>
            <Bell />
            <h2>Priority Actions</h2>
            <span className="count">{items.filter((i) => !decisions[i.id]).length}</span>
          </header>
          {items.map((i) => (
            <button key={i.id} className="priority" onClick={() => review(i)}>
              <span className={'badge ' + (decisions[i.id] ? 'good' : i.risk ? 'risk' : '')}>
                {decisions[i.id] || (i.risk ? 'Critical' : 'Pending')}
              </span>
              <b>{i.risk ? i.title : i.action}</b>
              <small>{i.value}</small>
              <span className="link">
                Review <ChevronRight />
              </span>
            </button>
          ))}
          {!items.length && <p>No actions to review.</p>}
        </section>
      )}
      {app.showComms && (
        <section>
          <header>
            <MessagesSquare />
            <h2>Communications</h2>
          </header>
          {app.templates.map((t) => {
            const Icon = formatIcons[t.format]
            return (
              <button className="comm" key={t.id} onClick={() => draft(t)}>
                <Icon />
                <span>
                  {t.name}
                  <small>{t.format} · Draft</small>
                </span>
                <Send />
              </button>
            )
          })}
          {!app.templates.length && <p>No templates configured.</p>}
        </section>
      )}
      {!!app.actions.length && (
        <section>
          <header>
            <Play />
            <h2>Actions</h2>
          </header>
          {app.actions.map((a) => (
            <button key={a.id} className="comm" onClick={() => run(a)}>
              <Play />
              {a.name}
            </button>
          ))}
        </section>
      )}
    </aside>
  )
}
