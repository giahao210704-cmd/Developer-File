import { useRef, useState } from 'react'
import {
  Calculator,
  Check,
  ClipboardCheck,
  Database,
  FileSearch,
  LoaderCircle,
  Plug,
  WifiOff,
} from 'lucide-react'
import { z } from 'zod'
import { tr } from './locale'
import { useStudio } from './store'

const stepSchema = z.object({
  tool: z.string(),
  source: z.string().optional(),
  metric: z.string().optional(),
})
const snapshotSchema = z.object({
  runId: z.string(),
  status: z.enum(['running', 'failed', 'completed', 'approval', 'approved', 'rejected']),
  result: z.unknown().optional(),
  code: z.number().optional(),
  transaction: z.string().optional(),
  review: z
    .object({
      action: z.literal('Review replenishment'),
      target: z.string(),
      quantity: z.number().int().positive(),
      approver: z.literal('COO'),
      allowed: z.boolean(),
    })
    .optional(),
})
type Snapshot = z.infer<typeof snapshotSchema>
type Progress = { text?: string; step?: z.infer<typeof stepSchema>; reconnecting?: boolean }
export type Ticket = { id: string; session: string }
export type RunReceipt = { ticket: Ticket; snapshot: Snapshot }

function uuid() {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  return Array.from(
    bytes,
    (v, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + v.toString(16).padStart(2, '0'),
  ).join('')
}
class Rejected extends Error {
  constructor(public code: number) {
    super('Run failed')
  }
}
function headers(ticket: Ticket, token: string) {
  return {
    'Content-Type': 'application/json',
    'X-Studio-Session': ticket.session,
    ...(token ? { Authorization: 'Bearer ' + token } : {}),
  }
}
function validate(raw: unknown, ticket: Ticket) {
  const snapshot = snapshotSchema.parse(raw)
  if (snapshot.runId !== ticket.id) throw new Rejected(409)
  if (snapshot.status === 'failed') throw new Rejected(snapshot.code ?? 502)
  return snapshot
}
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
async function status(ticket: Ticket, token: string, signal: AbortSignal) {
  for (let i = 0; i < 9; i++) {
    await delay(Math.min(300 * 2 ** i, 2700))
    signal.throwIfAborted()
    try {
      const response = await fetch('/v1/runs/' + ticket.id, {
        headers: headers(ticket, token),
        cache: 'no-store',
        signal: AbortSignal.any([signal, AbortSignal.timeout(5500)]),
      })
      if (response.status === 401 || response.status === 403) throw new Rejected(response.status)
      if (!response.ok) continue
      const snapshot = validate(await response.json(), ticket)
      if (snapshot.status !== 'running') return snapshot
    } catch (e) {
      if (e instanceof Rejected || signal.aborted) throw e
    }
  }
  throw Error('Status unavailable')
}

async function readStream(response: Response, ticket: Ticket, update: (e: Progress) => void) {
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = '',
    text = '',
    timer: number | undefined
  const flush = () => {
    timer = undefined
    update({ text })
  }
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) throw Error('Stream disconnected')
      buffer += value
      const frames = buffer.split(/\r?\n\r?\n/)
      buffer = frames.pop()!
      for (const frame of frames) {
        if (!frame.startsWith('data:')) continue
        const event = JSON.parse(frame.slice(5))
        if (event.runId !== ticket.id) throw new Rejected(409)
        if (event.type === 'snapshot') {
          const snapshot = validate(event.snapshot, ticket)
          // Local rules deliver verified facts in one frame. Reveal the short
          // recommendation in the same cadence as provider deltas.
          const response = z
            .object({ model: z.literal('local-policy'), evidence: z.object({ advice: z.string() }) })
            .safeParse(snapshot.result)
          if (
            !text &&
            response.success &&
            !window.matchMedia('(prefers-reduced-motion: reduce)').matches
          ) {
            const characters = Array.from(response.data.evidence.advice)
            const chunk = Math.max(5, Math.ceil(characters.length / 9))
            for (let i = chunk; i < characters.length; i += chunk) {
              update({ text: characters.slice(0, i).join('') })
              await delay(45)
            }
          }
          return snapshot
        }
        if (event.type === 'step') {
          clearTimeout(timer)
          timer = undefined
          text = ''
          update({ step: stepSchema.parse(event.step) })
        }
        if (event.type === 'delta' && typeof event.text === 'string' && event.text) {
          const first = !text
          text += event.text
          if (first) flush()
          else if (timer === undefined) timer = window.setTimeout(flush, 45)
        }
      }
    }
  } finally {
    clearTimeout(timer)
    void reader.cancel().catch(() => {})
  }
}

export function useRunEvents() {
  const session = useRef('')
  const unresolved = useRef<Ticket | null>(null)
  const [progress, update] = useState<Progress>({})

  const [unconfirmed, flag] = useState(false)
  function reset() {
    unresolved.current = null
    flag(false)
    update({})
  }
  async function request(url: string, body: string, token: string, signal: AbortSignal) {
    session.current ||= uuid()
    const ticket = unresolved.current ?? { id: uuid(), session: session.current }
    const resume = async () => {
      update({ reconnecting: true })
      return status(ticket, token, signal)
    }
    update({})
    try {
      let snapshot: Snapshot
      if (unresolved.current) snapshot = await resume()
      else {
        try {
          const response = await fetch(url, {
            method: 'POST',
            headers: {
              ...headers(ticket, token),
              Accept: 'text/event-stream',
              'X-Studio-Run-Id': ticket.id,
            },
            body,
            signal,
          })
          if (!response.ok) throw new Rejected(response.status)
          if (!response.headers.get('content-type')?.includes('text/event-stream'))
            return { result: await response.json(), receipt: undefined }
          snapshot = await readStream(response, ticket, update)
        } catch (e) {
          if (e instanceof Rejected || signal.aborted) throw e
          snapshot = await resume()
        }
        if (snapshot.status === 'running') snapshot = await resume()
      }
      signal.throwIfAborted()
      unresolved.current = null
      flag(false)
      return { result: snapshot.result, receipt: { snapshot, ticket } }
    } catch (e) {
      if (e instanceof Rejected) {
        unresolved.current = null
        flag(false)
        throw Error(
          (
            {
              400: 'Invalid request',
              401: 'Access denied',
              403: 'Access restricted',
              404: 'Conversation expired. Start a new chat.',
              409: 'Refresh the workspace',
              429: 'Rate limit',
              503: 'Gateway offline',
            } as Record<number, string>
          )[e.code] ?? 'No verified model response',
        )
      }
      if (!signal.aborted) {
        unresolved.current = ticket
        flag(true)
      }
      throw Error('Status unavailable')
    } finally {
      update({})
    }
  }
  return { request, progress, reset, unconfirmed }
}

export function RunProgress({ progress }: { progress: Progress }) {
  if (progress.reconnecting)
    return (
      <div className="runStep" role="status">
        <WifiOff />
        {tr('Reconnecting')}
      </div>
    )
  if (progress.text) return <p className="partialReply">{progress.text}</p>
  const step = progress.step
  const [Icon, label] =
    step?.tool === 'retail_metrics'
      ? ([Database, step.metric === 'inventory' ? 'Checking inventory' : 'Reading retail data'] as const)
      : step?.tool === 'calculate'
        ? ([Calculator, 'Calculating'] as const)
        : step?.tool === 'file_search'
          ? ([FileSearch, 'Searching document'] as const)
          : step?.tool === 'mcp'
            ? ([Plug, 'Calling approved tool'] as const)
            : ([LoaderCircle, 'Preparing an answer'] as const)
  return (
    <div role="status" className="runStep">
      <Icon className={Icon === LoaderCircle ? 'opsWorking' : ''} />
      {tr(label)}
      {step?.source && ' ' + tr(step.source)}
    </div>
  )
}

export function DecisionCard({ receipt, access }: { receipt: RunReceipt; access: () => string }) {
  const role = useStudio((s) => s.role)
  const { ticket } = receipt
  const [view, show] = useState(receipt.snapshot)
  const [pending, pause] = useState(false)
  const [message, say] = useState('')
  const [unknown, mark] = useState(false)
  const busy = useRef(false)
  const review = view.review
  if (!review) return null
  async function decide(decision?: 'approve' | 'reject') {
    if (busy.current) return
    busy.current = true
    pause(true)
    say('')
    const token = access()
    try {
      let next: Snapshot | undefined
      if (decision) {
        try {
          const res = await fetch('/v1/runs/' + ticket.id + '/decision', {
            method: 'POST',
            headers: headers(ticket, token),
            signal: AbortSignal.timeout(8000),
            body: JSON.stringify({ decision }),
          })
          if (res.ok) next = validate(await res.json(), ticket)
          if (res.status === 403) {
            say('Access denied')
            mark(true)
            return
          }
        } catch {
          /* An uncertain decision is reconciled by GET only. */
        }
      }
      if (!next) {
        say('Reconnecting')
        next = await status(ticket, token, new AbortController().signal)
      }
      if (!next.review || (next.status !== 'approval' && !next.transaction)) throw Error()
      show(next)
      say('')
      mark(false)
    } catch {
      say('Status unavailable')
      mark(true)
    } finally {
      busy.current = false
      pause(false)
    }
  }
  return (
    <section className="decisionCard" aria-label={tr('Human approval')}>
      <strong>
        <ClipboardCheck />
        {tr(review.action)}
      </strong>
      <dl>
        <dt>{tr('Scope')}</dt>
        <dd>{tr(review.target)}</dd>
        <dt>{tr('Quantity')}</dt>
        <dd>{review.quantity} SKU</dd>
        <dt>{tr('Approver')}</dt>
        <dd>{review.approver}</dd>
      </dl>
      {view.status === 'approval' ? (
        <>
          <p>{tr('Records the review only. No stock will move.')}</p>
          {review.allowed && role === review.approver && !unknown && (
            <div className="decisionButtons">
              <button
                type="button"
                className="btn primary"
                disabled={pending}
                onClick={() => void decide('approve')}
              >
                {tr('Approve')}
              </button>
              <button
                type="button"
                className="btn"
                disabled={pending}
                onClick={() => void decide('reject')}
              >
                {tr('Reject')}
              </button>
            </div>
          )}
          {unknown && (
            <button className="btn" disabled={pending} onClick={() => void decide()}>
              {tr('Check status')}
            </button>
          )}
          {message && <p role="status">{tr(message)}</p>}
        </>
      ) : (
        <p role="status" className="decisionResult">
          <Check /> {tr(view.status === 'approved' ? 'Approved' : 'Rejected')}
          <br />
          {tr('Transaction ID')} <code dir="ltr">{view.transaction}</code>
        </p>
      )}
    </section>
  )
}
