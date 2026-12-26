import { tr } from './locale'
import type { App } from './schema'
export type Change = {
  group: string
  name: string
  before: string
  after: string
  kind: 'Added' | 'Removed' | 'Changed'
}
const groups: Record<string, string> = {
  agents: 'Agents',
  teams: 'Agent teams',
  widgets: 'Widgets',
  comms: 'Communications',
  actions: 'Actions',
  nodes: 'Workflow',
  edges: 'Connections',
  control: 'Workflow Builder',
  library: 'Workflows',
  connectors: 'Connectors',
  documents: 'Document Templates',
  policyModel: 'Policy',
  columns: 'Layout',
  roles: 'Security roles',
  summary: 'Executive Summary',
  name: 'Application name',
  code: 'Application code',
  description: 'Description',
  source: 'Data source',
  askEnabled: 'Ask Oracle',
  askPrompt: 'Ask Oracle prompt',
  summaryPrompt: 'Summary prompt',
  summaryFocus: 'Summary focus',
  suggest: 'Agent-generated communications',
  schedule: 'Schedule',
  flowId: 'Workflow',
  refresh: 'Refresh interval',
  subtitle: 'Subtitle',
}
type Row = Record<string, unknown>
function describe(value: unknown): string {
  if (value === undefined || value === null) return ''
  if (typeof value === 'boolean') return tr(value ? 'On' : 'Off')
  if (Array.isArray(value)) return value.map(describe).join(', ')
  if (typeof value === 'object') {
    const v = value as Row
    return String(v.title ?? v.name ?? v.type ?? v.id ?? JSON.stringify(value))
  }
  return String(value)
}
// Compare collections by stable identity, keeping ordering as an explicit separate change.
export function changeSet(app: App, base?: App) {
  const rows: Change[] = []
  function row(group: string, name: string, a: unknown, b: unknown) {
    rows.push({
      group: tr(group),
      name,
      before: describe(a),
      after: describe(b),
      kind: a === undefined ? 'Added' : b === undefined ? 'Removed' : 'Changed',
    })
  }
  function walk(group: string, name: string, a: unknown, b: unknown) {
    if (JSON.stringify(a) === JSON.stringify(b)) return
    if (
      Array.isArray(a) &&
      Array.isArray(b) &&
      [...a, ...b].every((v) => v && typeof v.id === 'string')
    ) {
      const left = new Map(a.map((v) => [v.id, v])),
        right = new Map(b.map((v) => [v.id, v]))
      for (const id of new Set([...left.keys(), ...right.keys()])) {
        const v = right.get(id) ?? left.get(id)
        walk(group, describe(v), left.get(id), right.get(id))
      }
      if (
        a
          .filter((v) => right.has(v.id))
          .map((v) => v.id)
          .join('|') !==
        b
          .filter((v) => left.has(v.id))
          .map((v) => v.id)
          .join('|')
      )
        row(group, tr('Order'), a, b)
    } else if (
      a &&
      b &&
      typeof a === 'object' &&
      typeof b === 'object' &&
      !Array.isArray(a) &&
      !Array.isArray(b)
    ) {
      for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
        if (key === 'snapshot') {
          if (JSON.stringify((a as Row)[key]) !== JSON.stringify((b as Row)[key]))
            row(group, name, tr('Data source'), tr('Changed'))
        } else walk(group, name + ' · ' + tr(groups[key] ?? key), (a as Row)[key], (b as Row)[key])
      }
    } else row(group, name, a, b)
  }
  for (const key of new Set([...Object.keys(base ?? {}), ...Object.keys(app)] as (keyof App)[])) {
    if (key === 'id' || key === 'flowEdited') continue
    const name = groups[key] ?? key
    const current = app[key]
    if (!base && key === 'agents') {
      row(name, tr('Agent slots'), undefined, Array.from(new Set(app.widgets.map((w) => w.agent))))
    } else if (!base && (current === '' || (Array.isArray(current) && !current.length))) continue
    else
      walk(
        Array.isArray(current) || typeof current === 'object' ? name : 'Application',
        tr(name),
        base?.[key],
        current,
      )
  }
  return rows
}
