import { z } from 'zod'
import catalog from '../../data/widgets.json'
import { areas, keywords, postArea, topicFor } from '../areaData'
import { offline, t, type Business } from '../business'
import { locale, tr } from '../locale'
import { canReadLayer, pillar } from '../systemLink'
import type { Role } from '../schema'

const pattern = z.enum([
  'chartWidget',
  'cardWidget',
  'messageListWidget',
  'multiRecordWidget',
  'changeListWidget',
  'recordWidget',
  'sankeyWidget',
])
const text = z.string().min(1).max(160)
const definition = z
  .object({
    widgetId: text,
    workspace: z.enum(['ERP', 'SCM', 'HCM', 'CX']),
    patternId: pattern,
    title: text,
    vi: text,
    version: z.literal('1.0.0'),
    topicId: text,
    dataSource: z.object({ type: z.literal('business_tool'), tool: text }),
    config: z.object({
      unit: z.enum(['M', 'USD', 'n', '%', 'x', 'h', 'd']),
      currency: z.enum(['USD', 'VND']).optional(),
      refreshInterval: z.number().min(60),
      chartType: z.enum(['line', 'bar', 'pie']).optional(),
    }),
    agent: z.object({ id: text, enableInsights: z.boolean() }),
    animation: z.object({ type: z.literal('fade'), duration: z.number().max(300) }),
    permissions: z.array(text),
    actions: z.array(z.enum(['view_details', 'export_report', 'request_analysis', 'review_action'])),
  })
  .strict()
const groupSchema = z.object({
  domain: z.enum(['erp', 'scm', 'cx', 'talent']),
  id: text,
  title: z.array(text),
  layerId: text,
  advice: z.array(text),
  widgets: z.array(definition),
})
export const groups = groupSchema.array().parse(catalog)
export type Definition = z.infer<typeof definition>
export type Group = z.infer<typeof groupSchema>
const registry = new Map<string, { group: Group; definition: Definition }>()
for (const group of groups)
  for (const def of group.widgets) {
    if (
      registry.has(def.widgetId) ||
      pillar[group.domain] !== def.workspace ||
      !topicFor(def.topicId) ||
      def.permissions[0] !== def.widgetId + '.read' ||
      !areas(group.domain).some((a) => a.id === group.layerId && a.agent === def.agent.id)
    )
      throw Error('Invalid widget definition')
    registry.set(def.widgetId, { group, definition: def })
  }
export const entry = (key: string) => registry.get(key)!
export const title = (def: Definition) => t(def.title, def.vi)
export function permitted(b: Business, role: Role) {
  return groups.filter((g) => {
    if (!b.allowed || b.domain !== g.domain) return false
    const area = areas(b.domain).find((a) => a.id === g.layerId)
    return !!area && canReadLayer(b.app, area, role)
  })
}

const numeric = z.number().finite()
const point = z
  .object({
    label: text,
    value: numeric,
    status: z.enum(['pending', 'ok', 'alert']).optional(),
    recordId: text.optional(),
    detail: text.optional(),
    baseline: numeric.optional(),
    target: text.optional(),
  })
  .strict()
export type Point = z.infer<typeof point>
const panel = z
  .object({
    widgetId: text,
    patternId: pattern,
    points: z.array(point).max(200),
    reviewed: z.boolean().optional(),
    revision: z.number().int().positive().optional(),
    validUntil: z.number().int().positive().optional(),
    source: z.enum(['stale', 'workspace', 'database', 'sample', 'workflow', 'missing', 'invalid']),
  })
  .strict()
  .refine(
    (p) =>
      registry.get(p.widgetId)?.definition.patternId === p.patternId &&
      (p.patternId !== 'recordWidget' || p.points.length <= 1) &&
      p.points.every(
        (v) =>
          (p.patternId === 'sankeyWidget') === !!v.target &&
          (p.patternId !== 'changeListWidget' || v.baseline !== undefined),
      ),
  )
export type Panel = z.infer<typeof panel>
const context = z.object({
  domain: groupSchema.shape.domain,
  site: z.number().int(),
  stateRevision: z.number().int(),
  recordId: text.optional(),
})
const snapshot = context.extend({ panels: z.array(panel) })
const apiSnapshot = snapshot
  .extend({ version: z.literal(1), readAt: z.string().datetime(), recordId: text })
  .strict()
const reply = context.extend({ widget: panel, text: z.string() })
export type Reply = z.infer<typeof reply>
function scope(b: Business) {
  return { domain: b.domain, site: b.site, buffer: b.buffer, recordId: b.selected.id }
}
function check(b: Business, v: z.infer<typeof context>) {
  if (
    v.domain !== b.domain ||
    v.site !== b.site ||
    (!offline() && (v.recordId !== b.selected.id || v.stateRevision !== b.stateRevision))
  )
    throw Error('Stale context')
}
export async function readPanels(
  b: Business,
  signal: AbortSignal,
  widgetId?: string,
  operation = 'read',
) {
  const read = async () => {
    const result = await fetch('/api/fusion/v1/workspaces/' + b.domain + '/snapshot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({
        recordId: b.selected.id,
        site: b.site,
        stateRevision: b.stateRevision,
        locale: locale(),
        widgetId,
        operation,
      }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    })
    if (!result.ok) throw Error(result.status === 403 ? tr('Access restricted') : String(result.status))
    return apiSnapshot.parse(await result.json())
  }
  const data = offline()
    ? snapshot.parse(
        JSON.parse(document.getElementById('widget-samples')!.textContent!)[b.domain + '.' + b.site],
      )
    : await read()
  check(b, data)
  const ids = new Set(data.panels.map((x) => x.widgetId))
  if (
    ids.size !== data.panels.length ||
    data.panels.some((p) => entry(p.widgetId).group.domain !== b.domain) ||
    (widgetId && !ids.has(widgetId))
  )
    throw Error('Widget scope mismatch')
  return data.panels
}
export function matchWidget(q: string, allowed: Group[], inCenter: boolean) {
  const words = ' ' + keywords(q) + ' '
  if (
    /\b(edit|delete|change|update|approve|set|doi|dat|chinh|sua|duyet|xoa|cap nhat|dieu chinh|tang|giam xuong)\b/.test(
      words,
    )
  )
    return
  const explicit = words.includes(' widget ') || words.includes(' bieu do ') || words.includes(' chart ')
  if (
    /\b(stock count|stock level|on hand|ton kho|inventory level)\b/.test(words) &&
    !/\b(reorder|forecast|valuation|du bao|gia tri|bo sung|ton kho du phong)\b/.test(words)
  ) {
    const stock = allowed
      .flatMap((g) => g.widgets)
      .find((w) => w.widgetId === 'scm.inventory.stock_level')
    if (stock) return stock
  }
  const comparison = /doanh thu .*chi phi|revenue .*cost/.test(words)
  const ranked = allowed
    .flatMap((g) => g.widgets)
    .flatMap((w) => [w.title, w.vi, w.widgetId].map((label) => ({ w, key: keywords(label) })))
    .filter(
      ({ key }) =>
        words.includes(' ' + key + ' ') && (inCenter || explicit || comparison || words.trim() === key),
    )
    .sort((a, b) => b.key.length - a.key.length)
  return ranked[0]?.w
}
export function fmt(n: number, unit: Definition['config']['unit'], compact = true) {
  const big = compact && unit === 'M' && Math.abs(n) >= 1000
  const val = new Intl.NumberFormat(locale(), { maximumFractionDigits: 3 }).format(big ? n / 1000 : n)
  return (
    val +
    {
      M: big ? t('B ₫', ' tỷ ₫') : t('M ₫', ' triệu ₫'),
      USD: t('M USD', ' triệu USD'),
      h: t(' h', ' giờ'),
      d: t(' d', ' ngày'),
      x: '×',
      '%': '%',
      n: '',
    }[unit]
  )
}
export function sourceLabel(source: Panel['source'], reviewed = false) {
  if (source === 'database' && reviewed) return t('Reviewed CSV', 'CSV đã duyệt')
  return {
    workspace: t('Workspace records', 'Bản ghi nội bộ'),
    stale: t('Expired snapshot', 'Dữ liệu đã hết hạn'),
    sample: t('Illustrative data', 'Dữ liệu minh họa'),
    database: t('Database', 'Cơ sở dữ liệu'),
    workflow: t('Workflow', 'Quy trình'),
    missing: t('No data connected', 'Chưa kết nối dữ liệu'),
    invalid: t('Invalid data', 'Dữ liệu không hợp lệ'),
  }[source]
}
export async function readInsight(b: Business, widgetId: string, signal: AbortSignal) {
  const data = reply.parse(
    await postArea(scope(b), { command: 'widgets', operation: 'analysis', widgetId }, signal),
  )
  check(b, data)
  if (data.widget.widgetId !== widgetId) throw Error('Unexpected result')
  return data
}
export async function analyze(
  b: Business,
  def: Definition,
  signal: AbortSignal,
  onText: (s: string) => void,
) {
  function validate(value: unknown) {
    const data = reply.parse(value)
    check(b, data)
    if (data.widget.widgetId !== def.widgetId) throw Error('Unexpected result')
    return data
  }
  if (offline()) {
    const panels = await readPanels(b, signal)
    const widget = panels.find((p) => p.widgetId === def.widgetId)!
    const point = widget.points.find((p) => p.recordId === b.selected.id) ?? widget.points.at(-1)
    return {
      ...scope(b),
      stateRevision: b.stateRevision,
      widget,
      text:
        title(def) +
        ' · ' +
        (point
          ? point.label + ' — ' + fmt(point.value, def.config.unit)
          : t('No records', 'Chưa có bản ghi')),
    }
  }
  return validate(
    await postArea<Reply>(
      scope(b),
      { command: 'widgets', operation: 'analysis', widgetId: def.widgetId },
      signal,
      (v) => onText(v.text),
      validate,
    ),
  )
}

export function csv(panel: Panel, def: Definition) {
  const wrap = (s: string | number | undefined) => {
    const v = String(s ?? '')
    return (
      '"' + (typeof s === 'string' && /^[\s]*[=+\-@]/.test(v) ? "'" : '') + v.replace(/"/g, '""') + '"'
    )
  }
  return (
    '\uFEFF' +
    [
      ['widgetId', 'source', 'label', 'value', 'unit', 'baseline', 'target', 'status', 'detail'],
      ...panel.points.map((p) => [
        panel.widgetId,
        panel.source,
        p.label,
        p.value,
        def.config.unit,
        p.baseline,
        p.target,
        p.status,
        p.detail,
      ]),
    ]
      .map((row) => row.map(wrap).join(','))
      .join('\r\n')
  )
}
