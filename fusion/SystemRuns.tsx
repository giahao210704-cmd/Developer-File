import { fieldLabel } from './RecordChange'
import { changeSchema } from './areaData'
import { useEffect, useState } from 'react'
import { z } from 'zod'
import { ChevronRight, ShieldCheck } from 'lucide-react'
import { businessRoutes, businessTitles, offline, t } from './business'
import { pillar, reviewNames } from './systemLink'
import { go, useStudio, activate } from './store'
import { stamp, type Screen } from './schema'
import { tr } from './locale'
import fixture from '../data/pillars.json'

const historySchema = z.object({
  storage: z.string(),
  canApprove: z.boolean(),
  canStart: z.boolean(),
  runs: z.array(
    z.object({
      domain: z.enum(businessRoutes),
      site: z.number().int().nonnegative(),
      status: z.enum(['read', 'calculate', 'waiting', 'approved', 'rejected']),
      history: z.array(z.tuple([z.string(), z.number()])).min(1),
      recordId: z.string(),
      readOnly: z.boolean().optional(),
      runId: z.string().regex(/^[a-f0-9]{32}$/),
      appId: z.string().optional(),
      version: z.number().optional(),
      quantity: z.number().optional(),
      changeField: changeSchema.shape.field.optional(),
      transactionId: z.string().optional(),
    }),
  ),
})
type History = z.infer<typeof historySchema>
function resume(r: History['runs'][number]) {
  const project = useStudio
    .getState()
    .projects.find((p) => p.draft.business === r.domain && p.draft.id === r.appId)
  if (project && project.draft.id !== useStudio.getState().active) activate(project.draft)
  const key = 'business.' + r.domain + '.' + r.site
  if (r.domain === 'scm') sessionStorage.setItem('scm.warehouse', String(r.site))
  sessionStorage.setItem(key + 'record', JSON.stringify(r.recordId))
  const active = useStudio.getState()
  const selected =
    active.app.business === r.domain
      ? active.app
      : active.projects.find((p) => p.draft.business === r.domain)?.draft
  sessionStorage.setItem(key + (selected ? '.' + selected.id : '') + '.runId', r.runId)
  sessionStorage.setItem(key + '.reopen', '1')
  go(r.domain)
}
export function SystemRuns({
  screen,
  query = '',
  revision = 0,
}: {
  screen: Screen
  query?: string
  revision?: number
}) {
  const d = useStudio((s) => s.app.business)
  const [result, set] = useState<History>()
  const [error, fail] = useState(false)
  const [retry, again] = useState(0)
  const enabled = !offline() && (!!d || screen === 'approvals' || screen === 'monitor')
  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    const signal = controller.signal
    async function load() {
      try {
        const res = await fetch(
          '/api/fusion/applications?business=' +
            (screen === 'approvals' || screen === 'monitor' ? 'all' : d),
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ command: 'history', queue: screen === 'approvals' }),
            signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
          },
        )
        if (!res.ok) throw Error()
        const next = historySchema.parse(await res.json())
        if (!signal.aborted) {
          set(next)
          fail(false)
        }
      } catch {
        if (!signal.aborted) {
          set(undefined)
          fail(true)
        }
      }
    }
    void load()
    return () => controller.abort()
  }, [revision, retry, enabled, d, screen])
  if (!enabled) return null
  if (error)
    return (
      <button className="btn" onClick={() => again((i) => i + 1)}>
        {tr('Retry')} · Fusion Business Systems
      </button>
    )
  if (!result) return null
  const scope = d ? pillar[d] : 'Fusion'
  const gate = screen !== 'approvals' && screen !== 'monitor'
  if (gate && d) {
    if (
      query &&
      !('fusion ' + scope + ' ' + result.storage + ' ' + businessTitles[d])
        .toLowerCase()
        .includes(query.toLowerCase())
    )
      return null
    return (
      <div className="systemAccess">
        <ShieldCheck />
        <strong>{scope}</strong>
        <span>
          {screen === 'connectors'
            ? businessTitles[d] + ' · ' + result.storage.toUpperCase()
            : t('Current session', 'Phiên hiện tại')}
        </span>
        <small>
          {t('Run', 'Chạy')} · {tr(result.canStart ? 'Allowed' : 'View only')}
        </small>
        <small>
          {tr('Approve')} · {tr(result.canApprove ? 'Allowed' : 'View only')}
        </small>
        <button onClick={() => go(d)}>
          {tr('Workspace')} <ChevronRight />
        </button>
      </div>
    )
  }
  const list = result.runs.filter((r) => {
    const terms = [
      pillar[r.domain],
      r.recordId,
      r.runId,
      r.status,
      r.transactionId,
      reviewNames[r.domain],
      r.domain === 'scm' ? fixture.sites[r.site]?.name : '',
    ]
    return (
      (screen !== 'approvals' || r.status === 'waiting') &&
      terms.join(' ').toLowerCase().includes(query.trim().toLowerCase())
    )
  })
  if (!list.length) return null
  return (
    <section className="systemRuns">
      <h2>
        {tr('Oracle Fusion Business Systems')} ({list.length})
      </h2>
      {list.map((r) => (
        <button disabled={r.readOnly} key={r.runId} data-run-id={r.runId} onClick={() => resume(r)}>
          <strong>{pillar[r.domain]}</strong>
          <span>
            {r.changeField ? fieldLabel(r.changeField) : tr(reviewNames[r.domain])} · {r.recordId}
            <small>
              {r.domain === 'scm' ? fixture.sites[r.site]?.name + ' · ' : ''}
              {r.quantity !== undefined ? t('Quantity', 'Số lượng') + ' ' + r.quantity + ' · ' : ''}
              {r.version ? 'v' + r.version : tr('Draft')}
            </small>
          </span>
          <span>
            {r.status === 'waiting' ? t('Await approval', 'Chờ duyệt') : tr(r.status)}
            <small>{r.transactionId || r.runId.slice(0, 12)}</small>
          </span>
          <small>{stamp(r.history.at(-1)![1] * 1000)}</small>
          <ChevronRight />
        </button>
      ))}
    </section>
  )
}
