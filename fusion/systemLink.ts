import fixture from '../data/pillars.json'
import { businessTitles, businessAreas, rows, label, type Domain, type RecordItem } from './business'
import {
  createApp,
  defaultBinding,
  domainOf,
  newMessage,
  uid,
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
export function sectionTitle(app: App, d: Domain, index: number, localized: string) {
  const [title, id] = sections[d][index]
  const custom = app.widgets.find((w) => w.agent === id)?.title
  return custom && custom !== title ? custom : localized
}
export function workspaceDraft(d: Domain): App {
  const selected = sections[d].map(([, id]) => id)
  const app = createApp(businessTitles[d], selected, undefined, businessAreas[d].join(' · '), pillar[d])
  app.business = d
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
      value: (r.quantity ?? 0) + buffer,
      unit: phrase('units', 'sản phẩm', '個', 'وحدة'),
      risk: true,
    }
  if (d === 'erp')
    return { value: r.count ?? 0, unit: phrase('pending', 'đang chờ', '保留中', 'معلقة'), risk: true }
  if (d === 'cx') return { value: r.amount ?? 0, unit: 'M USD', risk: (r.probability ?? 0) < 50 }
  return { value: 1, unit: phrase('employee', 'nhân viên', '人', 'موظف'), risk: false }
}
// Both the Builder and DEV REST service read the same versioned sample catalogue.
export function workspaceFacts(d: Domain) {
  const site = selectedSite(d),
    key = 'business.' + d + '.' + site
  const records = rows(d, site)
  const active = saved(key + 'record', records[0].id)
  const record = records.find((r) => r.id === active) ?? records[0]
  const extra = saved<number>(key + 'buffer', 0)
  const buffer = Number.isInteger(extra) && extra >= 0 && extra <= 50 ? extra : 0
  const source = d === 'scm' ? fixture.sites[site].name : pillar[d]
  const fact = (r: RecordItem) => {
    const value = businessValue(d, r, buffer)
    const name = [source, d === 'erp' || d === 'scm' ? r.id : '', label(r)].filter(Boolean).join(' · ')
    return { ...value, change: reviewNames[d], insight: name + ' · ' + value.value + ' ' + value.unit }
  }
  return { domain: d, source, record, metric: fact(record) }
}
export type BusinessFacts = ReturnType<typeof workspaceFacts>
export function ownsBinding(d: Domain, k: Binding) {
  return (
    k === defaultBinding(specialist[d]) ||
    (d === 'scm' && k === 'Operations') ||
    (d === 'cx' && k === 'Service')
  )
}
