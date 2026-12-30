import { patternSchema, areas, topicFor } from './areaData'
import { graphSchema, inspectGraph } from './control'
import { bindingSchema } from './source'
import { teamSchema, configError } from './teams'
import { z } from 'zod'
export const registry = {
  ERP: ['Financial', 'Cash Flow', 'Budget', 'Invoice', 'Cost Intelligence'],
  SCM: ['Inventory', 'Procurement', 'Forecasting', 'Logistics', 'Wastage'],
  HCM: ['Recruitment', 'Payroll', 'Workforce', 'Attendance', 'Performance'],
  CX: ['Sales', 'Marketing', 'Customer Service', 'Retention', 'Revenue'],
} as const
export const domains = Object.keys(registry) as (keyof typeof registry)[]
export const agentNames = Object.values(registry).flat()
export const kinds = [
  'KPI Card',
  'Insight Card',
  'Summary Card',
  'Alert Card',
  'Line Chart',
  'Bar Chart',
  'Donut Chart',
  'Area Chart',
  'Forecast Chart',
  'Heatmap',
  'Data Table',
  'Record List',
  'Record Detail',
  'Timeline',
  'Workflow Flow',
  'Progress Tracker',
  'Priority List',
  'Approval Card',
  'Recommendation Card',
  'Action Panel',
  'Message List',
  'Change List',
  'Sankey',
  'Artifacts Review',
  'Multicard',
] as const
export const displays = [
  'Chart',
  'Card',
  'Message List',
  'Change List',
  'Record',
  'Multi Record',
  'Sankey',
  'Artifacts Review',
  'Multicard',
] as const
export type Display = (typeof displays)[number]
export function displayType(kind: (typeof kinds)[number]): Display {
  switch (kind) {
    case 'KPI Card':
    case 'Insight Card':
    case 'Summary Card':
    case 'Alert Card':
    case 'Progress Tracker':
    case 'Approval Card':
    case 'Action Panel':
    case 'Recommendation Card':
      return 'Card'
    case 'Line Chart':
    case 'Area Chart':
    case 'Donut Chart':
    case 'Bar Chart':
    case 'Heatmap':
    case 'Forecast Chart':
    case 'Workflow Flow':
      return 'Chart'
    case 'Record Detail':
      return 'Record'
    case 'Priority List':
    case 'Record List':
    case 'Data Table':
      return 'Multi Record'
    case 'Timeline':
      return 'Change List'
    default:
      return kind
  }
}
export const outreachFormats = ['Email', 'Text', 'PowerPoint', 'PDF'] as const
export const destinations = ['Widget', 'Priority Actions', 'Communications'] as const
export const channels = [
  'Email',
  'SMS',
  'Text',
  'PDF',
  'PowerPoint',
  'In-App Notification',
  'Microsoft Teams',
  'Slack',
  'Zalo OA',
  'Webhook',
  'Agent-to-Agent',
] as const
const baseSteps = ['Trigger', 'Agent', 'Condition', 'Approval', 'API action'] as const
export const actionSteps = ['Preserve', 'Navigate', 'Command', 'Refresh'] as const
export const steps = [...baseSteps, 'LLM', ...actionSteps] as const
export const roles = ['CEO', 'COO', 'CFO', 'Store Manager'] as const
export const models = ['GPT-OSS-120B', 'Gemini', 'OCI Generative AI'] as const
export const sources = ['Vietnam retail network', 'Hồ Chí Minh City', 'Hà Nội', 'Đà Nẵng'] as const
export const bindings = [
  'Inventory',
  'Sales',
  'Workforce',
  'Financial',
  'Operations',
  'Service',
] as const
export const domainOf = (id: string) => domains.find((d) => registry[d].some((name) => name === id))!
export const defaultBinding = (id: string): Binding =>
  id === 'Customer Service'
    ? 'Service'
    : id === 'Logistics'
      ? 'Operations'
      : ({ SCM: 'Inventory', ERP: 'Financial', HCM: 'Workforce', CX: 'Sales' } as const)[domainOf(id)]
export const uid = () =>
  Array.from(crypto.getRandomValues(new Uint32Array(3)))
    .map((n) => n.toString(36))
    .join('')
export const zone = 'Asia/Ho_Chi_Minh'
export const stamp = (time: number) =>
  new Intl.DateTimeFormat('vi-VN', {
    timeZone: zone,
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(time)
export const label = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .toLowerCase()
export const choice = z.enum(agentNames)
const text = z.string().trim().min(1)
export const resultSchema = z
  .object({
    agent: choice,
    metric: z.enum([...bindings, 'Data Table']),
    value: z.number(),
    unit: text,
    insight: text,
    source: text,
    risk: z.boolean(),
  })
  .strict()
export const outputSchema = JSON.stringify(z.toJSONSchema(resultSchema), null, 2)
export const agentSchema = z.object({
  id: choice,
  name: text,
  description: text,
  task: text,
  prompt: text,
  model: z.enum(models),
  documents: z.array(z.string()),
  knowledge: z.string(),
  vector: z.boolean(),
  tools: z.array(z.string()),
  memory: z.boolean(),
  roles: z.array(z.string()).min(1),
  schema: text,
  permissions: z.array(z.enum(kinds)).optional(),
})
export const widgetSchema = z.object({
  layerId: text.optional(),
  topicId: text.optional(),
  pattern: patternSchema.optional(),
  id: text,
  kind: z.enum(kinds),
  table: bindingSchema.optional(),
  actionId: text.optional(),
  orchestration: z.enum(['Workflow', 'Supervisor Team']).optional(),
  outreach: z
    .discriminatedUnion('mode', [
      z.object({ mode: z.literal('Agent-generated'), channel: z.enum(outreachFormats) }),
      z.object({ mode: z.literal('App-defined'), messageId: text }),
    ])
    .optional(),
  title: text,
  agent: choice,
  binding: z.enum(bindings),
  prompt: text,
  span: z.number().int().min(3).max(12),
  height: z.number().min(200).max(500),
})
export const communication = z.object({
  id: text,
  title: text,
  channel: z.enum(channels),
  recipients: z.array(text).min(1),
  instructions: text,
  content: z.string(),
  description: z.string().max(1000).optional(),
  applicable: z.array(choice).optional(),
  template: z.string().optional(),
})
export const nodeSchema = z.object({
  id: text,
  type: z.enum(steps),
  title: text,
  x: z.number(),
  y: z.number(),
  agent: choice,
  inputWidget: text.optional(),
  destination: z.enum(destinations).optional(),
  threshold: z.number().min(0),
  command: z.enum(['Draft transfer', 'Request staffing', 'Prepare brief']),
  retry: z.number().min(0).max(3).int(),
  trigger: z.enum(['Manual', 'Schedule', 'Low stock']),
  role: z.enum(roles),
})
export const edgeSchema = z.object({ id: text, source: text, target: text })
export const actionSchema = z.object({
  id: text,
  name: text,
  nodes: z.array(nodeSchema).min(1),
  edges: z.array(edgeSchema),
})
export type Action = z.infer<typeof actionSchema>
export const templateSchema = z.object({
  id: text,
  name: text,
  code: z.string().regex(/^[A-Z][A-Z0-9_]{1,59}$/),
  type: z.enum(['Email', 'Text', 'PDF', 'PowerPoint']),
  updated: z.number(),
  published: z.boolean(),
  recipients: z.boolean(),
  subject: z.boolean(),
  sections: z
    .array(
      z.object({
        id: text,
        content: z.string().max(4000),
        static: z.boolean(),
        fill: z.boolean(),
        editable: z.boolean(),
        presentation: z.boolean(),
      }),
    )
    .min(1)
    .max(20),
})
export type DocumentTemplate = z.infer<typeof templateSchema>
export const definition = z.object({
  businessPanels: z
    .object({
      domain: z.enum(['erp', 'scm', 'talent', 'cx']),
      ids: z.array(text.nullable()).max(4),
    })
    .optional(),
  business: z.enum(['erp', 'scm', 'talent', 'cx']).optional(),
  documents: z.array(templateSchema).optional(),
  connectors: z
    .array(
      z.object({
        id: text,
        name: text,
        provider: z.enum(['GitHub', 'Hugging Face', 'File', 'ORDS', 'HCM']),
        description: z.string().max(500),
      }),
    )
    .optional(),
  policyModel: z
    .object({
      name: text,
      code: text,
      prompt: text,
      functions: z.array(z.object({ name: text, prompt: text })),
      roles: z.array(z.enum(roles)),
      published: z.boolean(),
    })
    .optional(),
  control: graphSchema.optional(),
  flowId: z.string().max(64).optional(),
  flowEdited: z.number().optional(),
  library: z
    .array(z.object({ id: z.string().max(64), graph: graphSchema, edited: z.number() }))
    .max(50)
    .optional(),
  subtitle: z.string().optional(),
  askEnabled: z.boolean().optional(),
  askPrompt: z.string().optional(),
  summaryFocus: z.enum(['Priority', 'Risk', 'Opportunity']).optional(),
  summaryPrompt: z.string().optional(),
  suggest: z.boolean().optional(),
  teams: z.array(teamSchema).optional(),
  actions: z.array(actionSchema).optional(),
  id: text,
  name: text,
  code: z.string().regex(/^[A-Z][A-Z0-9_]{1,59}$/),
  description: text,
  domain: text,
  source: z.enum(sources),
  summary: z.boolean(),
  columns: z.number().int().min(1).max(3),
  refresh: z.number().min(0),
  roles: z.array(z.enum(roles)).min(1),
  agents: z.array(agentSchema).length(20),
  widgets: z.array(widgetSchema).min(1),
  comms: z.array(communication),
  nodes: z.array(nodeSchema).min(1),
  edges: z.array(edgeSchema),
  schedule: z.string().regex(/^\d\d:\d\d$/),
})
export type Agent = z.infer<typeof agentSchema>
export type Binding = (typeof bindings)[number]
export type Widget = z.infer<typeof widgetSchema>
export type Channel = (typeof channels)[number]
export type Message = z.infer<typeof communication>
export type Step = z.infer<typeof nodeSchema>
export type App = z.infer<typeof definition>
export type Role = (typeof roles)[number]
export type Output = z.infer<typeof resultSchema>
export const pages = [
  'erp',
  'scm',
  'talent',
  'cx',
  'home',
  'policy',
  'credentials',
  'approvals',
  'monitor',
  'actions',
  'generate',
  'builder',
  'resources',
  'marketplace',
  'agents',
  'teams',
  'workflows',
  'designer',
  'apps',
  'documents',
  'connectors',
  'management',
  'policies',
  'models',
  'systems',
  'workspace',
  'preview',
] as const
export type Screen = (typeof pages)[number]
export const makeAgent = (id: Agent['id']): Agent => ({
  id,
  name: id + ' Agent',
  description: domainOf(id) + ' · Vietnam retail',
  task: 'Monitor ' + id.toLowerCase() + ' performance and exceptions.',
  prompt:
    'Summarize the current metric, flag risks and recommend the next action. Use only the selected retail snapshot.',
  model: 'GPT-OSS-120B',
  documents: ['Retail operating policy'],
  knowledge: '',
  vector: true,
  tools: ['Read retail snapshot', 'Read bound table'],
  memory: false,
  roles: [...roles],
  schema: outputSchema,
})
export function makeWidget(
  agent: Agent['id'],
  kind: Widget['kind'],
  title = agent + ' · ' + kind,
): Widget {
  return {
    id: uid(),
    agent,
    title,
    kind,
    span: 6,
    height: 258,
    binding: defaultBinding(agent),
    prompt: 'Show the main metric, trend and exceptions.',
  }
}
export function makeNode(type: Step['type'], index: number): Step {
  return {
    id: uid(),
    type,
    x: 50 + index * 232,
    y: 170,
    title: {
      Preserve: 'Preserve insight',
      Navigate: 'Navigate to widget',
      Command: 'Prepare brief',
      Refresh: 'Refresh data',
      Trigger: 'Inventory alert',
      Agent: 'Check inventory',
      LLM: 'Summarize insights',
      Condition: 'Stock risk threshold',
      Approval: 'Review transfer',
      'API action': 'Draft transfer',
    }[type],
    agent: 'Inventory',
    threshold: 10,
    command: type === 'Command' ? 'Prepare brief' : 'Draft transfer',
    retry: 1,
    trigger: 'Manual',
    role: 'COO',
  }
}
export const newMessage = (channel: Channel, title: string, recipient = 'COO'): Message => ({
  id: uid(),
  channel,
  title,
  recipients: [recipient],
  instructions: 'Summarize the key metrics and list the next actions.',
  content: '',
})
export const samplePrompt =
  'Build a retail executive workspace for Vietnam. Monitor inventory, sales pipeline, workforce readiness, operations and financial performance. Prepare a daily brief and approval workflow.'
export const cardDefaults: Record<Binding, [Widget['kind'], string]> = {
  Inventory: ['Area Chart', 'Inventory Intelligence'],
  Sales: ['Bar Chart', 'Sales Pipeline'],
  Workforce: ['Donut Chart', 'Workforce Readiness'],
  Financial: ['Line Chart', 'Financial Planning'],
  Operations: ['Progress Tracker', 'Operations Activities'],
  Service: ['Message List', 'Service Health'],
}
export function createApp(
  name = 'Retail Executive Workspace',
  selected: Agent['id'][] = ['Inventory', 'Sales', 'Workforce', 'Financial', 'Logistics'],
  source: App['source'] = sources[0],
  description = 'Monitor retail performance, manage stock risks and coordinate decisions across Vietnam.',
  domain = 'All modules',
): App {
  const nodes = baseSteps.map(makeNode)
  if (selected.length && !selected.includes('Inventory')) {
    nodes[1].agent = selected[0]
    nodes[1].title = 'Check ' + selected[0].toLowerCase()
    nodes[0].title = 'Workspace review'
    nodes[2].title = 'Review threshold'
    nodes[2].threshold = 0
    nodes[3].title = 'Review brief'
    nodes[4].command = 'Prepare brief'
    nodes[4].title = 'Prepare brief'
  }
  const widgets = selected.map((id) => {
    const [kind, title] = cardDefaults[defaultBinding(id)]
    return makeWidget(
      id,
      kind,
      ['Inventory', 'Sales', 'Workforce', 'Financial', 'Logistics', 'Customer Service'].includes(id)
        ? title
        : id + ' overview',
    )
  })
  if (widgets.length % 2) widgets[widgets.length - 1].span = 12
  return {
    id: uid(),
    name,
    code: label(name)
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^[^A-Z]+/, '')
      .slice(0, 60)
      .padEnd(2, 'X'),
    description,
    subtitle: '',
    askEnabled: true,
    askPrompt: 'Ask Oracle',
    summaryFocus: 'Priority',
    summaryPrompt: 'Highlight the most important changes and next steps.',
    suggest: true,
    teams: [],
    actions: [],
    domain,
    source,
    summary: true,
    columns: 2,
    refresh: 0,
    roles: [...roles],
    agents: agentNames.map(makeAgent),
    widgets,
    comms: [
      newMessage('Email', 'Daily executive brief', 'CEO'),
      newMessage('PDF', 'Inventory risk report'),
      newMessage('PowerPoint', 'Board presentation', 'CFO'),
    ],
    nodes,
    edges: nodes.slice(1).map((node, i) => ({ id: uid(), source: nodes[i].id, target: node.id })),
    schedule: '08:00',
  }
}
export function ordered(app: App) {
  const start = app.nodes.filter((n) => n.type === 'Trigger')
  if (start.length !== 1) throw new Error('Use one trigger to start this workflow.')
  if (
    app.edges.some(
      (e) => !app.nodes.some((n) => n.id === e.source) || !app.nodes.some((n) => n.id === e.target),
    )
  )
    throw new Error('Check disconnected nodes.')
  const list: Step[] = []
  let cursor: Step | undefined = start[0]
  let cleared = false
  let preserved = false
  if (
    new Set(app.nodes.map((n) => n.id)).size !== app.nodes.length ||
    app.edges.length !== app.nodes.length - 1 ||
    app.edges.some((e) => e.target === start[0].id)
  )
    throw Error('Connect every node to the trigger.')
  while (cursor) {
    const node: Step = cursor
    if (list.some((n) => n.id === node.id)) throw new Error('Remove the loop in the workflow.')
    if (node.type === 'Preserve') {
      preserved = true
      cleared = false
    }
    if ((node.type === 'Navigate' || node.type === 'Command') && !preserved)
      throw Error('Preserve the insight before navigating or issuing a command.')
    if (node.type === 'Approval') cleared = true
    if (node.type === 'Command' && !cleared) throw Error('Place a human approval before each command.')
    if (node.type === 'API action' && !cleared)
      throw new Error('Place an approval before every API action.')
    if (node.type === 'Command' || node.type === 'API action') cleared = false
    list.push(node)
    const next = app.edges.filter((e) => e.source === node.id)
    if (next.length > 1)
      throw new Error('Use one outgoing connection per step. A false condition ends the run.')
    cursor = app.nodes.find((n) => n.id === next[0]?.target)
  }
  if (list.length !== app.nodes.length) throw new Error('Connect every node to the trigger.')
  return list
}
export function check(app: App) {
  const parsed = definition.safeParse(app)
  if (!parsed.success) return parsed.error.issues.map((i) => i.path.join(' › ') + ' · ' + i.message)
  const issues: string[] = app.control ? inspectGraph(app.control) : []
  if (new Set(app.agents.map((a) => a.id)).size !== agentNames.length)
    issues.push('Each Fusion agent must be represented once.')
  for (const entries of [
    app.widgets,
    app.nodes,
    app.edges,
    app.comms,
    app.actions ?? [],
    app.teams ?? [],
  ]) {
    if (new Set(entries.map((e) => e.id)).size !== entries.length)
      issues.push('Use unique identifiers for application elements.')
  }
  try {
    ordered(app)
  } catch (e) {
    issues.push(String(e))
  }
  for (const w of app.widgets)
    if (
      (w.topicId !== undefined &&
        (!w.layerId ||
          !w.topicId.startsWith(app.business + '.') ||
          topicFor(w.topicId)?.layerId !== w.layerId)) ||
      (w.layerId &&
        (!app.business ||
          w.table ||
          !areas(app.business).some((a) => a.id === w.layerId && a.agent === w.agent)))
    )
      issues.push('Check the business layer and its assigned agent.')
  if (app.businessPanels) {
    const ids = app.businessPanels.ids.filter((id) => id !== null)
    if (
      app.businessPanels.domain !== app.business ||
      ids.length !== new Set(ids).size ||
      ids.some((id) => !app.widgets.some((w) => w.id === id))
    )
      issues.push('Check the workspace section links.')
  }
  for (const w of app.widgets) {
    const agent = app.agents.find((a) => a.id === w.agent)
    if (agent?.permissions && !agent.permissions.includes(w.kind))
      issues.push(w.title + ' · ' + w.kind + ' is disabled in widget permissions.')
    const route = w.outreach
    if (
      route?.mode === 'App-defined' &&
      !app.comms.some(
        (m) =>
          m.id === route.messageId &&
          outreachFormats.some((f) => f === m.channel) &&
          (!m.applicable?.length || m.applicable.includes(w.agent)),
      )
    )
      issues.push(w.title + ' · Choose an applicable communication.')
    if (w.actionId && !app.actions?.some((a) => a.id === w.actionId))
      issues.push(w.title + ' · Choose an existing action.')
  }
  for (const team of app.teams ?? []) {
    if (
      team.release &&
      (configError(team.release) ||
        team.release.workers.some(
          (w) => w !== team.release?.template && !app.agents.some((a) => a.id === w),
        ))
    )
      issues.push('Check the team release · ' + team.release.name)
  }
  for (const action of app.actions ?? []) {
    try {
      ordered({ ...app, nodes: action.nodes, edges: action.edges })
    } catch (e) {
      issues.push(action.name + ' · ' + String(e))
    }
  }
  for (const node of [...app.nodes, ...(app.actions ?? []).flatMap((a) => a.nodes)]) {
    if (
      (node.type === 'Agent' || node.type === 'LLM') &&
      node.inputWidget &&
      !app.widgets.some((w) => w.id === node.inputWidget && w.table && w.agent === node.agent)
    )
      issues.push(node.title + ' · Choose a valid table for this agent in Workflows.')
  }
  for (const a of app.agents) {
    try {
      const s = JSON.parse(a.schema)
      if (
        s.type !== 'object' ||
        !s.properties ||
        !Array.isArray(s.required) ||
        Object.keys(resultSchema.shape).some(
          (k) =>
            s.properties[k]?.type !== JSON.parse(outputSchema).properties[k].type ||
            !s.required.includes(k),
        )
      )
        throw Error()
    } catch {
      issues.push(a.name + ' · Restore the required output fields in Output.')
    }
  }
  return issues
}
export function saveFile(name: string, data: string, mime = 'application/json') {
  const url = URL.createObjectURL(new Blob([data], { type: mime }))
  const el = document.createElement('a')
  el.href = url
  el.download = name
  el.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
