import { z } from 'zod'
import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { locale } from './locale'
import { offline, watchBusiness, type Business, t } from './business'

const ruleSchema = z.object({
  block: z.string(),
  title: z.string(),
  kind: z.string(),
  fields: z.array(z.string()),
  values: z.array(z.number()),
  unit: z.string(),
  metric: z.string(),
  method: z.string(),
  formula: z.string(),
  team: z.string(),
  agents: z.array(z.string()),
})
const inputs = z.object({
  subject: z.string(),
  a: z.number(),
  b: z.number(),
  sku: z.string().optional(),
  months: z.number().optional(),
  units: z.number().optional(),
  consent: z.boolean().optional(),
  need: z.string().optional(),
})
export const decision = z.object({
  domain: z.string(),
  recordId: z.string(),
  runId: z.string(),
  topicId: z.string(),
  block: z.string(),
  subject: z.string(),
  agent: z.string(),
  sourceName: z.string(),
  value: z.number(),
  level: z.string(),
  phase: z.enum(['preview', 'waiting', 'approved', 'signed', 'completed', 'rejected']),
  revision: z.number(),
  stamp: z.string().optional(),
  inputs,
  details: z.object({
    sku: z.string().optional(),
    product: z.string().optional(),
    gross: z.number().optional(),
    unitPrice: z.number().optional(),
    cost: z.number().optional(),
    profit: z.number().optional(),
    margin: z.number().optional(),
    target: z.number().optional(),
    flags: z.array(z.string()).optional(),
  }),
  canReview: z.boolean().optional(),
  approvalExpiresAt: z.number().int().optional(),
  canSign: z.boolean().optional(),
  time: z.string().optional(),
  objects: z.array(z.string()),
  history: z.array(z.object({ phase: z.string(), at: z.string() })).optional(),
  contract: z.string().optional(),
})
const catalog = z.object({
  rules: z.array(ruleSchema),
  products: z.record(z.string(), z.object({ name: z.string(), price: z.number(), cost: z.number() })),
  cases: z.array(decision).default([]),
  canSubmit: z.boolean().default(false),
  objects: z
    .array(
      z.object({
        id: z.string(),
        kind: z.string(),
        runId: z.string(),
        pillar: z.string(),
        source: z.string(),
        title: z.string(),
        data: z.record(z.string(), z.unknown()),
        time: z.string(),
      }),
    )
    .default([]),
})
export type Book = z.infer<typeof catalog>
export type Decision = z.infer<typeof decision>
export type Inputs = z.infer<typeof inputs>
export type Rule = z.infer<typeof ruleSchema>
export function local(s: string) {
  const [en, vi] = s.split('|')
  return vi ? t(en, vi) : en
}
export const num = (n: number) => n.toLocaleString(locale(), { maximumFractionDigits: 2 })
export const statusName = (s: string) =>
  local(
    (
      {
        preview: 'Preview|Xem trước',
        waiting: 'Awaiting approval|Chờ duyệt',
        rejected: 'Rejected|Đã từ chối',
        signed: 'Signed|Đã ký',
        completed: 'Completed|Hoàn tất',
        approved: 'Awaiting signature|Chờ ký',
        now: 'Immediate|Khẩn cấp',
        next: 'Next|Tiếp theo',
        watch: 'Monitor|Theo dõi',
      } as Record<string, string>
    )[s] ?? s,
  )

export async function center(b: Business, body: object, signal?: AbortSignal) {
  const response = await fetch('/api/fusion/applications?business=' + b.domain, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify({ ...body, site: b.site, command: 'center', locale: locale() }),
    signal: AbortSignal.any([AbortSignal.timeout(45000), ...(signal ? [signal] : [])]),
  })
  if (!response.ok) throw Error(String(response.status))
  return response.json()
}
export function useBook(b: Business, opened: boolean, watchQueue: boolean) {
  // Let the active run recover its receipt before starting unrelated reads.
  const enabled =
    b.allowed &&
    (offline() ||
      (!b.retrying && !b.error && !b.loading && (opened || (watchQueue && !b.notice && !b.busy))))
  const q = useQuery({
    queryKey: ['decision-book', b.domain, b.site, b.scopeKey, b.version, b.app.id, b.stateRevision],
    queryFn: async ({ signal }) =>
      catalog.parse(
        offline()
          ? JSON.parse(document.getElementById('decision-samples')!.textContent!)[b.domain]
          : await center(b, { operation: 'list' }, signal),
      ),
    enabled,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: true,
  })
  const refresh = q.refetch
  useEffect(() => {
    if (!enabled || offline()) return
    return watchBusiness(b.domain, () => void refresh(), b.site)
  }, [b.domain, b.site, enabled, refresh])
  return q
}
export function failure(e: unknown) {
  const code = e instanceof Error ? e.message : ''
  if (code === '403') return t('Access restricted', 'Bạn không được cấp quyền cho thao tác này.')
  if (code === '409')
    return t(
      'The record changed. Reopen it before proceeding.',
      'Bản ghi đã thay đổi. Mở lại trước khi tiếp tục.',
    )
  if (code === '422')
    return t(
      'Check the values, limits and record reference.',
      'Kiểm tra số liệu, giới hạn và mã tham chiếu.',
    )
  return t(
    'Result unconfirmed. Check the inbox before retrying.',
    'Chưa xác nhận kết quả. Kiểm tra danh sách phiếu trước khi thử lại.',
  )
}
export function simulation(rule: Rule, book: Book, input: Inputs) {
  const { a, b } = input
  const op = rule.method
  if (
    (!a && !b) ||
    (['coverage', 'conversion', 'defects'].includes(op) && (!b || a > b)) ||
    (op === 'margin' && !a)
  )
    throw Error('422')
  if (op === 'quote') {
    const product = book.products[input.sku!]
    const gross = product.price * input.units! * input.months!,
      cost = product.cost * input.units! * input.months!
    const value = Math.round((gross * (100 - b)) / 100)
    const flags = [
      ...(value > a * 1000000 ? ['budget'] : []),
      ...(cost * 100 > value * 80 ? ['margin'] : []),
      ...(b > 20 ? ['discount'] : []),
    ]
    return {
      value,
      level: flags.length ? 'now' : 'next',
      details: {
        sku: input.sku,
        product: product.name,
        unitPrice: product.price,
        gross,
        cost,
        profit: value - cost,
        margin: ((value - cost) * 100) / value,
        flags,
      },
    }
  }
  const value =
    op === 'absolute'
      ? Math.abs(a - b)
      : op === 'margin'
        ? ((a - b) * 100) / a
        : ['coverage', 'conversion', 'defects'].includes(op)
          ? (100 * a) / b
          : Math.max(a - b, 0)
  const target = op === 'coverage' ? 95 : op === 'conversion' ? 30 : op === 'margin' ? 20 : 0
  const level = target
    ? value < target * 0.8
      ? 'now'
      : value < target
        ? 'next'
        : 'watch'
    : !value
      ? 'watch'
      : op === 'defects'
        ? value > 3
          ? 'now'
          : 'next'
        : value >= Math.max(a, b) * 0.1
          ? 'now'
          : 'next'
  return { value, level, details: { target } }
}
