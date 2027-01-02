import { z } from 'zod'
import groups from '../data/specialists.json'
import catalog from '../data/areas.json'
import { locale, phrase, tr } from './locale'
import type { Widget } from './schema'
import type { Domain, RecordItem } from './business'

export const patterns = ['chain', 'parallel', 'switch', 'iterate', 'mixed'] as const
export type Pattern = (typeof patterns)[number]
export const patternName = (p: Pattern) =>
  ({
    chain: phrase('Sequence', 'Tuần tự', '順次', 'تسلسل'),
    parallel: phrase('Parallel paths', 'Song song', '並列', 'مسارات متوازية'),
    switch: phrase('Conditional', 'Rẽ nhánh', '分岐', 'شرطي'),
    iterate: phrase('Iteration', 'Lặp theo dòng', '反復', 'تكرار'),
    mixed: phrase('Mixed', 'Kết hợp', '混合', 'مختلط'),
  })[p]
export type Area = {
  id: string
  title: string[]
  metric: string[]
  agent: Widget['agent']
  kind: Widget['kind']
  terms: string[]
  unit: string
  sample?: unknown
}
export type Topic = (typeof groups)[number]['topics'][number]
export const blocks = (domain: Domain) => groups.filter((g) => g.domain === domain)
const topics = new Map(groups.flatMap((g) => g.topics.map((v) => [v.id, v] as const)))
export const topicFor = (id?: string) => (id ? topics.get(id) : undefined)
export const keywords = (s: string) =>
  s
    .normalize('NFKD')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\d]+/gu, ' ')
    .trim()
export function topicDomain(input: string) {
  const q = ' ' + keywords(input) + ' '
  const match = groups.filter((g) =>
    g.topics.some((v) => v.title.some((s) => q.includes(' ' + keywords(s) + ' '))),
  )
  const domains = new Set(match.map((g) => g.domain))
  return domains.size === 1 ? (match[0].domain as Domain) : undefined
}
export const areas = (d: Domain) => catalog[d] as Area[]
export const defaultArea = { erp: 'risk', scm: 'inventory', talent: 'talent', cx: 'sales' }
export const localName = (names: string[]) =>
  names[{ 'en-US': 0, 'vi-VN': 1, 'ja-JP': 2, 'ar-AE': 3 }[locale()]] || names[0]
export const patternSchema = z.enum(patterns)
export const analysisSchema = z.object({
  pattern: patternSchema,
  scenario: z.string(),
  stages: z.array(z.string()),
  elapsedMs: z.number(),
  status: z.string(),
  peak: z.number().optional(),
  count: z.number().optional(),
})
export type Analysis = z.infer<typeof analysisSchema>
export const seriesSchema = z.object({
  layerId: z.string(),
  aggregation: z.enum(['latest', 'sum', 'mean', 'max']),
  sample: z.boolean(),
  unit: z.string(),
  total: z.number(),
  series: z.array(
    z.object({
      label: z.union([z.string(), z.array(z.string())]),
      recordId: z.string().nullable(),
      value: z.number(),
    }),
  ),
})
export type Series = z.infer<typeof seriesSchema>
export const layerMap = z.record(z.string(), seriesSchema)
export type Layers = z.infer<typeof layerMap>
export const changeSchema = z.object({
  field: z.enum(['stock', 'department', 'shift', 'probability', 'amount', 'discount', 'contractMonths']),
  stateRevision: z.number().int().nonnegative(),
  before: z.union([z.string(), z.number()]),
  after: z.union([z.string(), z.number()]),
})
export type RecordChange = z.infer<typeof changeSchema>
export const adviceSchema = z.object({
  recordId: z.string(),
  stateRevision: z.number(),
  provider: z.string(),
  topicId: z.string().optional(),
  recordName: z.string().optional(),
  change: changeSchema.optional(),
  restricted: z.boolean().optional(),
  modelResult: z
    .object({
      name: z.string(),
      status: z.enum(['scenario', 'records', 'needsData', 'retrieval', 'unavailable']),
      values: z.array(z.tuple([z.string(), z.number()])),
    })
    .optional(),
  specialist: z.string().optional(),
  calculation: z
    .object({
      method: z.literal('EOQ'),
      status: z.enum(['ready', 'needsData']),
      units: z.number().positive().optional(),
    })
    .optional(),
  text: z.string(),
  domain: z.string(),
  site: z.number(),
  canDesign: z.boolean(),
  canStart: z.boolean(),
  analysis: analysisSchema,
  widget: seriesSchema.extend({
    patternId: z.enum(['Bar Chart', 'Priority List', 'Record List', 'Data Table', 'KPI Card']),
  }),
})
export type Advice = z.infer<typeof adviceSchema>
export function layerValue(
  layers: Layers | undefined,
  key: string,
  records: RecordItem[],
  buffer: number,
) {
  const base = layers?.[key]
  if (!base || !buffer || !['inventory', 'chain', 'cost', 'suppliers'].includes(key)) return base
  const series = base.series.map((v, i) => {
    const row = records.find((r) => r.id === v.recordId)
    const count =
      key === 'suppliers'
        ? records.filter((r) => r.supplier === v.label && !r.ordered).length
        : key === 'chain'
          ? 1
          : row?.ordered
            ? 0
            : 1
    const cost = catalog.scm.find((a) => a.id === 'cost')?.sample?.values[i] ?? 0
    return { ...v, value: v.value + count * buffer * (key === 'cost' ? cost : 1) }
  })
  return { ...base, series, total: series.reduce((sum, p) => sum + p.value, 0) }
}
export const unitLabel = (m: Series) =>
  m.unit ||
  (['inventory', 'chain', 'supply', 'manufacture', 'suppliers', 'demand'].includes(m.layerId)
    ? phrase('units', 'sản phẩm', '個', 'وحدة')
    : '')
export const pointName = (name: string | string[]) => (Array.isArray(name) ? localName(name) : tr(name))
export const displayTotal = (m: Series) =>
  [new Intl.NumberFormat(locale(), { maximumFractionDigits: 2 }).format(m.total), unitLabel(m)]
    .filter(Boolean)
    .join(' ')
export function offlineLayers(domain: Domain, site: number) {
  if (typeof document === 'undefined' || location.protocol.startsWith('http')) return
  const tag = document.getElementById('area-samples')
  if (!tag) return
  return layerMap.parse(JSON.parse(tag.textContent || '{}')[domain + '.' + site])
}
export function suggestedDomain(input: string) {
  const text = input.toLowerCase()
  return (
    (Object.keys(catalog) as Domain[]).find((d) =>
      new RegExp('\\b' + (d === 'talent' ? 'hcm' : d) + '\\b', 'i').test(text),
    ) ??
    topicDomain(input) ??
    (Object.keys(catalog) as Domain[]).find((d) =>
      areas(d).some((a) => a.title.some((n) => text.includes(n.toLowerCase()))),
    )
  )
}
export type Context = { domain: Domain; site: number; recordId: string; buffer: number }
export async function postArea<T extends { text: string; stateRevision: number } = Advice>(
  ctx: Context,
  body: object,
  signal: AbortSignal,
  onFrame?: (answer: T) => void,
  parse?: (value: unknown) => T,
) {
  const response = await fetch('/api/fusion/applications?business=' + ctx.domain, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: onFrame ? 'text/event-stream' : 'application/json',
    },
    cache: 'no-store',
    body: JSON.stringify({ ...ctx, ...body, locale: locale() }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(45000)]),
  })
  if (!response.ok)
    throw Error(
      response.status === 403
        ? tr('Access restricted')
        : phrase(
            'Cannot verify the result. Retry.',
            'Chưa xác minh được kết quả. Thử lại.',
            '結果を確認できません。再試行してください。',
            'تعذّر التحقق. أعد المحاولة.',
          ),
    )
  if (!onFrame || !parse || !response.headers.get('content-type')?.includes('text/event-stream'))
    return response.json()
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
  let rest = '',
    meta: T | undefined
  try {
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) throw Error('Incomplete answer')
      rest += chunk.value
      let cut
      while ((cut = rest.indexOf('\n\n')) >= 0) {
        const frame = rest.slice(0, cut)
        rest = rest.slice(cut + 2)
        if (!frame.startsWith('data: ')) continue
        const event = JSON.parse(frame.slice(6))
        if (event.type === 'context' && !meta) meta = parse(event.value)
        else if (meta && event.type === 'delta' && typeof event.value === 'string') {
          meta = { ...meta, text: meta.text + event.value }
          onFrame(meta)
        } else if (meta && event.type === 'done' && meta.stateRevision === event.value) return meta
        else throw Error('Unexpected event')
      }
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
}
export async function askArea(
  ctx: Context,
  question: string,
  signal: AbortSignal,
  layerId?: string,
  topicId?: string,
  previousTopicId?: string,
  onFrame?: (answer: Advice) => void,
) {
  function validate(answer: Advice) {
    if (
      (topicId && answer.topicId !== topicId) ||
      (answer.topicId &&
        (!answer.topicId.startsWith(ctx.domain + '.') ||
          topicFor(answer.topicId)?.layerId !== answer.widget.layerId ||
          topicFor(answer.topicId)?.specialist !== answer.specialist)) ||
      answer.domain !== ctx.domain ||
      answer.site !== ctx.site ||
      (layerId && layerId !== answer.widget.layerId) ||
      !areas(ctx.domain).some((a) => a.id === answer.widget.layerId)
    )
      throw Error('Unexpected workspace')
    return answer
  }
  return validate(
    adviceSchema.parse(
      await postArea(
        ctx,
        { command: 'advise', question, layerId, topicId, previousTopicId },
        signal,
        onFrame ? (a) => onFrame(validate(a)) : undefined,
        (value) => validate(adviceSchema.parse(value)),
      ),
    ),
  )
}
