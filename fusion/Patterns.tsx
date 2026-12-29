import { pillar } from './systemLink'
import { useStudio } from './store'
import { PromptTools } from './PromptTools'
import { ArrowUp as SubmitArrow } from 'lucide-react'
import { useState } from 'react'
import { LayoutGrid, List, Users, X } from 'lucide-react'
import { createApp, domains, models, type Agent } from './schema'
import { invoiceGraph } from './control'
import { tr } from './locale'
import { activate, go, set } from './store'
import { Select, Logo } from './ui'
import { ModuleLayer } from './ModuleLayer'

type Family = (typeof domains)[number]
type Pattern = [
  Family,
  string,
  string,
  string,
  Agent['id'][],
  ('Workflow' | 'Team' | 'Agent' | 'Application')?,
]
const patterns: Pattern[] = [
  [
    'SCM',
    'Procurement',
    'Procurement Policy Advisor',
    'Review procurement requests and supply risks before approval.',
    ['Procurement'],
  ],
  [
    'CX',
    'Sales',
    'Sales Quote Generator',
    'Review the pipeline and revenue forecast before preparing a quote.',
    ['Sales', 'Revenue'],
  ],
  [
    'HCM',
    'Career Development',
    'Career Planning Guide',
    'Compare team readiness and performance for the next review.',
    ['Performance', 'Workforce'],
  ],
  [
    'ERP',
    'Accounts Payable',
    'Insights Advisor',
    'Monitor financial trends and investigate exceptions in accounts payable.',
    ['Invoice'],
  ],
  [
    'ERP',
    'Accounts Payable',
    'Payment Opportunity Execution',
    'Review budget and cash flow signals with an approval step.',
    ['Cash Flow', 'Budget'],
    'Workflow',
  ],
  [
    'HCM',
    'Benefits',
    'Benefits Advisor',
    'Assess workforce coverage and payroll trends for a benefits review.',
    ['Payroll'],
  ],
  [
    'HCM',
    'Global HR',
    'HR Help Desk Assistant',
    'Review staffing levels, attendance and upcoming workforce needs.',
    ['Workforce', 'Attendance'],
  ],
  [
    'HCM',
    'Global HR',
    'Team Management Agent',
    'Look up worker records within the signed-in manager’s scope.',
    ['Workforce'],
    'Workflow',
  ],
  [
    'HCM',
    'Compensation',
    'Compensation Assessment',
    'Compare workforce indicators with the payroll budget.',
    ['Payroll', 'Workforce'],
  ],
  [
    'HCM',
    'Talent Management',
    'Performance and Goals Assistant',
    'Track team readiness and performance against goals.',
    ['Performance'],
  ],
  [
    'SCM',
    'Inventory',
    'Inventory balance analyst',
    'Review replenishment risks and approve a proposed stock transfer.',
    ['Inventory', 'Forecasting'],
    'Workflow',
  ],
  [
    'ERP',
    'Accounts Payable',
    'Invoice Inquiry',
    'Validate the question before routing it to the Payables specialist.',
    ['Invoice'],
    'Workflow',
  ],
  [
    'CX',
    'Sales',
    'Sales opportunity analyzer',
    'Review pipeline and retention indicators before drafting an update.',
    ['Sales', 'Retention'],
    'Workflow',
  ],
  [
    'ERP',
    'Financials',
    'Executive Advisor App',
    'Compare workforce, sales, financial planning and operations.',
    ['Workforce', 'Sales', 'Financial', 'Logistics'],
    'Application',
  ],
]
export function Motif({ family }: { family: Family }) {
  return (
    <svg className="motif" viewBox="0 0 72 72" aria-hidden="true" fill="none">
      {family === 'HCM' ? (
        <>
          <path
            fill="#814354"
            d="M1 6Q15 2 28 14L13 1Q26-2 36 9L43 1Q58-1 47 12Q65-5 70 8Q78 32 57 61L50 68Q18 63 5 44Q-6 30 8 21Q24 11 37 24Q52 4 64 12Q38 30 38 32C7 11 9 47 44 54Q52 50 65 25Q66 40 47 61Q69 36 68 13Q54 7 36 22Q25 13 14 15Z"
          />
          <path fill="#bf848b" d="M22 32Q24 25 38 36C61 19 59 33 44 50Q23 43 22 32M3 51L39 68L3 63Z" />
          <path stroke="#d4ab56" strokeWidth="3" d="M6 68H44M64 62L70 56M33 2L38 6" />
        </>
      ) : family === 'ERP' ? (
        <>
          <path fill="#467477" d="M0 44Q-2 2 29 0Q9 11 0 44M0 55Q3 11 70 2C70 31 47 59 0 55" />
          <path
            fill="#28535a"
            stroke="white"
            strokeWidth="2"
            d="M6 52Q16 25 65 15Q56 50 6 52M19 44Q34 32 52 30Q45 41 19 44Z"
          />
          <path fill="#8f9f72" d="M1 63Q7 53 30 58L49 71H1ZM37 57Q57 54 71 30L69 54L53 66Z" />
          <path fill="#ddbc72" d="M0 1H15L0 17M57 71L71 60V71Z" />
        </>
      ) : family === 'CX' ? (
        <>
          <rect width="72" height="72" rx="6" fill="#716080" />
          <path
            stroke="#f7ede2"
            strokeWidth="3"
            d="M15 72Q28 65 12 44Q-2 20 19 0M31 72Q36 66 30 61C-3 23 30 -23 58 11Q70 27 73 23M44 71C19 47 60 45 50 39L55 37Q63 34 53 27C52 7 34-2 26 15Q18 31 30 48C40 33 43 42 45 26Q44 17 38 15M70 50Q54 50 51 69"
          />
          <path fill="#dabb6a" d="M0 33Q3 46 15 58L0 65M54 0H72V15M56 72L72 55V72" />
        </>
      ) : (
        <>
          {[0, 1, 2, 3, 4].map((i) => (
            <g key={i}>
              <rect
                x={i * 15}
                width="13"
                height="9"
                rx="4"
                fill={['#bf6834', '#d7b562', '#517f7b', '#bd7436', '#29616a'][i]}
              />
              <rect y={12 + i * 12} width="10" height="10" rx="3" fill={i % 2 ? '#c48548' : '#89a39a'} />
            </g>
          ))}
          <path fill="#376569" d="M14 20Q14 12 22 12H63Q71 12 71 20V63Q71 71 63 71H21Q14 71 14 63Z" />
          <rect
            x="29"
            y="23"
            width="32"
            height="41"
            rx="7"
            fill="#769c97"
            stroke="white"
            strokeWidth="3"
          />
          <path stroke="#d7b562" strokeWidth="4" strokeLinecap="round" d="M20 54V21H37" />
        </>
      )}
    </svg>
  )
}
export function executiveAdvisor(model: Agent['model'] = 'GPT-OSS-120B') {
  const result = createApp('Executive Advisor App', ['Workforce', 'Sales', 'Logistics', 'Financial'])
  result.subtitle = tr('Workforce, pipeline and operating results')
  result.widgets.forEach((w, i) => {
    w.span = [5, 7, 5, 7][i]
    w.kind = (['Line Chart', 'Record List', 'Progress Tracker', 'Data Table'] as const)[i]
  })
  result.agents.forEach((a) => {
    if (result.widgets.some((w) => w.agent === a.id)) a.model = model
  })
  result.comms[1].title = tr('Executive Summary')
  return result
}
export function Patterns({
  team = false,
  workflows = false,
  marketplace = false,
}: {
  team?: boolean
  workflows?: boolean
  marketplace?: boolean
}) {
  const bound = useStudio((s) => s.app.business)
  const [query, search] = useState(''),
    [family, filter] = useState<string>(team ? 'HCM' : bound ? pillar[bound] : 'Family'),
    [type, kind] = useState(workflows ? 'Workflow' : 'Type'),
    [product, select] = useState('Product')
  const [model, choose] = useState<Agent['model']>('GPT-OSS-120B')
  const [list, view] = useState(false),
    [info, details] = useState('')
  const category = (p: Pattern) => p[5] || (p[4].length > 1 ? 'Team' : 'Agent')
  const visible = patterns.filter(
    (p) =>
      (family === 'Family' || p[0] === family) &&
      (product === 'Product' || p[1] === product) &&
      (type === 'Type' || category(p) === type) &&
      p
        .slice(0, 4)
        .some((s) => (s + ' ' + tr(String(s))).toLowerCase().includes(query.trim().toLowerCase())),
  )
  function openPattern([domain, , name, desc, agents]: Pattern, workflow: boolean) {
    if (name === 'Team Management Agent' && workflow) {
      go('management')
      return
    }
    if (name === 'Executive Advisor App') {
      activate(executiveAdvisor(model))
      if (workflow) go('actions')
      return
    }
    const app = createApp(name, agents, undefined, tr(desc), domain)
    if (bound && domain === pillar[bound]) app.business = bound
    app.subtitle = tr(desc)
    app.agents = app.agents.map((a) => (agents.includes(a.id) ? { ...a, model, task: tr(desc) } : a))
    if (name === 'Invoice Inquiry') app.control = invoiceGraph()
    if (!agents.includes('Inventory')) app.comms[1].title = tr(name) + ' · PDF'
    activate(app)
    if (workflow) go(app.control ? 'designer' : 'actions')
  }
  const contents = (
    <section className="patterns">
      {!marketplace && (
        <div className="patternQuery cleanPrompt">
          <Logo />
          <input
            type="search"
            aria-label={tr('Search templates')}
            title={tr('Ask Oracle')}
            onKeyDown={(e) => {
              if (e.key === 'Enter') search(query.trim())
            }}
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <PromptTools value={query} change={search} />
          <button
            className="promptSend"
            type="button"
            aria-label={tr('Search')}
            onClick={() => search(query.trim())}
            disabled={!query.trim()}
          >
            <SubmitArrow />
          </button>
        </div>
      )}
      <div className="patternFilters">
        <Select
          inline
          title="Type"
          options={['Type', 'Agent', 'Team', 'Workflow', 'Application']}
          value={type}
          change={kind}
        />
        <Select inline title="Family" options={['Family', ...domains]} value={family} change={filter} />
        <Select
          inline
          title="Product"
          options={['Product', ...new Set(patterns.map((p) => p[1]))]}
          value={product}
          change={select}
        />
        <span>{tr('Model')}</span>
        <Select inline title="Model" value={model} change={choose} options={models} />
      </div>
      <div className="patternHeading">
        <h3>
          {tr('Templates')} ({visible.length})
        </h3>
        <button aria-pressed={!list} aria-label={tr('Grid view')} onClick={() => view(false)}>
          <LayoutGrid />
        </button>
        <button aria-pressed={list} aria-label={tr('List view')} onClick={() => view(true)}>
          <List />
        </button>
      </div>
      <div className={'patternTiles ' + (list ? 'patternsList' : '')}>
        {visible.map((p, i) => {
          const [f, group, title, description, agents] = p,
            open = info === title
          return (
            <article key={title} style={{ animationDelay: Math.min(i, 10) * 35 + 'ms' }}>
              <div>
                <small>
                  <b>{tr(category(p))}</b>
                  {f} · {tr(group)}
                </small>
                <Motif family={f} />
                <h4>{tr(title)}</h4>
                <p>{tr(description)}</p>
                {open && (
                  <aside>
                    <button aria-label={tr('Close')} onClick={() => details('')}>
                      <X />
                    </button>
                    <strong>{tr(title)}</strong>
                    <p>{tr(description)}</p>
                    <small>
                      {agents.map((a) => tr(a + ' Agent')).join(' · ')} ·{' '}
                      {title === 'Team Management Agent' ? 'Fusion IAM' : model}
                    </small>
                  </aside>
                )}
              </div>
              <footer>
                <button onClick={() => openPattern(p, false)}>{tr('Use Template')}</button>
                {open || category(p) === 'Workflow' ? (
                  <button onClick={() => openPattern(p, true)}>{tr('Open workflow')}</button>
                ) : (
                  <button onClick={() => details(title)}>{tr('Learn More')}</button>
                )}
              </footer>
            </article>
          )
        })}
      </div>
      {!visible.length && (
        <button
          className="btn"
          onClick={() => {
            filter('Family')
            kind('Type')
            select('Product')
            search('')
          }}
        >
          {tr('No matches')} · {tr('Reset')}
        </button>
      )}
    </section>
  )
  if (!marketplace) return contents
  return (
    <ModuleLayer
      title="Marketplace"
      query={query}
      search={search}
      placeholder="Search templates"
      className="marketplaceLayer"
      library={false}
      actions={
        <>
          <button
            onClick={() => {
              set({ teamSearch: '' })
              go('teams')
            }}
          >
            <Users />
            {tr('Agent Teams')}
          </button>
          <button onClick={() => go('apps')}>
            <LayoutGrid />
            {tr('My applications')}
          </button>
        </>
      }
    >
      {contents}
    </ModuleLayer>
  )
}
