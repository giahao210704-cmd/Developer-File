import type { Node, Edge } from '@xyflow/react'
import {
  BookOpenCheck,
  Database,
  FileCheck2,
  Globe,
  HandCoins,
  HeartPulse,
  ShoppingCart,
  TrendingUp,
  UploadCloud,
  UserCheck,
  Zap,
} from 'lucide-react'

export const modules = ['ERP', 'SCM', 'HCM', 'CX'] as const
export type FusionModule = (typeof modules)[number]
export const environments = ['DEV', 'STAGE', 'PROD'] as const
export type Environment = (typeof environments)[number]
export const skills = {
  trigger: { name: 'Trigger', icon: Zap, color: '#c17a08', bg: '#fff3d6', binding: 'Event name' },
  rest: {
    name: 'Fusion REST Tool',
    icon: Globe,
    color: '#2563db',
    bg: '#e6efff',
    binding: 'Read endpoint',
  },
  rag: {
    name: 'RAG/Vector Context',
    icon: Database,
    color: '#824ac8',
    bg: '#f2eaff',
    binding: 'Vector index',
  },
  approval: {
    name: 'HITL Approval',
    icon: UserCheck,
    color: '#ce591c',
    bg: '#ffecdf',
    binding: 'Approver role',
  },
  write: {
    name: 'Writeback',
    icon: UploadCloud,
    color: '#008273',
    bg: '#dbf5ec',
    binding: 'Update endpoint',
  },
}
export type Kind = keyof typeof skills
export const kinds = Object.keys(skills) as Kind[]
export type StepData = { kind: Kind; label: string; binding: string }
export type Step = Node<StepData, 'step'>
export const agentIcons = { FileCheck2, ShoppingCart, HeartPulse, TrendingUp, HandCoins, BookOpenCheck }
export const models = ['Cohere Command R+', 'Meta Llama 3.3 70B', 'Cohere Command R']
export type Agent = {
  id: string
  name: string
  module: FusionModule
  icon: keyof typeof agentIcons
  system: string
  prompt: string
  model: string
  temperature: number
  requireApproval: boolean
  maskEmail: boolean
  sample: string
  nodes: Step[]
  edges: Edge[]
}
export type Project = { agents: Agent[]; active: string; env: Environment }
export function newId() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) =>
    n.toString(16).padStart(8, '0'),
  ).join('')
}
export const stepWidth = 236
export const stepHeight = 86
export function step(data: StepData, x: number, y: number, id: string): Step {
  return { id, type: 'step', position: { x, y }, data, width: stepWidth, height: stepHeight }
}
export function defaults(kind: Kind): StepData {
  const defaultLabels: Record<Kind, string> = {
    trigger: 'Record submitted',
    rest: 'Fetch record',
    rag: 'Policy documents',
    approval: 'Manager review',
    write: 'Update record',
  }
  return { kind, label: defaultLabels[kind], binding: '' }
}

export function blankAgent(name: string, module: FusionModule, id: string): Agent {
  return {
    id,
    name,
    module,
    icon: 'BookOpenCheck',
    model: models[0],
    temperature: 0.3,
    system: `You are an Oracle Fusion ${module} assistant. Use only verified records and report any missing information.`,
    prompt: 'Review {{record_id}} and summarize the next steps.',
    requireApproval: true,
    maskEmail: true,
    sample: JSON.stringify({ record_id: 'REC-2048', requested_by: 'alex@example.com' }, null, 2),
    nodes: [],
    edges: [],
  }
}

function template(
  id: string,
  name: string,
  module: FusionModule,
  icon: Agent['icon'],
  record: string,
  endpoint: string,
  policy: string,
  role: string,
  code: string,
): Agent {
  const agent = blankAgent(name, module, id)
  const key = record.replaceAll(' ', '_') + '_id'
  const path = endpoint + '/{' + key + '}'
  const title = record[0].toUpperCase() + record.slice(1)
  return {
    ...agent,
    icon,
    system: `You are an AI assistant for Oracle Fusion ${module}. Validate incoming ${record} details against company policies. Flag discrepancies and route the request to the ${role.toLowerCase()} for approval before updating the record.`,
    prompt: `Review ${record} {{${key}}} submitted by {{requested_by}} and check for policy exceptions.`,
    sample: JSON.stringify(
      { [key]: code, requested_by: 'alex@example.com', business_unit: 'US Operations' },
      null,
      2,
    ),
    nodes: [
      step(
        {
          kind: 'trigger',
          label: title + ' submitted',
          binding: `${module}.${key.slice(0, -3)}.submitted`,
        },
        0,
        0,
        'trigger',
      ),
      step({ kind: 'rest', label: `Get ${record} details`, binding: path }, -151, 164, 'rest'),
      step({ kind: 'rag', label: policy, binding: id + '-policies' }, 151, 164, 'rag'),
      step({ kind: 'approval', label: role, binding: role }, 0, 328, 'approval'),
      step({ kind: 'write', label: `Update ${record} status`, binding: path }, 0, 492, 'write'),
    ],
    edges: [
      ['trigger', 'rest'],
      ['trigger', 'rag'],
      ['rest', 'approval'],
      ['rag', 'approval'],
      ['approval', 'write'],
    ].map(([source, target]) => ({ id: source + '-' + target, source, target })),
  }
}

export function initialProject(): Project {
  const agents = [
    template(
      'invoices',
      'Invoice Approval',
      'ERP',
      'FileCheck2',
      'invoice',
      '/fscmRestApi/resources/11.13.18.05/invoices',
      'AP policy documents',
      'Finance manager',
      'INV-10482',
    ),
    template(
      'orders',
      'Purchase Order Review',
      'SCM',
      'ShoppingCart',
      'order',
      '/fscmRestApi/resources/11.13.18.05/purchaseOrders',
      'Procurement policies',
      'Procurement lead',
      'PO-2004',
    ),
    template(
      'benefits',
      'Benefits Analyst',
      'HCM',
      'HeartPulse',
      'enrollment',
      '/hcmRestApi/resources/11.13.18.05/benefitsEnrollments',
      'Employee benefits',
      'HR manager',
      'BEN-3211',
    ),
    template(
      'leads',
      'Lead Qualification',
      'CX',
      'TrendingUp',
      'lead',
      '/crmRestApi/resources/11.13.18.05/leads',
      'Qualification rules',
      'Sales manager',
      'LD-200',
    ),
    template(
      'expenses',
      'Expense Audit',
      'ERP',
      'HandCoins',
      'expense',
      '/fscmRestApi/resources/11.13.18.05/expenseReports',
      'Expense policies',
      'Expense auditor',
      'EXP-189',
    ),
  ]
  return { agents, active: agents[0].id, env: 'DEV' }
}

export function manifest(agent: Agent, environment: Environment) {
  const {
    id,
    name,
    module,
    system,
    prompt,
    model,
    temperature,
    requireApproval,
    maskEmail,
    nodes,
    edges,
  } = agent
  return {
    version: 1,
    environment,
    id,
    name,
    module,
    inference: { model, temperature, system, prompt },
    guardrails: { requireApproval, maskEmail },
    nodes: nodes.map(({ id, position, data }) => ({ id, position, ...data })),
    edges: edges.map(({ source, target }) => ({ source, target })),
  }
}

export function validate(agent: Agent) {
  const { nodes, edges } = agent
  const errors: string[] = []
  if (!agent.name.trim() || !agent.system.trim() || !agent.prompt.trim())
    errors.push('Enter an agent name, system prompt and user prompt.')
  if (nodes.filter((n) => n.data.kind === 'trigger').length !== 1)
    errors.push('Add exactly one Trigger.')
  const incoming = new Map(nodes.map((n) => [n.id, [] as string[]]))
  for (const edge of edges) {
    if (!incoming.has(edge.source) || !incoming.has(edge.target))
      errors.push('Remove connections to missing steps.')
    else incoming.get(edge.target)?.push(edge.source)
  }
  for (const { id, data } of nodes) {
    const name = skills[data.kind].name
    if (!data.label.trim() || !data.binding.trim()) errors.push(`Configure ${name} in Tool Binding.`)
    else if (
      (data.kind === 'rest' || data.kind === 'write') &&
      !/^\/[a-zA-Z0-9{}_.\/-]+$/.test(data.binding)
    )
      errors.push(`${name} needs a relative REST path beginning with /.`)
    if (data.kind !== 'trigger' && !incoming.get(id)?.length) errors.push(`Connect an input to ${name}.`)
    if (data.kind === 'trigger' && incoming.get(id)?.length) errors.push('Trigger cannot have inputs.')
    if (data.kind === 'write' && edges.some((e) => e.source === id))
      errors.push('Writeback must be a final step.')
  }
  // A join waits for every input, so an upstream approval gates the entire join.
  const ordered: Step[] = []
  const visited = new Set<string>()
  const gated = new Set<string>()
  while (ordered.length < nodes.length) {
    const next = nodes.find(
      (n) => !visited.has(n.id) && incoming.get(n.id)?.every((parent) => visited.has(parent)),
    )
    if (!next) {
      errors.push('Remove the cycle from the workflow.')
      break
    }
    if (next.data.kind === 'approval' || incoming.get(next.id)?.some((parent) => gated.has(parent)))
      gated.add(next.id)
    if (agent.requireApproval && next.data.kind === 'write' && !gated.has(next.id))
      errors.push('Connect HITL Approval before Writeback.')
    visited.add(next.id)
    ordered.push(next)
  }
  return { errors: [...new Set(errors)], ordered }
}

export interface Trace {
  steps: { id: string; name: string; detail: string }[]
  waiting?: string
  prompt: string
  error?: string
  rejected?: boolean
}

export function simulate(agent: Agent, approvals: string[] = []): Trace {
  const { errors, ordered } = validate(agent)
  const trace: Trace = { steps: [], prompt: '' }
  if (errors.length) return { ...trace, error: errors.join('\n') }
  try {
    const input: unknown = JSON.parse(agent.sample)
    if (typeof input !== 'object' || !input || Array.isArray(input))
      throw Error('Use a JSON object as input.')
    function value(key: string) {
      if (!Object.hasOwn(input as object, key)) throw Error('Missing input field: ' + key)
      const raw: unknown = (input as Record<string, unknown>)[key]
      const text = typeof raw === 'string' ? raw : JSON.stringify(raw)
      return agent.maskEmail ? text.replace(/[\w.+-]+@[\w.-]+\.[a-z]+/gi, '[masked]') : text
    }
    trace.prompt = agent.prompt.replace(/\{\{([\w.-]+)\}\}/g, (_, key: string) => value(key))
    for (const {
      id,
      data: { kind, binding },
    } of ordered) {
      let detail = binding
      if (kind === 'rest' || kind === 'write') {
        detail =
          (kind === 'rest' ? 'GET ' : 'PATCH ') +
          binding.replace(/\{([\w.-]+)\}/g, (_, key: string) => encodeURIComponent(value(key)))
      }
      if (kind === 'rag') detail = 'Retrieved mock context from ' + binding
      if (kind === 'approval') {
        if (!approvals.includes(id)) return { ...trace, waiting: id }
        detail = 'Approved by ' + binding
      }
      trace.steps.push({ id, name: skills[kind].name, detail })
    }
    return trace
  } catch (error) {
    const reason = error instanceof SyntaxError ? 'Invalid JSON. Check your test input.' : String(error)
    return { ...trace, error: reason }
  }
}
