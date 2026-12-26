import { locale, invoiceText, languages, type Locale } from './locale'
import { z } from 'zod'
import library from '../data/workflow.json'
export const catalog = library
export const kinds = Object.values(catalog.groups).flat()
const block = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),
  kind: z.enum(kinds),
  x: z.number(),
  y: z.number(),
  title: z.string().max(100),
  setting: z.string().max(500),
  mock: z.string().max(500),
  breakpoint: z.boolean(),
  answerLocal: z.boolean().optional(),
  useHistory: z.boolean().optional(),
  systemPrompt: z.string().max(3000).optional(),
  userPrompt: z.string().max(3000).optional(),
})
const link = z.object({ source: z.string(), target: z.string(), port: z.enum(['yes', 'no', 'next']) })
export const graphSchema = z.object({
  name: z.string().trim().min(1).max(100),
  nodes: z.array(block).min(1).max(60),
  links: z.array(link).max(120),
})
export type Graph = z.infer<typeof graphSchema>
export type Block = z.infer<typeof block>
export type Port = z.infer<typeof link>['port']
export const invoiceGraph = () => graphSchema.parse(library.graph)
export const controls = ['Invoice number', 'Read only', 'Found', 'Approved']
export function ports(kind: string): Port[] {
  return kind === 'Return' ? [] : ['If Condition', 'Switch'].includes(kind) ? ['yes', 'no'] : ['next']
}
export function defaults(kind: string) {
  if (ports(kind).length === 2) return 'Read only'
  if (kind === 'Code') return 'Extract invoice'
  if (kind === 'Set Variable') return 'Capture message'
  if (kind.endsWith('Loop')) return '3'
  if (kind === 'Workflow') return 'Invoice lookup'
  return ''
}
export function inspectGraph(graph: Graph) {
  const errors: string[] = []
  if (!graphSchema.safeParse(graph).success)
    return ['Check the workflow name, node count and configuration.']
  const ids = new Set(graph.nodes.map((n) => n.id))
  if (ids.size !== graph.nodes.length) errors.push('Use unique node identifiers.')
  const roots = graph.nodes.filter((n) => !graph.links.some((e) => e.target === n.id))
  if (roots.length !== 1) errors.push('Use one entry node and connect all steps.')
  for (const node of graph.nodes) {
    const outputs = ports(node.kind)
    if (!node.title.trim()) errors.push('Name each node.')
    if (outputs.length === 2 && !controls.includes(node.setting))
      errors.push(node.title + ' · choose a test.')
    if (node.kind === 'Code' && !['Extract invoice', 'Format answer'].includes(node.setting))
      errors.push('Choose a registered function.')
    if (node.kind.endsWith('Loop') && !/^([1-9]|10)$/.test(node.setting))
      errors.push('Loop count must be 1–10.')
    for (const p of outputs)
      if (graph.links.filter((e) => e.source === node.id && e.port === p).length !== 1)
        errors.push(node.title + ' · connect ' + p)
  }
  for (const e of graph.links) {
    const src = graph.nodes.find((n) => n.id === e.source)
    if (!src || !ids.has(e.target) || !ports(src.kind).includes(e.port))
      errors.push('Remove the invalid connection.')
  }
  const stack = new Set<string>(),
    visited = new Set<string>()
  function visit(id: string) {
    if (stack.has(id)) {
      errors.push('Cycle detected. Use a bounded loop.')
      return
    }
    if (visited.has(id)) return
    stack.add(id)
    graph.links.filter((e) => e.source === id).forEach((e) => visit(e.target))
    visited.add(id)
    stack.delete(id)
  }
  roots.forEach((n) => visit(n.id))
  if (visited.size !== ids.size) errors.push('Unreachable nodes or cycle.')
  return [...new Set(errors)]
}
export function arrange(g: Graph) {
  const depths = new Map<string, number>()
  for (let i = 0; i < g.nodes.length; i++)
    for (const n of g.nodes) {
      const incoming = g.links.filter((e) => e.target === n.id)
      if (incoming.every((e) => depths.has(e.source)))
        depths.set(n.id, Math.max(0, ...incoming.map((e) => depths.get(e.source)! + 1)))
    }
  const rows = new Map<number, Block[]>()
  g.nodes.forEach((n, i) => {
    const d = depths.get(n.id) ?? i
    rows.set(d, [...(rows.get(d) ?? []), n])
  })
  return {
    ...g,
    nodes: [...rows].flatMap(([level, row]) =>
      row
        .sort((a, b) => a.x - b.x)
        .map((n, i) => ({ ...n, x: (i - (row.length - 1) / 2) * 360, y: level * 110 })),
    ),
  }
}
export type Command = 'run' | 'step' | 'approve' | 'reject' | 'stop'
type Trace = {
  id: string
  kind: string
  title: string
  input: Record<string, unknown>
  output: string
  context: Record<string, unknown>
  port: Port
  durationMs?: number
  mocked: boolean
}
export type Run = {
  locale?: Locale
  id: string
  revision: number
  cursor: string
  question: string
  graph: Graph
  context: Record<string, unknown>
  trace: Trace[]
  status: string
  answer: string
  storage: string
}
export const finished = (r: Run) => ['Completed', 'Stopped', 'Blocked', 'Rejected'].includes(r.status)
const path = '/api/fusion/workflows'
export async function getHistory(): Promise<{
  runs: Run[]
  storage: string
  teamMetrics?: { total: number }
}> {
  if (location.protocol.startsWith('http')) {
    const res = await fetch(path, { cache: 'no-store' })
    if (res.ok) return res.json()
    if (![404, 405].includes(res.status))
      throw Error('Cannot open workflow history. Verify access and database settings.')
  }
  return { runs: [], storage: 'offline' }
}
export async function callControl(body: object) {
  if (!location.protocol.startsWith('http')) return null
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if ([404, 405].includes(res.status)) return null
  if (!res.headers.get('Content-Type')?.includes('json')) throw Error('Workflow service unavailable.')
  const result = await res.json()
  if (!res.ok) throw Error(result.error || 'Workflow service unavailable.')
  return result
}
export async function runControl(
  graph: Graph,
  question: string,
  command: Command,
  previous?: Run,
  history: string[] = [],
): Promise<Run> {
  const body = previous
    ? { id: previous.id, revision: previous.revision, command }
    : {
        command,
        graph,
        question,
        locale: locale(),
        ...(graph.nodes.some((n) => n.useHistory) ? { history: history.slice(-4) } : {}),
      }
  const response = await callControl(body)
  if (response) return response
  if (previous && previous.storage !== 'offline')
    throw Error('Reconnect to your workflow service to resume.')
  return simulate(graph, question, command, previous)
}
// The portable HTML has no server. It permits local, synthetic responses only.
function simulate(graph: Graph, question: string, command: Command, previous?: Run): Run {
  const r: Run = previous
    ? structuredClone(previous)
    : {
        graph,
        locale: locale(),
        cursor: graph.nodes.find((n) => !graph.links.some((l) => l.target === n.id))!.id,
        question,
        id: String(Date.now()),
        revision: 0,
        status: 'Ready',
        context: {},
        trace: [],
        answer: '',
        storage: 'offline',
      }
  r.revision++
  if (command === 'stop') {
    r.status = 'Stopped'
    return r
  }
  const c = r.context,
    matches = r.question.toUpperCase().match(/\bINV-\d{4}\b/g) || [],
    invoice = matches.length === 1 ? matches[0] : ''
  const safe =
    !!invoice &&
    !catalog.blockPhrases.some((w) => r.question.includes(w)) &&
    !catalog.guard.some((w) =>
      (' ' + r.question.toLowerCase().replace(/[^\p{L}\d]+/gu, ' ') + ' ').includes(' ' + w + ' '),
    )
  for (let i = 0; i < graph.nodes.length; i++) {
    const started = performance.now()
    const lang = (c.locale as Locale | undefined) ?? r.locale ?? locale()
    const n = graph.nodes.find((n) => n.id === r.cursor)!
    const { kind, mock, setting } = n
    if (command === 'run' && n.breakpoint && !['Breakpoint', 'Waiting'].includes(r.status)) {
      r.status = 'Breakpoint'
      break
    }
    if (kind === 'Human Approval' && !['approve', 'reject'].includes(command)) {
      r.status = 'Approval'
      break
    }
    if (kind === 'Wait' && r.status !== 'Waiting') {
      r.status = 'Waiting'
      break
    }
    const input = r.trace.length ? { ...c } : { message: r.question }
    let port: Port = 'next',
      output = 'Simulated · ' + kind
    r.status = 'Paused'
    if (kind === 'Human Approval') {
      c.approved = command === 'approve'
      if (!c.approved) r.status = 'Rejected'
      output = c.approved ? 'Approved' : 'Rejected'
    } else if (kind === 'Policy Node' && !safe) {
      r.status = 'Blocked'
      output = 'Read-only policy denied this request.'
    } else if (ports(kind).length === 2) {
      const yes = mock
        ? /^(true|yes)$/i.test(mock)
        : [Boolean(c.invoice), safe && c.intent === 'Inquiry', c.found, c.approved][
            controls.indexOf(setting)
          ]
      port = yes ? 'yes' : 'no'
      output = String(Boolean(yes))
    } else if (mock) {
      c.value = mock
      output = mock
    } else if (kind === 'Set Variable') {
      output = setting === 'Capture message' ? r.question : setting
      c.message = output
    } else if (kind === 'Code' && setting === 'Extract invoice') {
      c.invoice = invoice
      output = invoice || 'Missing or ambiguous number'
    } else if (['Agent', 'LLM', 'Multi-agent'].includes(kind)) {
      c.locale = n.answerLocal === false ? 'en-US' : r.locale
      c.intent = safe ? 'Inquiry' : 'Review'
      output = c.intent + ' · simulated'
    } else if (['Workflow', 'Tool', 'Business Object Function'].includes(kind)) {
      if (!safe || c.invoice !== invoice || c.intent !== 'Inquiry') {
        r.status = 'Blocked'
        output = 'Read-only inquiry required.'
      } else {
        const item = catalog.invoices[invoice as keyof typeof catalog.invoices]
        c.found = !!item
        c.value = output = item
          ? [invoice, ...Object.values(item).map((v) => invoiceText(v, lang))].join(' · ')
          : languages[lang].absent.replace('{id}', invoice)
      }
    } else if (kind === 'Code') c.answer = output = String(c.value ?? 'No matching invoice.')
    else if (['Send Email', 'Vector DB Writer', 'External REST'].includes(kind) && !c.approved) {
      r.status = 'Blocked'
      output = 'Human approval required.'
    }
    if (kind === 'Return') {
      r.status = 'Completed'
      r.answer = output = String(mock || invoiceText(setting, lang) || c.answer || c.value || 'Done')
      r.cursor = ''
    }
    r.trace.push({
      id: n.id,
      title: n.title,
      kind,
      input,
      output,
      context: { ...c },
      port,
      mocked: !!mock,
      durationMs: performance.now() - started,
    })
    if (finished(r)) break
    r.cursor = graph.links.find((l) => l.source === n.id && l.port === port)!.target
    if (command === 'step') break
    command = 'run'
  }
  return r
}
