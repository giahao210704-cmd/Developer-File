export type Account = {
  id: string
  name: string
  region: string
  contract: string
  days: number
  strategic: boolean
  rank: number
  demand: number
  minimum: number
  allocated: number
  gap: number
  risk: number
  revenue: number
  probability: number
  sla: number
  score: number
  points: Record<string, number>
  reason: string
  missingCX: boolean
}
export type Region = {
  name: string
  demand: number
  allocated: number
  previous: number
  share: number
  priorShare: number
}
export type HistoryItem = {
  revision: number
  time: string
  status: string
  actor: string
  reason: string
  available: number
  source: string
  allocated: number
  gap: number
  risk: number
}
export type Task = { id: string; name: string; parents: string[]; tool: string }
export type Plan = HistoryItem & {
  minimum: number
  demand: number
  coverage: number
  surplus: number
  base: number
  prior: number
  role: string
  rows: Account[]
  regions: Region[]
  warnings: string[]
  history: HistoryItem[]
  permissions: string[]
  sku: string
  warehouse: string
  policy: Record<string, string | number>
  weights: Record<string, number>
  definition: {
    name: string
    businessUnit: string
    workflow: Task[]
    bindings: Record<string, { fields: string[]; service: string; critical: boolean }>
  }
}
export type Format = 'xlsx' | 'pptx' | 'pdf'
export type Action = 'approve' | 'reject' | 'recalculate'
export type Command = { action: Action; revision: number; reason?: string; available?: number }
type Offline = { plans: Plan[]; reports: Record<number, Record<Format, string>> }
declare global {
  interface Window {
    smartDemo?: Offline
  }
}
export const offline = window.smartDemo
export const count = (n: number) => n.toLocaleString('en-US')
export const percentage = (a: number, b: number) => (b ? Math.round((1000 * a) / b) / 10 : 0)
export const delta = (n: number) => (n > 0 ? '+' : '') + n.toFixed(1)
export const presets = [10000, 9200, 6000, 13000]
export async function request(command?: Command): Promise<Plan> {
  if (offline) {
    const preset = offline.plans.find((p) => p.available === (command?.available ?? 10000))
    if (!preset) throw Error('Choose a packaged scenario.')
    return preset
  }
  const response = await fetch(
    '/api/allocation',
    command
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(command),
        }
      : {},
  )
  const result = await response.json()
  if (!response.ok) throw Error(result.error || 'Cannot load the allocation service.')
  return result
}
export function download(link: string, name: string) {
  const a = document.createElement('a')
  a.href = link
  a.download = name
  a.click()
}
export async function exportReport(p: Plan, format: Format) {
  const name = 'Smart-Allocation-' + p.sku + '-' + p.available + '.' + format
  if (offline)
    return download('data:application/octet-stream;base64,' + offline.reports[p.available][format], name)
  const res = await fetch('/api/allocation/report?format=' + format + '&revision=' + p.revision)
  if (!res.ok) throw Error('Unable to export this revision. Refresh the plan and retry.')
  const url = URL.createObjectURL(await res.blob())
  download(url, name)
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
