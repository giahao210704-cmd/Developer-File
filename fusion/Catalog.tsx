import { workspaceFacts, pillar, reviewNames } from './systemLink'
import { SystemMenu } from './SystemMenu'
import { openSystemLayer, modal } from './store'
import thumbs from './workspaceShots.json'
import { t, businessRoutes, businessTitles, businessAreas } from './business'
import { useState } from 'react'
import {
  ArrowDownToLine,
  ChevronDown,
  Copy,
  Pencil,
  Trash2,
  FileInput,
  Users,
  Workflow,
  Bot,
  Check,
  CirclePlay,
  Database,
  Plus,
  Layers,
  ArrowRight,
} from 'lucide-react'
import { type App, domains, domainOf, uid, saveFile, type Agent } from './schema'
import { invoiceGraph, graphSchema, inspectGraph, type Graph } from './control'
import { edit, go, notify, set, useStudio } from './store'
import { Icon, Logo, Window } from './ui'
import { tr, locale, LanguagePicker } from './locale'
import { type Snapshot } from './retail'

import { ModuleLayer, NoMatches, SearchBar, matches } from './ModuleLayer'
import { PageFrame } from './PageFrame'
type RecordFlow = { id: string; graph: Graph; edited: number }
const code = (row: RecordFlow) =>
  row.id === 'invoice'
    ? 'INVOICE_INQUIRY'
    : 'WF_' + row.id.replaceAll('-', '').slice(0, 10).toUpperCase()
export function Workflows({ app }: { app: App }) {
  const [query, search] = useState(''),
    [sort, order] = useState('Recent'),
    [pending, remove] = useState<RecordFlow>()
  const [error, fail] = useState('')
  const release = useStudio((s) => s.projects.find((p) => p.draft.id === s.active)?.released)
  const current: RecordFlow = {
    id: app.flowId || 'invoice',
    graph: app.control ?? invoiceGraph(),
    edited: app.flowEdited ?? 0,
  }
  const records = (!app.control && app.library ? [] : [current]).concat(app.library || [])
  const rows = records
    .filter((r) =>
      [r.graph.name, tr(r.graph.name), code(r), ...r.graph.nodes.map((n) => n.title)]
        .join(' ')
        .toLocaleLowerCase()
        .includes(query.trim().toLocaleLowerCase()),
    )
    .sort((a, b) =>
      sort === 'Recent' ? b.edited - a.edited : a.graph.name.localeCompare(b.graph.name, locale()),
    )
  function replace(rows: RecordFlow[]) {
    const [first, ...rest] = rows
    edit({ flowId: first?.id, flowEdited: first?.edited, control: first?.graph, library: rest })
  }
  function select(row: RecordFlow) {
    replace([row, ...records.filter((r) => r.id !== row.id)])
    go('designer')
  }
  function insert(graph: Graph, open = true) {
    if (records.length >= 50) {
      fail(tr('Workflow limit reached'))
      return
    }
    const row = { graph, id: uid(), edited: Date.now() }
    search('')
    if (open) select(row)
    else replace([...records, row])
  }
  async function upload(file: File) {
    fail('')
    try {
      if (file.size > 2500000) throw Error()
      const data = JSON.parse(await file.text())
      const graph = graphSchema.parse(data?.app?.control ?? data)
      const issue = inspectGraph(graph)[0]
      if (issue) {
        fail(issue)
        return
      }
      insert(graph, false)
    } catch {
      fail(tr('Import a valid workflow JSON file.'))
    }
  }
  return (
    <ModuleLayer
      title="Workflows"
      query={query}
      search={search}
      placeholder="Search workflows"
      paged
      actions={
        <>
          {app.business && (
            <button onClick={() => go('actions')}>
              <Workflow />
              {tr(reviewNames[app.business])}
            </button>
          )}
          <button
            onClick={() => {
              const g = invoiceGraph()
              insert({
                name: tr('New workflow'),
                nodes: [g.nodes[0], { ...g.nodes.at(-1)!, x: 0, y: 112 }],
                links: [{ source: 'start', port: 'next', target: 'done' }],
              })
            }}
          >
            {tr('Add')}
          </button>
          <label className="importFlow">
            <FileInput />
            {tr('Import')}
            <input
              type="file"
              aria-label={tr('Import')}
              accept=".json,application/json"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) void upload(file)
                e.target.value = ''
              }}
            />
          </label>
          <button
            onClick={() => {
              set({ teamSearch: '' })
              go('teams')
            }}
          >
            <Users />
            {tr('Agent Teams')}
          </button>
          <label className="sortFlow">
            <select aria-label={tr('Sorted by')} value={sort} onChange={(e) => order(e.target.value)}>
              <option value="Recent">{tr('Recently edited')}</option>
              <option value="Name">{tr('Name')}</option>
            </select>
            <ChevronDown />
          </label>
        </>
      }
    >
      {error && <p role="alert">{error}</p>}
      {!rows.length && <p className="empty">{tr('No matching workflows.')}</p>}
      <PageFrame key={query + ':' + sort} items=".flowRow" label="Workflows">
        {rows.map((row) => {
          const g = row.graph
          const published =
            release?.control &&
            (release.flowId || 'invoice') === row.id &&
            JSON.stringify(g) === JSON.stringify(release.control)
          return (
            <article className="flowRow" key={row.id}>
              <div>
                <button className="flowName" onClick={() => select(row)}>
                  {tr(g.name)}
                </button>
                <p>
                  {g.nodes.some((n) => n.kind === 'Workflow' && n.setting === 'Invoice lookup')
                    ? tr(
                        'Check invoice status, payment dates and receipt holds with the Payables Agent.',
                      )
                    : g.nodes
                        .slice(0, 3)
                        .map((n) => tr(n.title))
                        .join(' → ')}
                </p>
              </div>
              <div>
                <small>{tr('Code')}</small>
                <bdi>{code(row)}</bdi>
              </div>
              <div>
                <small>{tr('Edited by')}</small>
                {row.edited ? 'Linh Trần' : 'Payables'}
              </div>
              <div>
                <small>{tr('Edited on')}</small>
                {row.edited
                  ? new Intl.DateTimeFormat(locale(), {
                      dateStyle: 'medium',
                      timeZone: 'Asia/Ho_Chi_Minh',
                    }).format(row.edited)
                  : '—'}
              </div>
              <div>
                <small>{tr('Status')}</small>
                <span className="flowStatus">{tr(published ? 'Published' : 'Draft')}</span>
              </div>
              <div className="flowTools">
                <Icon name="Edit" i={Pencil} on={() => select(row)} />
                <Icon
                  name="Copy"
                  i={Copy}
                  on={() =>
                    insert(
                      { ...g, name: (tr(g.name).slice(0, 88) + ' · ' + tr('Copy')).slice(0, 100) },
                      false,
                    )
                  }
                />
                <Icon
                  name="Download"
                  i={ArrowDownToLine}
                  on={() => saveFile(code(row) + '.json', JSON.stringify(g, null, 2))}
                />
                <Icon name="Delete" i={Trash2} on={() => remove(row)} />
              </div>
            </article>
          )
        })}
      </PageFrame>
      {pending && (
        <Window title={tr('Delete workflow')} close={() => remove(undefined)}>
          <strong>{tr(pending.graph.name)}</strong>
          <button
            className="btn"
            onClick={() => {
              replace(records.filter((r) => r.id !== pending.id))
              remove(undefined)
            }}
          >
            {tr('Confirm delete')}
          </button>
        </Window>
      )}
    </ModuleLayer>
  )
}
const departments = [
  'Enterprise Resource Planning',
  'Supply Chain Management',
  'Human Capital Management',
  'Customer Experience',
]
export function Systems({ app }: { app: App; data: Snapshot }) {
  const [selected, choose] = useState<number>(app.business ? businessRoutes.indexOf(app.business) : 0)
  const domain = domains[selected]
  const facts = workspaceFacts(businessRoutes[selected])
  const projects = useStudio((s) => s.projects)
  const current =
    app.business === businessRoutes[selected]
      ? app
      : projects.find((p) => p.draft.business === businessRoutes[selected])?.draft
  const agents = (current ?? app).agents.filter((a) => domainOf(a.id) === domain)
  return (
    <section className="catalogPage systemsPage auto">
      <div className="catalogTitle">
        <h1>Oracle Fusion Business Systems</h1>
        <LanguagePicker />
      </div>
      <div className="architecture">
        <div className="workspaceShelf">
          {businessRoutes.map((screen, i) => (
            <button key={screen} onClick={() => go(screen)}>
              <img src={thumbs[screen]} alt="" />
              <div>
                <span>{domains[i]}</span>
                <ArrowRight />
              </div>
              <small>{tr(departments[i])}</small>
              <strong>
                {tr(
                  projects.find((p) => p.draft.business === screen)?.draft.name ??
                    businessTitles[screen],
                )}
              </strong>
              <small>
                {businessAreas[screen].length} {tr('Agent sections')} · {tr(reviewNames[screen])}
              </small>
            </button>
          ))}
        </div>
        <div className="weDoors">
          {businessRoutes.map((screen) => (
            <button
              key={screen}
              onClick={() => {
                go(screen, true, true)
              }}
            >
              <span>
                {pillar[screen]} · {t('Command center', 'Trung tâm điều hành')}
              </span>
              <ArrowRight size={15} />
            </button>
          ))}
        </div>
        <div className="pillarGrid">
          {domains.map((d, i) => (
            <button key={d} aria-pressed={selected === i} onClick={() => choose(i)}>
              {d}
            </button>
          ))}
        </div>
        <div className="businessCreate">
          <button
            className="addBusinessSection"
            onClick={() => {
              openSystemLayer(businessRoutes[selected], 'builder')
              modal('section')
            }}
          >
            <Plus />
            {tr('Add section')} · {domain}
          </button>
        </div>
        <div className="archAgents">
          {domain === 'HCM' && (
            <button onClick={() => openSystemLayer('talent', 'management')}>
              <Users />
              {tr('Team Management Agent')}
              <ArrowRight />
            </button>
          )}
          <h2>
            {domain} · {tr('Agent registry')}
          </h2>
          <p>{facts.metric.insight}</p>
          <div>
            {agents.map((a) => (
              <button
                key={a.id}
                onClick={() => {
                  openSystemLayer(businessRoutes[selected], 'agents', a.id)
                }}
              >
                <Bot />
                {tr(a.name)}
                <ArrowRight />
              </button>
            ))}
          </div>
        </div>
        <div className="archLinks">
          <button onClick={() => openSystemLayer(businessRoutes[selected], 'models')}>
            <Logo />
            {tr('Models')}
            <small>{[...new Set(agents.map((a) => a.model))].join(' · ')}</small>
          </button>
          <button onClick={() => openSystemLayer(businessRoutes[selected], 'workflows')}>
            <Workflow />
            {tr('Workflows')}
            <small>{tr(reviewNames[businessRoutes[selected]])}</small>
          </button>
          <button onClick={() => go(businessRoutes[selected])}>
            <Database />
            {tr('Workspace')}
            <small>{facts.source}</small>
          </button>
        </div>
      </div>
    </section>
  )
}
const cards = [
  ['GPT-OSS-120B', 'OpenAI', 'Text', 'Text', 'GPT-OSS-120B'],
  ['Gemini 2.5 Flash', 'Google', 'Text, image', 'Text', 'Gemini'],
  ['OCI Generative AI', 'Oracle', 'Text', 'Text', 'OCI Generative AI'],
  ['GPT-5 Mini', 'OpenAI', 'Text, image', 'Text', ''],
  ['GPT-4o Transcribe', 'OpenAI', 'Audio', 'Text', ''],
  ['GPT-4o Transcribe Diarize', 'OpenAI', 'Audio', 'Text', ''],
  ['Gemini 2.5 Flash TTS', 'Google', 'Text', 'Audio', ''],
  ['GPT-5.4 Mini', 'OpenAI', 'Text, image', 'Text', ''],
] as const
export function ModelCatalog({
  agent,
  change,
}: {
  agent: Agent
  change: (model: Agent['model']) => void
}) {
  const [q, search] = useState('')
  const matches = cards.filter((c) => c.join(' ').toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <>
      <SearchBar value={q} change={search} placeholder="Search models" />
      <div className="modelGrid">
        {matches.map(([name, provider, input, output, id]) => (
          <button
            key={name}
            disabled={!id}
            aria-pressed={agent.model === id}
            onClick={() => {
              if (id) {
                change(id)
                notify(tr('Draft saved on this device'))
              }
            }}
          >
            <small>
              {provider} · {tr(id ? 'DEV preset' : 'Reference')}
            </small>
            <h3>{name}</h3>
            <i>{provider === 'Oracle' ? <Logo /> : <Layers />}</i>
            <span>
              {tr('Input')}
              <b>{tr(input)}</b>
            </span>
            <span>
              {tr('Output')}
              <b>{tr(output)}</b>
            </span>
            {agent.model === id && <Check />}
          </button>
        ))}
      </div>
      {!matches.length && <p>{tr('No matching models.')}</p>}
      <p>{tr('Presets configure the draft. Reference models require a separate connection.')}</p>
    </>
  )
}
export function Models({ app }: { app: App }) {
  const { agent } = useStudio(),
    a = app.agents.find((x) => x.id === agent) ?? app.agents[0]
  return (
    <section className="catalogPage auto">
      <div className="catalogTitle">
        <h1>{tr('Models')}</h1>
        <SystemMenu always />
        <LanguagePicker />
      </div>
      <div className="modelTarget">
        <Bot />
        <select value={a.id} aria-label={tr('Agent')} onChange={(e) => set({ agent: e.target.value })}>
          {app.agents.map((x) => (
            <option key={x.id} value={x.id}>
              {tr(x.name)}
            </option>
          ))}
        </select>
        <button onClick={() => go('agents')}>
          <CirclePlay />
          {tr('Agent configuration')}
        </button>
      </div>
      <ModelCatalog
        agent={a}
        change={(model) => edit({ agents: app.agents.map((x) => (x === a ? { ...x, model } : x)) })}
      />
    </section>
  )
}

export function Resources({ app }: { app: App }) {
  const [query, search] = useState(''),
    [family, filter] = useState<string>(app.business ? pillar[app.business] : 'All'),
    [sort, order] = useState('Name')
  const used = new Set(app.widgets.map((w) => w.agent))
  const rows = app.agents
    .filter(
      (a) =>
        (family === 'All' || domainOf(a.id) === family) &&
        matches(query, a.name, a.task, domainOf(a.id), a.model, ...a.tools, ...a.documents),
    )
    .sort(
      (a, b) =>
        (sort === 'On canvas' ? Number(used.has(b.id)) - Number(used.has(a.id)) : 0) ||
        tr(a.name).localeCompare(tr(b.name), locale()),
    )
  function open(id: Agent['id']) {
    set({ agent: id })
    go('agents')
  }
  return (
    <ModuleLayer
      title="Resources"
      placeholder="Search resources"
      query={query}
      search={search}
      paged
      actions={
        <>
          <div className="moduleFilters" role="group" aria-label={tr('Family')}>
            {['All', ...domains].map((d) => (
              <button key={d} onClick={() => filter(d)} aria-pressed={family === d}>
                {tr(d)}
              </button>
            ))}
          </div>
          <button onClick={() => go('models')}>
            <Logo />
            {tr('Models')}
          </button>
          <label className="sortFlow">
            <select value={sort} aria-label={tr('Sorted by')} onChange={(e) => order(e.target.value)}>
              <option value="Name">{tr('Name')}</option>
              <option value="On canvas">{tr('On canvas')}</option>
            </select>
            <ChevronDown />
          </label>
        </>
      }
    >
      {rows.length === 0 ? (
        <NoMatches
          reset={() => {
            filter('All')
            search('')
          }}
        />
      ) : (
        <PageFrame label="Resources" items=".flowRow" key={family + query + sort}>
          {rows.map((a) => (
            <article className="flowRow resourceRow" key={a.id}>
              <div className="resourceName">
                <span className={'resourceGlyph ' + domainOf(a.id)}>
                  <Bot />
                </span>
                <div>
                  <button className="flowName" onClick={() => open(a.id)}>
                    {tr(a.name || 'Untitled agent')}
                  </button>
                  <p>{tr(a.task)}</p>
                </div>
              </div>
              <div>
                <small>{tr('Family')}</small>
                {domainOf(a.id)}
              </div>
              <div>
                <small>{tr('Model')}</small>
                {a.model}
              </div>
              <div>
                <small>{tr('Tools')}</small>
                {a.tools.length}
              </div>
              <div>
                <small>{tr('Status')}</small>
                <span className={'flowStatus' + (used.has(a.id) ? ' published' : '')}>
                  {tr(used.has(a.id) ? 'On canvas' : 'Available')}
                </span>
              </div>
              <div className="flowTools">
                <Icon i={Pencil} name={tr('Edit') + ' · ' + tr(a.name)} on={() => open(a.id)} />
              </div>
            </article>
          ))}
        </PageFrame>
      )}
    </ModuleLayer>
  )
}
