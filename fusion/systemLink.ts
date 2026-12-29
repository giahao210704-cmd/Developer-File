import fixture from '../data/pillars.json'
import { businessTitles, businessAreas, rows, label, type Domain, type RecordItem } from './business'
import {
  createApp,
  defaultBinding,
  domainOf,
  newMessage,
  uid,
  type Widget,
  type Role,
  type Agent,
  type App,
  type Binding,
} from './schema'
import { phrase } from './locale'

export const pillar = { erp: 'ERP', scm: 'SCM', talent: 'HCM', cx: 'CX' } as const
export const specialist: Record<Domain, Agent['id']> = {
  erp: 'Cost Intelligence',
  scm: 'Inventory',
  talent: 'Performance',
  cx: 'Sales',
}
export const reviewNames = {
  erp: 'Review period close',
  scm: 'Review requisition',
  talent: 'Review succession plan',
  cx: 'Review opportunity',
}
const sections: Record<Domain, [string, Agent['id']][]> = {
  erp: [
    ['Period Close Validation Exceptions', 'Cost Intelligence'],
    ['Inventory Valuations', 'Financial'],
    ['Subledger Period Status', 'Invoice'],
    ['Gross Margins', 'Budget'],
  ],
  scm: [
    ['Stock Anomalies', 'Inventory'],
    ['Supply Exceptions', 'Logistics'],
    ['Supplier Performance', 'Procurement'],
    ['Kanban Planning', 'Forecasting'],
  ],
  talent: [
    ['Performance Vs Potential', 'Performance'],
    ['Plans and Pools', 'Workforce'],
  ],
  cx: [
    ['Sales Pipeline', 'Sales'],
    ['Top Deals at Risk', 'Revenue'],
  ],
}
// Older DEV templates had no section IDs. Resolve their links once, before editing.
export function restorePanels(app: App) {
  const d = app.business
  if (!d || app.businessPanels || !app.documents?.some((doc) => doc.code === pillar[d] + '_REVIEW'))
    return app
  const ids = sections[d].map(([title, agent]) => {
    const matching = app.widgets.filter((w) => w.agent === agent && !w.table)
    return (matching.find((w) => w.title === title) ?? matching[0])?.id ?? null
  })
  return { ...app, businessPanels: { domain: d, ids } }
}
export function canReadLayer(app: App, w: Widget, role: Role) {
  const agent = app.agents.find((a) => a.id === w.agent)
  return (
    !!agent &&
    app.roles.includes(role) &&
    agent.roles.includes(role) &&
    agent.tools.includes(w.table ? 'Read bound table' : 'Read retail snapshot') &&
    (!agent.permissions || agent.permissions.includes(w.kind))
  )
}
export function nativeIndex(app: App, d: Domain, w: Widget) {
  const mapping = app.businessPanels
  if (mapping?.domain !== d || w.table) return -1
  const i = mapping.ids.indexOf(w.id)
  if (
    i < 0 ||
    sections[d][i]?.[1] !== w.agent ||
    w.kind !== (i % 2 ? 'Insight Card' : 'KPI Card') ||
    w.binding !== defaultBinding(w.agent)
  )
    return -1
  return i
}
export function hasPanel(app: App, d: Domain, i: number, role: Role) {
  if (app.businessPanels?.domain !== d) return true
  const w = app.widgets.find((w) => nativeIndex(app, d, w) === i)
  return !!w && canReadLayer(app, w, role)
}
export function sectionTitle(app: App, d: Domain, index: number, localized: string) {
  const [title] = sections[d][index]
  const custom = app.widgets.find((w) => nativeIndex(app, d, w) === index)?.title
  return custom && custom !== title ? custom : localized
}
// Business areas are templates. Each insertion gets its own widget ID, even for the same agent.
const areaDefaults: Record<Domain, [Agent['id'], Widget['kind']][]> = {
  erp: [
    ['Financial', 'Bar Chart'],
    ['Invoice', 'Data Table'],
    ['Invoice', 'Record List'],
    ['Cost Intelligence', 'KPI Card'],
    ['Budget', 'Insight Card'],
  ],
  scm: [
    ['Inventory', 'Data Table'],
    ['Forecasting', 'Bar Chart'],
    ['Logistics', 'Record List'],
    ['Procurement', 'KPI Card'],
    ['Forecasting', 'Insight Card'],
  ],
  talent: [
    ['Recruitment', 'Record List'],
    ['Workforce', 'Data Table'],
    ['Performance', 'Record Detail'],
    ['Performance', 'Insight Card'],
    ['Payroll', 'Record List'],
  ],
  cx: [
    ['Sales', 'Bar Chart'],
    ['Customer Service', 'Record Detail'],
    ['Marketing', 'Record List'],
    ['Revenue', 'Data Table'],
  ],
}
export function areaTemplates(d: Domain) {
  return areaDefaults[d].map(([agent, kind], index) => ({ title: businessAreas[d][index], agent, kind }))
}
export function workspaceDraft(d: Domain): App {
  const selected = sections[d].map(([, id]) => id)
  const app = createApp(businessTitles[d], selected, undefined, businessAreas[d].join(' · '), pillar[d])
  app.business = d
  for (const agent of app.agents) {
    if (domainOf(agent.id) !== pillar[d]) continue
    agent.description = pillar[d] + ' · ' + businessTitles[d]
    agent.documents = []
    agent.prompt =
      'Use only the selected ' +
      pillar[d] +
      ' record. Summarize the current metric, flag risks and recommend the next action.'
  }
  app.businessPanels = { domain: d, ids: app.widgets.map((w) => w.id) }
  const email = newMessage('Email', reviewNames[d])
  const template = uid()
  email.template = template
  app.comms = [email]
  app.documents = [
    {
      id: template,
      name: email.title,
      code: pillar[d] + '_REVIEW',
      type: 'Email',
      updated: Date.now(),
      published: true,
      recipients: false,
      subject: false,
      sections: [
        {
          id: uid(),
          content: email.title,
          static: false,
          fill: true,
          editable: true,
          presentation: false,
        },
      ],
    },
  ]
  app.widgets.forEach((w, i) => {
    w.title = sections[d][i][0]
    w.kind = i % 2 ? 'Insight Card' : 'KPI Card'
    w.outreach = { mode: 'App-defined', messageId: email.id }
  })
  const primary = selected[0]
  const titles = [
    businessTitles[d],
    app.agents.find((a) => a.id === primary)!.name,
    'Review exceptions',
    reviewNames[d],
    'Prepare brief',
  ]
  app.nodes.forEach((node, i) => {
    node.title = titles[i]
    node.agent = primary
    node.command = 'Prepare brief'
    node.threshold = 0
  })
  return app
}
export function lead(app: App, d: Domain) {
  return app.widgets.find((w) => !w.table && domainOf(w.agent) === pillar[d])?.agent ?? specialist[d]
}
export function selectedSite(d: Domain) {
  if (d !== 'scm') return 0
  try {
    const i = Number(sessionStorage.getItem('scm.warehouse'))
    return Number.isInteger(i) && fixture.sites[i] ? i : 0
  } catch {
    return 0
  }
}
function saved<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? 'null') ?? fallback
  } catch {
    return fallback
  }
}
export function businessValue(d: Domain, r: RecordItem, buffer = 0) {
  if (d === 'scm')
    return {
      value: r.ordered ? 0 : (r.quantity ?? 0) + buffer,
      unit: phrase('units', 'sản phẩm', '個', 'وحدة'),
      risk: !r.transactionId,
    }
  if (d === 'erp')
    return {
      value: r.count ?? 0,
      unit: phrase('pending', 'đang chờ', '保留中', 'معلقة'),
      risk: !r.transactionId,
    }
  if (d === 'cx') return { value: r.amount ?? 0, unit: 'M USD', risk: (r.probability ?? 0) < 50 }
  return { value: 1, unit: phrase('employee', 'nhân viên', '人', 'موظف'), risk: false }
}
// Both the Builder and DEV REST service read the same versioned sample catalogue.
export function workspaceFacts(d: Domain, snapshot?: RecordItem[]) {
  const site = selectedSite(d),
    key = 'business.' + d + '.' + site
  const records = snapshot ?? rows(d, site)
  const active = saved(key + 'record', records[0].id)
  const record = records.find((r) => r.id === active) ?? records[0]
  const extra = saved<number>(key + 'buffer', 0)
  const buffer = Number.isInteger(extra) && extra >= 0 && extra <= 50 ? extra : 0
  return businessFacts(d, site, records, record, buffer)
}
export function businessFacts(
  d: Domain,
  site: number,
  records: RecordItem[],
  record: RecordItem,
  buffer: number,
) {
  const source = d === 'scm' ? fixture.sites[site].name : pillar[d]
  const fact = (r: RecordItem) => {
    const value = businessValue(d, r, buffer)
    const name = [source, d === 'erp' || d === 'scm' ? r.id : '', label(r)].filter(Boolean).join(' · ')
    return { ...value, change: reviewNames[d], insight: name + ' · ' + value.value + ' ' + value.unit }
  }
  return { domain: d, source, record, metric: fact(record), records, buffer }
}
export type BusinessFacts = ReturnType<typeof workspaceFacts>
export function ownsBinding(d: Domain, k: Binding) {
  return (
    k === defaultBinding(specialist[d]) ||
    (d === 'scm' && k === 'Operations') ||
    (d === 'cx' && k === 'Service')
  )
}
