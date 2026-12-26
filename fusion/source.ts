import { z } from 'zod'
import Papa from 'papaparse'
import order from '../data/CallAPI.json'

const providers = ['GitHub', 'Hugging Face', 'File', 'ORDS'] as const
const cell = z.union([
  z.string().max(250),
  z.number().min(-Number.MAX_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER),
  z.boolean(),
  z.null(),
])
export const sourceSchema = z
  .object({
    provider: z.enum(providers),
    reference: z.string().min(1).max(400),
    revision: z.string().max(80),
    columns: z.array(z.string().min(1).max(80)).min(1).max(8),
    rows: z.array(z.array(cell).min(1).max(8)).min(1).max(25),
  })
  .refine(
    (s) =>
      s.rows.every((row) => row.length === s.columns.length) &&
      new Set(s.columns).size === s.columns.length,
  )
export type Source = z.infer<typeof sourceSchema>
export const bindingSchema = z
  .object({
    snapshot: sourceSchema.refine((s) => s.provider !== 'ORDS'),
    measure: z.string().max(80),
    operation: z.enum(['Count', 'Sum', 'Average']),
  })
  .refine((b) => b.operation === 'Count' || numbers(b.snapshot).includes(b.measure))
  .refine(
    (b) =>
      b.snapshot.provider !== 'GitHub' ||
      (JSON.stringify(b.snapshot) === JSON.stringify(githubSource) &&
        b.operation === 'Sum' &&
        b.measure === 'total_amount'),
  )
export type TableBinding = z.infer<typeof bindingSchema>
export function numbers(s: Source) {
  return s.columns.filter((_, i) => s.rows.every((r) => typeof r[i] === 'number'))
}
export const githubSource = sourceSchema.parse({
  provider: 'GitHub',
  reference: 'giahao210704-cmd/fusion-agentic-app-mvp/CallAPI',
  revision: 'c1ae94f8a20f7cc7f2a4360f24efcd285a675af6',
  columns: Object.keys(order),
  rows: [Object.values(order)],
})
export function sampleValue(b: TableBinding) {
  const { snapshot: s, measure, operation } = b
  if (operation === 'Count') return s.rows.length
  const values = s.rows.map((r) => Number(r[s.columns.indexOf(measure)]))
  const sum = values.reduce((x, y) => x + y, 0)
  return operation === 'Average' ? sum / values.length : sum
}
export const orderBinding: TableBinding = {
  snapshot: githubSource,
  measure: 'total_amount',
  operation: 'Sum',
}
export function displayValue(b: TableBinding) {
  const value = sampleValue(b)
  if (b.operation === 'Count') return value + ' row' + (value === 1 ? '' : 's')
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 }).format(value)
}
export function describeTable(b: TableBinding) {
  const s = b.snapshot
  if (s.provider === 'GitHub')
    return (
      order.po_number +
      ' · ' +
      order.supplier_name +
      ' · ' +
      order.status +
      ' · ' +
      order.currency_code +
      ' ' +
      order.total_amount.toLocaleString('en-US') +
      ' · ' +
      order.order_date
    )
  return [
    s.reference,
    b.operation === 'Count' ? 'Sample' : b.operation + ' of ' + b.measure,
    displayValue(b),
  ].join(' · ')
}
export async function fromFile(file: File) {
  if (file.size > 2_000_000) throw Error('Choose a CSV or JSON sample under 2 MB.')
  const text = (await file.text()).replace(/^\uFEFF/, '')
  let records: unknown
  if (/\.csv$/i.test(file.name)) {
    const parsed = Papa.parse(text, {
      header: true,
      skipEmptyLines: 'greedy',
      dynamicTyping: true,
      preview: 25,
    })
    if (parsed.errors.length) throw Error('Check the CSV header and column counts.')
    records = parsed.data
  } else {
    const json = JSON.parse(text)
    records = Array.isArray(json)
      ? json
      : Array.isArray(json?.rows)
        ? json.rows.map((r: Record<string, unknown>) => r.row ?? r)
        : [json]
  }
  const list = z
    .array(z.record(z.string(), z.unknown()))
    .min(1)
    .parse(Array.isArray(records) ? records.slice(0, 25) : records)
  const columns = Object.keys(list[0])
    .filter((k) => k.trim() && k.length <= 80 && list.every((r) => cell.safeParse(r[k] ?? null).success))
    .slice(0, 8)
  return sourceSchema.parse({
    provider: 'File',
    reference: file.name,
    revision: '',
    columns,
    rows: list.map((r) => columns.map((k) => r[k] ?? null)),
  })
}
