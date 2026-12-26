import {
  Activity,
  ChartNoAxesCombined,
  Users,
  Landmark,
  ShoppingCart,
  ReceiptText,
  HeartPulse,
  Factory,
  Database,
  type LucideIcon,
} from 'lucide-react'
import { newId } from '../workflow'

export const agents = {
  operations: {
    name: 'Operations Activities',
    module: 'SCM',
    icon: Activity,
    tone: 'blue',
    prompt: 'Compare order demand with production capacity and flag shortfalls.',
    terms: /operation|capacity|demand|production|scm|vận hành|công suất/i,
  },
  sales: {
    name: 'Sales Pipeline',
    module: 'CX',
    icon: ChartNoAxesCombined,
    tone: 'purple',
    prompt: 'Summarize the sales pipeline and deal risks by stage.',
    terms: /sales|pipeline|deal|\bcx\b|doanh thu|bán hàng/i,
  },
  workforce: {
    name: 'Workforce Readiness',
    module: 'HCM',
    icon: Users,
    tone: 'mint',
    prompt: 'Review staffing coverage, certification and team readiness.',
    terms: /workforce|talent|staff|hcm|nhân sự|nhân lực/i,
  },
  finance: {
    name: 'Finance Planning',
    module: 'ERP',
    icon: Landmark,
    tone: 'gold',
    prompt: 'Track actual revenue versus plan and identify forecast gaps.',
    terms: /financ|revenue|budget|erp|tài chính/i,
  },
  benefits: {
    name: 'Benefits Analyst',
    module: 'HCM',
    icon: HeartPulse,
    tone: 'mint',
    prompt: 'Monitor enrollment progress and pending benefits cases.',
    terms: /benefit|phúc lợi/i,
  },
  sourcing: {
    name: 'Strategic Sourcing',
    module: 'SCM',
    icon: ShoppingCart,
    tone: 'blue',
    prompt: 'Monitor supplier coverage, sourcing events and delivery performance.',
    terms: /sourc|supplier|procurement|cung ứng/i,
  },
  payables: {
    name: 'Accounts Payable',
    module: 'ERP',
    icon: ReceiptText,
    tone: 'purple',
    prompt: 'Surface payment exceptions and due invoices.',
    terms: /payable|invoice|thanh toán|hóa đơn/i,
  },
  industry: {
    name: 'Industry Operations',
    module: 'Industry',
    icon: Factory,
    tone: 'gold',
    prompt: 'Track plant utilization and maintenance events.',
    terms: /industr|manufactur|plant|nhà máy/i,
  },
  intelligence: {
    name: 'Data Intelligence',
    module: 'OCI',
    icon: Database,
    tone: 'blue',
    prompt: 'Show refresh health and quality checks for enterprise datasets.',
    terms: /intelligence|data|analytics|dữ liệu/i,
  },
} satisfies Record<
  string,
  { name: string; module: string; icon: LucideIcon; tone: string; prompt: string; terms: RegExp }
>
export type Kind = keyof typeof agents
export const kinds = Object.keys(agents) as Kind[]
export const example = {
  demand: [52, 58, 55, 67, 66, 76, 81, 78, 90, 96, 101, 112],
  capacity: [65, 66, 67, 72, 71, 74, 76, 79, 79, 83, 87, 90],
  pipeline: [44, 32, 28, 16],
  readiness: [94, 87, 95],
  actual: [42, 56, 48, 69, 64, 81],
  target: [40, 48, 54, 57, 68, 75],
  benefits: [95, 14],
  sourcing: [92, 6],
  payables: [97, 23],
  industry: [83, 4],
  intelligence: [99, 1],
}
export type Metrics = typeof example
export type Tile = { id: string; kind: Kind; name: string; prompt: string; wide: boolean }
export type StepKind = 'Preserve' | 'Navigate' | 'Send command' | 'Refresh'
export type Step = { id: string; kind: StepKind; value: string }
export type Action = { id: string; name: string; steps: Step[] }
export const formats = ['PowerPoint', 'PDF', 'Email', 'Text', 'Podcast'] as const
export type Format = (typeof formats)[number]
export type Template = {
  id: string
  name: string
  format: Format
  instruction: string
  recipient: string
}
export type Page = {
  id: string
  title: string
  subtitle: string
  columns: 1 | 2
  summary: boolean
  summarySlot: number
  pattern: 'Dashboard' | 'Briefing'
  tiles: Tile[]
}
export type StudioApp = {
  id: string
  name: string
  code: string
  description: string
  roles: string[]
  ask: string
  summaryPrompt: string
  pages: Page[]
  actions: Action[]
  templates: Template[]
  live: boolean
  showComms: boolean
  showPriority: boolean
  showAsk: boolean
}
export type Mode = 'Build' | 'Preview' | 'Published'
export type ChatLine = { from: 'me' | 'studio'; text: string; linked?: Kind[] }
export type Project = {
  app: StudioApp
  chat: ChatLine[]
  released?: StudioApp
  version: number
  decisions: Record<string, string>
}
export const patterns = ['Dashboard', 'Briefing'] as const
export const presets: { name: string; description: string; kinds: Kind[] }[] = [
  {
    name: 'Executive Command Center',
    description:
      'Monitor business performance, flag risks and coordinate decisions across Fusion applications.',
    kinds: ['operations', 'sales', 'workforce', 'finance'],
  },
  {
    name: 'Sales Command Center',
    description: 'Monitor revenue and pipeline performance.',
    kinds: ['sales', 'finance'],
  },
  {
    name: 'Talent Review Workspace',
    description: 'Review staffing, training and benefits across teams.',
    kinds: ['workforce', 'benefits'],
  },
  {
    name: 'Supply Chain Control',
    description: 'Track capacity, suppliers and production.',
    kinds: ['operations', 'sourcing', 'industry'],
  },
  {
    name: 'Finance Workspace',
    description: 'Review forecasts, budgets and payments.',
    kinds: ['finance', 'payables'],
  },
  {
    name: 'Data Intelligence',
    description: 'Monitor data health and operational indicators.',
    kinds: ['intelligence', 'operations'],
  },
]
export function tile(kind: Kind): Tile {
  return { id: newId(), name: agents[kind].name, prompt: agents[kind].prompt, kind, wide: false }
}
export function makePage(title: string, types: Kind[]): Page {
  return {
    id: newId(),
    title,
    subtitle: 'Business performance at a glance',
    columns: 2,
    summarySlot: 0,
    pattern: 'Dashboard',
    summary: !!types.length,
    tiles: types.map(tile),
  }
}
export function codeFor(title: string) {
  return (
    title
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 42) || 'APP'
  )
}
export function project(preset?: (typeof presets)[number]): Project {
  const title = preset?.name || 'Untitled application'
  const page = makePage(title, preset?.kinds || [])
  const app: StudioApp = {
    id: newId(),
    name: title,
    code: codeFor(title),
    description: preset?.description || '',
    roles: ['Executive', 'Operations Manager'],
    live: false,
    ask: 'Answer business questions using the agents on this page. Identify the most important exception first.',
    summaryPrompt: 'Summarize key performance changes and the highest priority risk.',
    showComms: true,
    showPriority: true,
    showAsk: true,
    pages: [page],
    actions: [
      {
        id: newId(),
        name: 'Prepare executive update',
        steps: [
          { kind: 'Preserve', value: 'Current page', id: newId() },
          { kind: 'Navigate', value: page.id, id: newId() },
          { kind: 'Refresh', value: 'Workspace', id: newId() },
          { kind: 'Send command', value: 'Draft update', id: newId() },
        ],
      },
    ],
    templates: [
      {
        id: newId(),
        name: 'Executive summary',
        format: 'Email',
        instruction: 'Start with the most urgent issue. Include the key metrics and a clear next step.',
        recipient: '',
      },
      {
        id: newId(),
        name: 'Weekly business review',
        format: 'PowerPoint',
        instruction: 'Use one slide per business area with a concise recommendation.',
        recipient: '',
      },
    ],
  }
  const chat: ChatLine[] = preset
    ? [
        {
          from: 'me',
          text:
            preset === presets[0]
              ? 'Build an executive dashboard for operations, sales, workforce and finance. Highlight risks and priority actions.'
              : preset.description,
        },
        {
          from: 'studio',
          text: `I created your ${title} with ${page.tiles.length} Fusion agents.`,
          linked: preset.kinds,
        },
      ]
    : [
        {
          from: 'studio',
          text: 'What would you like to build? Describe the business goal or select a Fusion agent.',
        },
      ]
  return { app, chat, version: 0, decisions: {} }
}
export function move<T>(list: T[], from: number, to: number) {
  if (from === to || from < 0 || to < 0 || to >= list.length) return list
  const next = [...list]
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}
export const sum = (arr: number[]) => arr.reduce((a, b) => a + b, 0)
export const last = (arr: number[]) => arr[arr.length - 1]
export const percent = (x: number) => Math.round(x * 10) / 10
export const otherMetrics = {
  benefits: ['Enrollment', 'open cases'],
  sourcing: ['On-time delivery', 'active events'],
  payables: ['Invoices matched', 'exceptions'],
  industry: ['Plant utilization', 'maintenance events'],
  intelligence: ['Quality score', 'failed refreshes'],
}
export function insights(kind: Kind, data: Metrics) {
  const demand = last(data.demand),
    capacity = last(data.capacity),
    income = last(data.actual),
    goal = last(data.target)
  switch (kind) {
    case 'operations':
      return {
        title: 'Production capacity cannot meet current demand',
        value: `Demand of ${demand}k units vs. ${capacity}k available capacity.`,
        risk: demand > capacity,
        action: 'Review capacity plan',
      }
    case 'sales':
      return {
        title: 'Review early-stage pipeline',
        value: `$${sum(data.pipeline)}M in open sales opportunities.`,
        risk: data.pipeline[0] > sum(data.pipeline) / 2,
        action: 'Review pipeline',
      }
    case 'workforce':
      return {
        title: 'Close workforce readiness gaps',
        value: `${percent(sum(data.readiness) / 3)}% workforce readiness across three measures.`,
        risk: sum(data.readiness) < 270,
        action: 'Review workforce',
      }
    case 'finance':
      return {
        title: 'Revenue is below plan',
        value: `$${income}M revenue against a $${goal}M plan.`,
        risk: income < goal,
        action: 'Review forecast',
      }
    default:
      return {
        title: agents[kind].name + ' needs attention',
        value: `${otherMetrics[kind][0]} at ${data[kind][0]}% with ${data[kind][1]} ${otherMetrics[kind][1]}.`,
        risk: data[kind][0] < 90,
        action: 'Review exceptions',
      }
  }
}
export function priorities(page: Page, data: Metrics) {
  return page.tiles
    .map((t) => {
      const info = insights(t.kind, data)
      return {
        ...info,
        id: t.id,
        name: t.name,
        kind: t.kind,
        score: info.risk ? (t.kind === 'operations' ? 100 : 85) : 35,
      }
    })
    .sort((a, b) => b.score - a.score)
}
export function overview(page: Page, data: Metrics) {
  const items = priorities(page, data)
  const risk = items.find((i) => i.risk)
  return {
    risk: !!risk,
    title: risk?.title || (items.length ? 'Business performance is on track' : 'No agents connected'),
    text: [...(risk ? [risk] : []), ...items.filter((i) => i !== risk)]
      .slice(0, 2)
      .map((i) => i.value)
      .join(' '),
  }
}
export function localAnswer(input: string, page: Page, data: Metrics, build: boolean) {
  const matches = kinds.filter((k) => agents[k].terms.test(input))
  const relevant = matches.length ? matches : page.tiles.map((t) => t.kind)
  const add =
    build &&
    !/^(what|which|how|why|show|list|tại sao|bao nhiêu)\b/i.test(input.trim()) &&
    !input.trim().endsWith('?')
  const removed = add && /\b(remove|delete)\b|xóa/i.test(input) ? matches : []
  const added =
    add && !removed.length
      ? (!matches.length && !page.tiles.length && /executive|dashboard|tổng quan/i.test(input)
          ? presets[0].kinds
          : matches
        ).filter((k) => !page.tiles.some((t) => t.kind === k))
      : []
  const risks = relevant.map((k) => insights(k, data)).filter((x) => x.risk)
  if (
    /risk|priority|rủi ro|khẩn cấp/i.test(input) &&
    !added.length &&
    !removed.length &&
    relevant.length
  ) {
    return {
      text:
        risks.map((i) => i.title + '. ' + i.value + ' ' + i.action + '.').join('\n') ||
        'No active risks for these agents.',
      added,
      removed,
    }
  }
  const text = removed.length
    ? 'Updated the workspace.'
    : added.length
      ? 'I added these agents to your workspace.'
      : relevant.length
        ? relevant.map((k) => insights(k, data).value).join(' ')
        : 'Choose an agent or describe a business area such as sales, finance or staffing.'
  return { text, added, removed }
}
export function validate(app: StudioApp) {
  if (!app.name.trim() || !/^[A-Z][A-Z0-9_]{0,49}$/.test(app.code))
    return 'Enter an app name and a code starting with a letter. Use uppercase letters, numbers or underscores.'
  if (!app.roles.length) return 'Select at least one security role.'
  if (app.showAsk && !app.ask.trim()) return 'Provide an Ask Oracle prompt.'
  if (app.pages.some((p) => p.summary) && !app.summaryPrompt.trim()) return 'Provide a summary prompt.'
  if (
    !app.templates.length &&
    app.actions.some((a) => a.steps.some((s) => s.kind === 'Send command' && s.value === 'Draft update'))
  )
    return 'Add a template for the Draft update command.'
  if (
    app.pages.some(
      (p) =>
        !p.title.trim() || !p.tiles.length || p.tiles.some((t) => !t.name.trim() || !t.prompt.trim()),
    )
  )
    return 'Every page needs a title and a configured agent.'
  if (
    app.actions.some(
      (a) =>
        !a.name.trim() ||
        !a.steps.length ||
        a.steps.some((s) => s.kind === 'Navigate' && !app.pages.some((p) => p.id === s.value)),
    )
  )
    return 'Check action names, steps and navigation destinations.'
  if (app.templates.some((t) => !t.name.trim() || !t.instruction.trim()))
    return 'Every template needs a name and generation instructions.'
  return ''
}
