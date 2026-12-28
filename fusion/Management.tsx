import { PromptTools } from './PromptTools'
import { workerNumber } from './worker-intent'
import { useEffect, useState, useRef } from 'react'
import { z } from 'zod'
import {
  ArrowDown,
  ArrowUp,
  BadgeCheck,
  Bot,
  CircleCheck,
  CircleX,
  Cloud,
  Fingerprint,
  LockKeyhole,
  LogIn,
  MessageSquare,
  ShieldCheck,
  UserRound,
} from 'lucide-react'
import { tr, LanguagePicker, phrase } from './locale'
import { Logo } from './ui'

const envelope = z.object({
  mode: z.enum(['dev', 'fusion', 'offline']),
  session: z
    .object({ subject: z.string(), role: z.string(), privilege: z.string(), scope: z.string() })
    .nullable(),
  worker: z.object({ name: z.string(), number: z.string() }).optional(),
  reference: z.string().optional(),
})
type Result = z.infer<typeof envelope>
type Request =
  | { command: 'signin'; profile: string }
  | { command: 'signout' }
  | { command: 'lookup'; number: string }
  | { command: 'session' }
const path = '/api/fusion/team'
// Intentionally synthetic, separate from the delegated backend. Never a fallback for an HTTP failure.
const offlineDemo = {
  south: ['Linh Trần', 'Hồ Chí Minh City', 'Nguyễn Minh Anh', 'Trần Quốc Bảo'],
  north: ['Hà Lê', 'Hà Nội', 'Đỗ Thu Trang', 'Lê Hoàng An'],
}
async function request(input: Request, offline: { current: string }): Promise<Result> {
  if (location.protocol === 'file:' || location.protocol === 'about:') {
    if (input.command === 'signin') offline.current = input.profile
    if (input.command === 'signout') offline.current = ''
    const profile = offline.current,
      details = offlineDemo[profile as keyof typeof offlineDemo]
    const session = details
      ? { subject: details[0], scope: details[1], role: 'Line Manager', privilege: 'Read team workers' }
      : null
    if (input.command !== 'lookup') return { session, mode: 'offline' }
    const index = (profile === 'south' ? ['1001', '1002'] : ['2001', '2002']).indexOf(input.number)
    if (!session || index < 0) throw Error('Access denied')
    return {
      mode: 'offline',
      session,
      worker: { number: input.number, name: details[index + 2] },
      reference: 'HCM · workers · ' + input.number,
    }
  }
  const res = await fetch(
    path,
    input.command === 'session'
      ? { cache: 'no-store' }
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
          cache: 'no-store',
        },
  )
  if (!res.ok) throw Error(res.status === 403 ? 'Access denied' : 'Fusion unavailable')
  return envelope.parse(await res.json())
}

const journey = [
  [LogIn, 'Sign in', 'Fusion IAM · SSO'],
  [Fingerprint, 'Fusion context', 'Role, privilege and HCM scope'],
  [Bot, 'Invoke agent', 'Team Management Agent'],
  [LockKeyhole, 'Validate request', 'One worker number · read only'],
  [Cloud, 'Call requested API', 'GET · workers'],
  [ShieldCheck, 'Fusion authorizes', 'Data security policies'],
  [MessageSquare, 'Authorized response', 'Chat reference'],
] as const

export function Management({
  embedded = false,
  initialNumber = '',
}: {
  embedded?: boolean
  initialNumber?: string
}) {
  const [info, update] = useState<Result>(),
    [error, fail] = useState(''),
    [busy, wait] = useState(false)
  const [profile, choose] = useState('south'),
    [question, type] = useState(''),
    [asked, sent] = useState(''),
    [stage, advance] = useState(0)
  const offline = useRef(''),
    seq = useRef({ revision: 0 }).current
  const pending = useRef(initialNumber)
  const context = info?.session
  const live = info?.mode === 'fusion'
  async function run(body: Request) {
    const rev = ++seq.revision
    wait(true)
    fail('')
    update((current) => current && { mode: current.mode, session: current.session })
    advance(body.command === 'lookup' ? 4 : 0)
    if (body.command === 'signout') pending.current = ''
    if (body.command !== 'lookup') {
      sent('')
      type('')
    }
    try {
      const response = await request(body, offline)
      if (seq.revision !== rev) return
      if (
        body.command === 'lookup' &&
        (!response.session ||
          !response.worker ||
          body.number !== response.worker.number ||
          !context ||
          (['subject', 'role', 'privilege', 'scope'] as const).some(
            (key) => response.session?.[key] !== context[key],
          ))
      )
        throw Error('Access denied')
      if (response.session && pending.current && body.command !== 'lookup') {
        type(pending.current)
        pending.current = ''
      }
      update(response)
      advance(response.worker ? 7 : response.session ? 2 : 0)
      if (body.command === 'signin' || body.command === 'signout') {
        try {
          localStorage.setItem('fusion.session.refresh', String(Date.now()))
        } catch {
          /* memory only */
        }
      }
    } catch (e) {
      if (seq.revision !== rev) return
      const denied = e instanceof Error && e.message === 'Access denied'
      fail(denied ? 'Access denied' : 'Fusion unavailable')
      if (body.command !== 'lookup' || !denied) {
        update(undefined)
        advance(0)
      } else {
        advance(5)
        // A 403 can mean a policy refusal or an expired or rotated session.
        const current = await request({ command: 'session' }, offline).catch(() => undefined)
        if (rev !== seq.revision) return
        update(current)
        if (!current?.session || current.session.subject !== context?.subject) {
          sent('')
          advance(0)
        }
      }
    } finally {
      if (seq.revision === rev) wait(false)
    }
  }
  useEffect(() => {
    const refresh = () => void run({ command: 'session' })
    function sync(e: StorageEvent) {
      if (e.key === 'fusion.session.refresh') refresh()
    }
    function hide() {
      if (document.hidden) {
        seq.revision++
        pending.current = ''
        wait(false)
        update(undefined)
        sent('')
        type('')
        advance(0)
      } else refresh()
    }
    refresh()
    window.addEventListener('storage', sync)
    document.addEventListener('visibilitychange', hide)
    return () => {
      seq.revision++
      window.removeEventListener('storage', sync)
      document.removeEventListener('visibilitychange', hide)
    }
    // Only session refresh is used here, independent of input or current identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (!info?.worker) return
    const timer = setTimeout(() => {
      update((current) => current && { mode: current.mode, session: current.session })
      advance(2)
      sent('')
    }, 60000)
    return () => clearTimeout(timer)
  }, [info])
  const example = context?.scope === 'Hà Nội' ? '2001' : '1001'
  function ask(text: string) {
    if (!context || busy) return
    const id = workerNumber(text)
    type('')
    sent(text)
    if (!id) {
      update({ mode: info!.mode, session: context })
      fail('Enter one worker number.')
      advance(3)
      return
    }
    void run({ command: 'lookup', number: id })
  }
  return (
    <section className={'identityPage ' + (embedded ? '' : 'catalogPage auto')}>
      {!embedded && (
        <div className="catalogTitle">
          <h1>{tr('Team Management Agent')}</h1>
          <LanguagePicker />
        </div>
      )}
      <div className="identityGrid">
        <div className="identityCard">
          <h2>
            <Fingerprint />
            {tr('Fusion context')}
          </h2>
          <small>
            {!info ? 'Fusion IAM' : live ? 'Fusion IAM · SSO' : tr('DEV · Sample identities')}
          </small>
          {context ? (
            <>
              <div className="identityUser">
                <UserRound />
                {context.subject}
              </div>
              <dl>
                {[
                  ['Role', context.role],
                  ['Privilege', context.privilege],
                  ['HCM scope', context.scope],
                ].map(([key, value]) => (
                  <div key={key}>
                    <dt>{tr(key)}</dt>
                    <dd>{tr(value)}</dd>
                  </div>
                ))}
              </dl>
              <button
                className="btn"
                disabled={busy}
                onClick={() => void run({ command: live ? 'session' : 'signout' })}
              >
                {tr(live ? 'Refresh' : 'Sign out')}
              </button>
            </>
          ) : info ? (
            <>
              <label className="field">
                {tr('Demo manager')}
                <select value={profile} onChange={(e) => choose(e.target.value)}>
                  <option value="south">Linh Trần · Hồ Chí Minh</option>
                  <option value="north">Hà Lê · Hà Nội</option>
                </select>
              </label>
              <button
                className="btn primary"
                disabled={busy}
                onClick={() => void run({ command: 'signin', profile })}
              >
                <LogIn />
                {tr('Sign in')} · DEV
              </button>
            </>
          ) : (
            <button disabled={busy} className="btn" onClick={() => void run({ command: 'session' })}>
              {tr('Refresh')}
            </button>
          )}
          <p>
            <ShieldCheck />
            {tr('Fusion controls access. The agent cannot extend your permissions.')}
          </p>
        </div>
        <div className="identityFlow">
          <h2>{tr('Identity propagation')}</h2>
          {journey.map(([Glyph, title, sub], i) => (
            <div key={title} className={stage > i ? 'allowed' : i === stage && error ? 'denied' : ''}>
              <Glyph />
              <span>
                <b>{tr(title)}</b>
                <small>{tr(sub)}</small>
              </span>
              {stage > i ? <CircleCheck /> : error && i === stage ? <CircleX /> : <ArrowDown />}
            </div>
          ))}
        </div>
        <div className="identityCard identityChat">
          <h2>
            <Logo />
            Ask Oracle
          </h2>
          <div className="identityMessages" aria-live="polite">
            {!asked && !error && (
              <p>{tr(context ? 'Enter one worker number.' : 'Sign in to view your team.')}</p>
            )}
            {asked && (
              <div className="userBubble" dir="auto">
                {asked}
              </div>
            )}
            {busy && <p role="status">{tr('Running')}…</p>}
            {error && (
              <p className="refusal" role="alert">
                <LockKeyhole />
                {tr(error)}
              </p>
            )}
            {info?.worker && (
              <div className="workerResult">
                <BadgeCheck />
                <strong>{tr('Authorized response')}</strong>
                <p>
                  {phrase(
                    'Your authorized worker record',
                    'Hồ sơ nhân viên được phép xem',
                    '閲覧が許可された従業員情報',
                    'سجل الموظف المصرّح به',
                  )}
                </p>
                <bdi>{info.worker.name}</bdi>
                <small>
                  {tr('Reference')} · <bdi>{info.reference}</bdi>
                </small>
              </div>
            )}
          </div>
          {context && !live && (
            <div className="chips">
              {[example, example === '1001' ? '2001' : '1001'].map((n) => (
                <button key={n} disabled={busy} onClick={() => ask(n)}>
                  {tr('Worker')} {n}
                </button>
              ))}
            </div>
          )}
          <form
            className="ask cleanPrompt"
            onSubmit={(e) => {
              e.preventDefault()
              ask(question)
            }}
          >
            <Logo />
            <input
              dir="auto"
              maxLength={100}
              disabled={!context || busy}
              value={question}
              onChange={(e) => type(e.target.value)}
              aria-label={tr('Worker number')}
            />
            <PromptTools value={question} change={type} max={100} disabled={busy || !context} />
            <button aria-label={tr('Send')} disabled={!context || busy || !question.trim()}>
              <ArrowUp />
            </button>
          </form>
        </div>
      </div>
    </section>
  )
}
