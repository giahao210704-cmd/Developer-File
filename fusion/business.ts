import { changeSchema, type RecordChange } from './areaData'
import { areas, layerMap, offlineLayers, patternSchema, analysisSchema } from './areaData'
import type { App } from './schema'
import { useEffect, useState, useRef } from 'react'
import { z } from 'zod'
import { useQuery } from '@tanstack/react-query'
import fixture from '../data/pillars.json'
import { locale, tr } from './locale'
export const departments = ['Operations', 'Engineering', 'Sales', 'Finance']
export const businessRoutes = ['erp', 'scm', 'talent', 'cx'] as const
export type Domain = (typeof businessRoutes)[number]
export const isBusiness = (s: string): s is Domain => businessRoutes.some((d) => s === d)
export const businessTitles = {
  erp: 'Cost Accounting Close Workspace',
  scm: 'Kanban Administration Workspace',
  talent: 'FY 25 Talent Review Meeting',
  cx: 'Sales Pipeline - Sales Review',
}
export const businessAreas = Object.fromEntries(
  businessRoutes.map((d) => [d, areas(d).map((a) => a.title[0])]),
) as Record<Domain, string[]>
export function t(en: string, vi: string) {
  return locale() === 'vi-VN' ? vi : tr(en)
}
export const id = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) => v.toString(16).padStart(2, '0')).join('')
export const importData = z
  .object({
    widgetId: z.string(),
    recordId: z.string(),
    site: z.number().int(),
    unit: z.string(),
    sourceRevision: z.number().int().nonnegative(),
    stateRevision: z.number().int().nonnegative(),
    points: z
      .array(
        z
          .object({
            label: z.string(),
            value: z.number().finite(),
            baseline: z.number().finite().optional(),
            detail: z.string().optional(),
            status: z.enum(['alert', 'pending', 'ok']).optional(),
            target: z.string().optional(),
          })
          .strict(),
      )
      .min(1)
      .max(24),
  })
  .strict()
export type ImportData = z.infer<typeof importData>
const proposal = z.object({
  importData: importData.optional(),
  kind: z.enum(['post', 'requisition', 'talentReview', 'followUp', 'edit', 'import']),
  ...changeSchema.partial().shape,
  memberships: z.array(z.string()).optional(),
  groups: z.array(z.number()).optional(),
  assignee: z.string().optional(),
  amount: z.number().optional(),
  stage: z.string().optional(),
  ordered: z.number().optional(),
  processed: z.number().optional(),
})
const item = z.object({
  department: z.string().optional(),
  shift: z.string().optional(),
  discount: z.number().optional(),
  contractMonths: z.number().optional(),
  transactionId: z.string().optional(),
  runId: z.string().optional(),
  ordered: z.number().optional(),
  processed: z.number().optional(),
  memberships: z.array(z.string()).optional(),
  assignee: z.string().optional(),
  followUp: z.string().optional(),
  id: z.string(),
  name: z.string(),
  vi: z.string().optional(),
  stock: z.number().optional(),
  quantity: z.number().optional(),
  target: z.number().optional(),
  supplier: z.string().optional(),
  days: z.number().optional(),
  count: z.number().optional(),
  step: z.string().optional(),
  task: z.string().optional(),
  amount: z.number().optional(),
  probability: z.number().optional(),
})
export type RecordItem = z.infer<typeof item>
export const label = (r: RecordItem) => t(r.name, r.vi || r.name)
export const runSchema = z.object({
  proposal: proposal.optional(),
  pattern: patternSchema.optional(),
  analysis: analysisSchema.optional(),
  canReview: z.boolean().optional(),
  approvalExpiresAt: z.number().int().optional(),
  runId: z.string(),
  domain: z.enum(businessRoutes),
  site: z.number().int().nonnegative(),
  appId: z.string().optional(),
  sectionId: z.string().optional(),
  version: z.number().optional(),
  status: z.enum(['read', 'calculate', 'waiting', 'approved', 'rejected']),
  revision: z.number(),
  patternId: z.literal('business.approval'),
  record: item,
  transactionId: z.string().optional(),
  quantity: z.number().optional(),
  history: z.array(z.tuple([z.string(), z.number()])),
  approver: z.string(),
})
export type Run = z.infer<typeof runSchema>
const projection = z.object({
  stateRevision: z.number().int().nonnegative(),
  domain: z.enum(businessRoutes),
  recordId: z.string(),
  site: z.number().int(),
  buffer: z.number().int(),
  blocks: z.object({
    ask: z.object({ patternId: z.literal('business.answer'), records: z.array(item).min(1) }),
    summary: z.object({
      patternId: z.literal('business.summary'),
      total: z.number(),
      count: z.number().int(),
      unit: z.string(),
    }),
    sections: z.object({ patternId: z.literal('business.section'), agent: z.string(), record: item }),
    widgets: z.object({
      patternId: z.string(),
      series: z.array(z.object({ id: z.string(), value: z.number() })),
    }),
    actions: z.object({
      patternId: z.literal('business.approval'),
      workflow: z.string(),
      steps: z.array(z.string()),
      canStart: z.boolean(),
      canApprove: z.boolean(),
    }),
    communications: z.object({
      patternId: z.literal('business.draft'),
      record: item,
      value: z.number(),
      delivery: z.literal('review'),
    }),
  }),
})
const localized = z.tuple([z.string(), z.string()])
const priorities = z.object({
  rule: z.object({
    domain: localized,
    context: localized,
    reason: localized,
    action: localized,
    agents: z.array(z.string()),
    topicId: z.string(),
  }),
  items: z.array(
    z.object({
      recordId: z.string(),
      level: z.enum(['now', 'next', 'watch']),
      facts: localized,
      link: localized,
      recipient: localized,
      message: localized,
    }),
  ),
})
export type PriorityQueue = z.infer<typeof priorities>
function offlineQueue(d: Domain, site: number) {
  if (!offline()) return
  const tag = document.getElementById('priority-samples')
  if (tag) return priorities.parse(JSON.parse(tag.textContent || '{}')[d + '.' + site])
}
const schema = z.object({
  priority: priorities.optional(),
  stateRevision: z.number().int().nonnegative(),
  dismissed: z.array(z.string()).default([]),
  talent: z
    .object({
      grids: z.record(z.string(), z.array(z.number().int().min(0).max(9))),
      plans: z.record(z.string(), z.array(z.string())),
    })
    .optional(),
  records: z.array(item),
  patternId: z.string(),
  canApprove: z.boolean(),
  canStart: z.boolean(),
  layers: layerMap.optional(),
  canDesign: z.boolean().optional(),
  canImport: z.boolean().optional(),
  canEdit: z.boolean().optional(),
  models: z
    .array(
      z.object({
        name: z.string(),
        topicId: z.string(),
        example: z.string(),
        prompt: z.array(z.string()),
      }),
    )
    .optional(),
  scopeKey: z.string().optional(),
})
type BusinessSnapshot = z.infer<typeof schema>
export type TalentChange = { people: string[] } & (
  | { command: 'place'; tab: number; group: number }
  | { command: 'assignPlan' | 'createPlan'; name: string }
)
const current = new Map<string, BusinessSnapshot>()
function remember(d: Domain, site: number, raw: unknown) {
  const data = schema.parse(raw)
  if (data.patternId !== d + '.records' || !data.records.length) throw Error('Invalid business data')
  current.set(d + '.' + site, data)
  return data
}
export function currentLayers(d: Domain, site: number) {
  return current.get(d + '.' + site)?.layers ?? offlineLayers(d, site)
}
export async function loadSnapshot(d: Domain, site: number, signal: AbortSignal) {
  const response = await fetch('/api/fusion/applications?business=' + d, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ command: 'load', site }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    cache: 'no-store',
  })
  if (!response.ok) throw Error(String(response.status))
  return remember(d, site, await response.json())
}
export const offline = () => !location.protocol.startsWith('http')
export function rows(d: Domain, site: number): RecordItem[] {
  const cached = current.get(d + '.' + site)
  if (cached) return cached.records
  if (d === 'erp') return fixture.exceptions
  if (d === 'scm')
    return fixture.products.map((r, i) => {
      const { targets, stock } = fixture.sites[site]
      return { ...r, target: targets[i], stock: stock[i], quantity: Math.max(0, targets[i] - stock[i]) }
    })
  if (d === 'talent')
    return fixture.people.map((name, i) => ({
      id: String(i),
      name,
      department: departments[i % 4],
      shift: ['Morning', 'Afternoon', 'Night'][Math.floor(i / 4) % 3],
    }))
  return fixture.pipeline.map((d, i) => ({
    id: String(i),
    name: String(d[0]),
    amount: Number(d[5]),
    probability: Number(d[7]),
    discount: 0,
    contractMonths: 12,
  }))
}
export function useSaved<T>(key: string, initial: T) {
  const [v, set] = useState<T>(() => {
    try {
      const raw = sessionStorage.getItem(key)
      return raw ? JSON.parse(raw) : initial
    } catch {
      return initial
    }
  })
  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify(v))
    } catch {
      /* private storage */
    }
  }, [key, v])
  return [v, set] as const
}

const eventSchema = z
  .object({
    version: z.literal(1),
    domain: z.enum(businessRoutes),
    site: z.number().int().nonnegative(),
    reason: z.enum(['snapshot', 'replay', 'reset', 'current', 'update']),
  })
  .strict()
type Subscription = {
  consumers: Set<() => void>
  dispose: () => void
}
const subscriptions = new Map<string, Subscription>()
function createFeed(domain: Domain, site: number): Subscription {
  let events: EventSource | undefined
  const consumers = new Set<() => void>()
  let checked = Date.now()
  function update() {
    checked = Date.now()
    for (const refresh of consumers) refresh()
  }
  function connect() {
    events?.close()
    if (document.hidden) return
    if (typeof EventSource === 'undefined') {
      update()
      return
    }
    const source = new EventSource(
      '/api/fusion/applications?business=' + domain + '&watch=1&site=' + site,
    )
    events = source
    let last = ''
    source.addEventListener('refresh', (e: MessageEvent<string>) => {
      if (
        events !== source ||
        document.hidden ||
        !/^[a-f0-9]{24}\.(0|[a-f0-9]{32})$/.test(e.lastEventId)
      )
        return
      try {
        const payload = eventSchema.parse(JSON.parse(e.data))
        if (payload.domain !== domain || payload.site !== site) return
        if (payload.reason === 'update' && last === e.lastEventId) return
        last = e.lastEventId
        update()
      } catch {
        // A malformed notification never supplies state. Periodic reads still reconcile.
      }
    })
  }
  connect()
  const timer = window.setInterval(() => {
    if (!document.hidden && (events?.readyState !== 1 || Date.now() - checked >= 15000)) update()
  }, 3000)
  document.addEventListener('visibilitychange', connect)
  return {
    consumers,
    dispose: () => {
      events?.close()
      events = undefined
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', connect)
    },
  }
}
export function watchBusiness(domain: Domain, refresh: () => void, site = 0) {
  const key = domain + '.' + site
  const feed = subscriptions.get(key) ?? createFeed(domain, site)
  subscriptions.set(key, feed)
  feed.consumers.add(refresh)
  return () => {
    feed.consumers.delete(refresh)
    if (!feed.consumers.size) {
      feed.dispose()
      subscriptions.delete(key)
    }
  }
}

export function useExpired(seconds?: number) {
  const [elapsed, setElapsed] = useState(0)
  useEffect(() => {
    if (!seconds) return
    const remaining = seconds * 1000 - Date.now()
    const timer = window.setTimeout(() => setElapsed(seconds), Math.max(0, remaining))
    return () => window.clearTimeout(timer)
  }, [seconds])
  return !seconds || seconds <= elapsed || seconds * 1000 <= Date.now()
}
export function useBusiness(d: Domain, site: number, app: App, version: number, allowed: boolean) {
  const appId = app.id
  const [snapshot, set] = useState<BusinessSnapshot>({
    stateRevision: 0,
    dismissed: [],
    records: rows(d, site),
    priority: offlineQueue(d, site),
    patternId: d + '.records',
    canStart: false,
    canApprove: false,
  })
  const key = 'business.' + d + '.' + site
  const runKey = key + '.' + app.id + '.runId'
  const [run, update] = useState<Run>()
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  const [loading, load] = useState(!offline())
  const lock = useRef(false)
  const [buffer, saveBuffer] = useSaved(key + 'buffer', 0)
  const [active, pick] = useSaved(key + 'record', snapshot.records[0].id)
  const [notice, show] = useState(false)
  const selected = snapshot.records.find((r) => r.id === active) ?? snapshot.records[0]
  const closed = run?.status === 'approved' || run?.status === 'rejected'
  const pending = !!run && !closed
  const scope = useRef(new AbortController())
  const [retrying, reconnect] = useState(false)
  async function call(body: object, signal?: AbortSignal) {
    const req = await fetch('/api/fusion/applications?business=' + d + (signal ? '&view=blocks' : ''), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, site }),
      signal: AbortSignal.any([
        scope.current.signal,
        AbortSignal.timeout(15000),
        ...(signal ? [signal] : []),
      ]),
    })
    if (!req.ok) throw Error(String(req.status))
    return req.json()
  }
  async function readBlocks(recordId: string, signal: AbortSignal, question?: string) {
    const data = projection.parse(
      await call({ command: question ? 'ask' : 'blocks', recordId, buffer, question }, signal),
    )
    if (
      data.domain !== d ||
      data.stateRevision !== snapshot.stateRevision ||
      data.site !== site ||
      data.buffer !== buffer ||
      (!question && data.recordId !== recordId) ||
      data.blocks.sections.record.id !== data.recordId ||
      data.blocks.communications.record.id !== data.recordId ||
      data.blocks.widgets.patternId !== d + '.metrics'
    )
      throw Error('Unexpected business context')
    return data
  }
  const projectionQuery = useQuery({
    queryKey: [
      'business-blocks',
      snapshot.scopeKey,
      d,
      site,
      selected.id,
      buffer,
      app.id,
      version,
      snapshot.stateRevision,
    ],
    queryFn: ({ signal }) => readBlocks(selected.id, signal),
    enabled: allowed && !offline() && !loading,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  useEffect(() => {
    if (!allowed || offline() || loading) return
    let active = true,
      checking = false
    const controller = new AbortController()
    const refresh = async () => {
      if (document.hidden || lock.current || checking) return
      checking = true
      try {
        const raw = await call({ command: 'load' }, controller.signal)
        if (!active || lock.current) return
        const next = remember(d, site, raw)
        set((prev) =>
          prev.stateRevision !== next.stateRevision ||
          prev.scopeKey !== next.scopeKey ||
          prev.canImport !== next.canImport ||
          prev.canEdit !== next.canEdit ||
          prev.canStart !== next.canStart ||
          prev.canApprove !== next.canApprove ||
          prev.canDesign !== next.canDesign
            ? next
            : prev,
        )
        if (run?.status === 'waiting') {
          const refreshed = runSchema.parse(
            await call({ command: 'status', runId: run.runId }, controller.signal),
          )
          if (
            active &&
            !lock.current &&
            refreshed.runId === run.runId &&
            refreshed.revision > run.revision
          )
            update(refreshed)
        }
      } catch (e) {
        if (active && (e as Error).message === '403') {
          current.delete(d + '.' + site)
          load(true)
          warn(tr('Access restricted'))
        }
      } finally {
        checking = false
      }
    }
    const unsubscribe = watchBusiness(d, refresh, site)
    return () => {
      active = false
      controller.abort()
      unsubscribe()
    }
    // Reads only. Changing a selection should not reset live refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, site, loading, allowed, run?.status, run?.runId])
  async function editTalent(change: TalentChange) {
    if (!snapshot.canStart || d !== 'talent') return false
    return saveChange(change)
  }
  function changeReminder(reminderId?: string) {
    return saveChange(
      reminderId ? { command: 'dismissReminder', reminderId } : { command: 'restoreReminders' },
    )
  }
  async function saveChange(
    change: TalentChange | { command: 'dismissReminder' | 'restoreReminders'; reminderId?: string },
  ) {
    if (lock.current || !allowed || loading || offline()) return false
    lock.current = true
    wait(true)
    warn('')
    try {
      const next = remember(d, site, await call({ ...change, stateRevision: snapshot.stateRevision }))
      set(next)
      return true
    } catch (e) {
      if (scope.current.signal.aborted) return false
      warn(
        (e as Error).message === '409'
          ? t(
              'Review changed. Refresh and check the selection.',
              'Dữ liệu đã thay đổi. Tải lại và kiểm tra lựa chọn.',
            )
          : t(
              'Unable to save this change. Check the selection and refresh.',
              'Không lưu được. Kiểm tra lựa chọn rồi tải lại.',
            ),
      )
      return false
    } finally {
      lock.current = false
      wait(false)
    }
  }
  async function send(
    cmd: string,
    record = selected,
    sectionId?: string,
    change?: RecordChange,
    upload?: ImportData,
  ) {
    if (!allowed && cmd === 'start') return
    if (lock.current || offline() || (cmd === 'start' && !!error)) return
    if (cmd === 'start' && pending) {
      show(true)
      return
    }
    const stored = sessionStorage.getItem(runKey) ?? sessionStorage.getItem(key + '.runId')
    const receipt = cmd === 'start' && !upload && record.runId
    if (receipt) cmd = 'status'
    const rid = receipt || (cmd === 'start' ? id() : stored)
    if (cmd !== 'load' && !rid) return
    lock.current = true
    wait(true)
    warn('')
    reconnect(false)
    try {
      if (cmd === 'load') {
        const result = await loadSnapshot(d, site, scope.current.signal)
        set(result)
        load(false)
        if (!rid) return
        cmd = 'status'
      }
      if (cmd === 'start') sessionStorage.setItem(runKey, rid!)
      const result = runSchema.parse(
        await call({
          command: cmd,
          change,
          upload,
          runId: rid,
          revision: run?.revision,
          recordId: record.id,
          sectionId,
          pattern: app.widgets.find((w) => w.id === sectionId)?.pattern,
          buffer,
          appId,
          version,
        }),
      )
      if (result.runId !== rid || result.domain !== d || result.site !== site) throw Error()
      if (cmd === 'approve' && result.status === 'approved')
        set(await loadSnapshot(d, site, scope.current.signal))
      sessionStorage.setItem(runKey, result.runId)
      sessionStorage.removeItem(key + '.runId')
      update(result)
      if (
        receipt ||
        cmd === 'start' ||
        !['approved', 'rejected'].includes(result.status) ||
        sessionStorage.getItem(key + '.reopen')
      )
        show(true)
      sessionStorage.removeItem(key + '.reopen')
    } catch (e) {
      if (scope.current.signal.aborted) return
      const problem = (e as Error).message
      if (problem === '403' && cmd !== 'status') {
        load(true)
        current.delete(d + '.' + site)
      }
      if (problem === '403' && cmd === 'status') {
        sessionStorage.removeItem(runKey)
        sessionStorage.removeItem(key + '.runId')
        update(undefined)
      }
      if (problem === '409' && cmd === 'approve') {
        const status = runSchema.safeParse(
          await call({ command: 'status', runId: rid }).catch(() => null),
        )
        if (
          !status.success ||
          status.data.runId !== rid ||
          status.data.domain !== d ||
          status.data.site !== site
        ) {
          reconnect(true)
          warn(t('Checking request status…', 'Đang kiểm tra phiếu…'))
          return
        }
        const latest = status.data
        update(latest)
        if (latest.status === 'waiting')
          warn(
            t(
              'Data changed or review expired. Reject and resubmit.',
              'Dữ liệu đã đổi hoặc phiếu hết hạn. Từ chối và gửi lại.',
            ),
          )
        return
      }
      if (problem === '409' && cmd === 'start') {
        sessionStorage.removeItem(runKey)
        set(await loadSnapshot(d, site, scope.current.signal))
        warn(
          t('Data changed. Refresh and review again.', 'Dữ liệu đã thay đổi. Tải lại và kiểm tra lại.'),
        )
        return
      }
      if (!/^4\d\d$/.test(problem) || problem === '409') reconnect(true)
      warn(
        t(
          'Unable to verify this request. Check access or retry.',
          'Chưa xác minh được yêu cầu. Kiểm tra quyền hoặc thử lại.',
        ),
      )
    } finally {
      lock.current = false
      wait(false)
    }
  }
  useEffect(() => {
    const controller = new AbortController()
    scope.current = controller
    const timer = setTimeout(() => void send('load'), 0)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
    // Component keyed by domain and warehouse.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (!run || busy || error || !snapshot.canStart || !['read', 'calculate'].includes(run.status))
      return
    const timer = setTimeout(() => void send('advance'), 470)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, busy, error, snapshot.canStart])
  useEffect(() => {
    if (!retrying || busy) return
    const reload = () => void send('load')
    const timer = window.setTimeout(reload, 4000)
    window.addEventListener('online', reload)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('online', reload)
    }
    // Resume by reading runId only. Never replay a mutation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retrying, busy])
  return {
    ...snapshot,
    previewImport: (body: object, signal: AbortSignal) =>
      call({ ...body, command: 'previewImport' }, signal),
    editTalent,
    changeReminder,
    blocks: allowed ? projectionQuery.data?.blocks : undefined,
    blockError: projectionQuery.isError,
    refreshBlocks: projectionQuery.refetch,
    readBlocks,
    app,
    version,
    allowed,
    canStart: snapshot.canStart && allowed,
    key,
    retrying,
    domain: d,
    site,
    selected,
    pick,
    buffer,
    saveBuffer,
    run,
    closed,
    pending,
    send,
    notice,
    show,
    error,
    busy,
    loading,
  }
}
export type Business = ReturnType<typeof useBusiness>
