import { pillar } from './systemLink'
import { tr } from './locale'
import { useState } from 'react'
import { Bot, Check, Play, Search, ShieldCheck, ArrowLeft, Boxes } from 'lucide-react'
import {
  type App,
  type Agent,
  type Role,
  models,
  kinds,
  roles,
  outputSchema,
  check,
  domains,
  domainOf,
} from './schema'
import { evaluateInput, type Snapshot } from './retail'
import { edit, set, go, useStudio, notify, audit, save, modal } from './store'
import { Empty, Field, Options, Select, TabBar, Toggle } from './ui'
import { ModelCatalog } from './Catalog'
const sections = [
  'General',
  'Instructions',
  'Models',
  'Knowledge',
  'Tools',
  'Memory',
  'Output',
  'Security',
  'Evaluation',
  'Playground',
] as const
const memory = new Map<string, string>()
export function Agents({ app, data }: { app: App; data: Snapshot }) {
  const [query, search] = useState(''),
    [domain, filter] = useState<string>(app.business ? pillar[app.business] : 'All'),
    [tab, choose] = useState<(typeof sections)[number]>('General')
  const { agent, role } = useStudio()
  const current = app.agents.find((a) => a.id === agent) || app.agents[0]
  const filtered = app.agents.filter(
    (a) =>
      (domain === 'All' || domainOf(a.id) === domain) &&
      (a.name + ' ' + tr(a.name)).toLowerCase().includes(query.toLowerCase()),
  )
  const [result, respond] = useState(''),
    [question, type] = useState('What needs my attention today?')
  const tables = app.widgets.filter((w) => w.agent === current.id && w.table)
  const [input, pickInput] = useState<string | undefined>()
  const sourceId = input === '' ? undefined : (tables.find((w) => w.id === input)?.id ?? tables[0]?.id)
  const key = app.id + ':' + current.id
  function patch(p: Partial<Agent>) {
    edit({ agents: app.agents.map((a) => (a.id === current.id ? { ...a, ...p } : a)) })
    respond('')
  }
  function test(as: Role, evalMode = false) {
    const issue = check(app).find((s) => s.includes(current.name) || s.startsWith('agents'))
    if (issue) {
      respond(issue)
      return
    }
    try {
      const result = evaluateInput(app, { agent: current.id, inputWidget: sourceId }, data, as, question)
      respond(
        evalMode
          ? [
              '✓ Role authorized · ' + as,
              '✓ Tool allowed · ' + (sourceId ? 'Read bound table' : 'Read retail snapshot'),
              '✓ Required output fields present',
              '✓ Metric bound to ' + result.metric,
            ].join('\n')
          : JSON.stringify(result, null, 2),
      )
      if (current.memory) memory.set(key, question)
      audit('Agent tested', current.name + ' · ' + current.model + ' · simulation')
    } catch (e) {
      respond(String(e))
    }
  }
  return (
    <div className="agentsView">
      <aside className="surface">
        <div className="panelTitle">
          <Bot />
          <h3>{tr('Agent registry')}</h3>
          <span className="counter">{filtered.length}</span>
        </div>
        <div className="filters">
          <label className="search">
            <Search />
            <input
              aria-label={tr('Search agents')}
              placeholder={tr('Search agents')}
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <div className="chips">
            {['All', ...domains].map((d) => (
              <button key={d} aria-pressed={domain === d} onClick={() => filter(d)}>
                {tr(d)}
              </button>
            ))}
          </div>
        </div>
        <div className="auto list">
          {filtered.map((a) => (
            <button
              key={a.id}
              draggable
              onDragStart={(e) => e.dataTransfer.setData('text/plain', a.id)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                const moving = app.agents.find(
                  (item) => item.id === e.dataTransfer.getData('text/plain'),
                )
                if (moving && moving !== a) {
                  const agents = app.agents.filter((item) => item !== moving)
                  agents.splice(app.agents.indexOf(a), 0, moving)
                  edit({ agents })
                }
              }}
              className="record"
              aria-pressed={agent === a.id}
              onClick={() => {
                set({ agent: a.id })
                pickInput(undefined)
                respond('')
              }}
            >
              <Bot />
              {tr(a.name)}
              <small>{domainOf(a.id)}</small>
            </button>
          ))}
          {!filtered.length && <Empty>{tr('No matching agents.')}</Empty>}
        </div>
      </aside>
      <div className="agentMain auto">
        <div className="row">
          <div>
            <small>
              {tr('Agent Configuration Studio ·')} {domainOf(current.id)}
            </small>
            <h1>{tr(current.name || 'Untitled agent')}</h1>
          </div>
          <button className="btn" onClick={() => go('builder')}>
            <ArrowLeft />
            {tr('Builder')}
          </button>
        </div>
        <TabBar
          options={sections}
          value={tab}
          change={(v) => {
            choose(v)
            respond('')
          }}
        />
        <div className="agentInner">
          <div className="sheet stack">
            <h2>{tr(tab)}</h2>
            {tab === 'General' && (
              <>
                <Field title="Agent name" value={current.name} change={(name) => patch({ name })} />
                <Field
                  title="Description"
                  rows={2}
                  value={current.description}
                  change={(description) => patch({ description })}
                />
                <Field
                  title="Business task"
                  rows={3}
                  value={current.task}
                  change={(task) => patch({ task })}
                />
              </>
            )}
            {tab === 'Instructions' && (
              <Field
                title="System prompt"
                rows={9}
                value={current.prompt}
                change={(prompt) => patch({ prompt })}
              />
            )}
            {tab === 'Models' && (
              <>
                <Select
                  title="Model"
                  value={current.model}
                  options={models}
                  change={(model) => patch({ model })}
                />
                <ModelCatalog agent={current} change={(model) => patch({ model })} />
              </>
            )}
            {tab === 'Knowledge' && (
              <>
                <Toggle
                  title="Vector search · simulated"
                  value={current.vector}
                  change={(vector) => patch({ vector })}
                />
                <Options
                  title="Knowledge base"
                  values={current.documents}
                  options={[
                    'Retail operating policy',
                    'Stock transfer guide',
                    'Employee handbook',
                    'Monthly targets',
                  ]}
                  change={(documents) => patch({ documents })}
                />
                <Field
                  title="Local reference text"
                  value={current.knowledge}
                  rows={5}
                  change={(knowledge) => patch({ knowledge })}
                />
                <small>Retrieval ranks local text by keyword overlap.</small>
              </>
            )}
            {tab === 'Tools' && (
              <>
                <Options
                  title="Allowed tools"
                  options={[
                    'Read retail snapshot',
                    'Read bound table',
                    'Calculate sales forecast',
                    'Prepare transfer request',
                  ]}
                  values={current.tools}
                  change={(tools) => patch({ tools })}
                />
                <p>Only local adapters can run. Write actions require backend authorization.</p>
              </>
            )}
            {tab === 'Memory' && (
              <>
                <Toggle
                  title="Keep the last test question in this session"
                  value={current.memory}
                  change={(value) => {
                    if (!value) memory.delete(key)
                    patch({ memory: value })
                  }}
                />
                <p>
                  {current.memory
                    ? memory.get(key) || 'No stored question.'
                    : 'Session memory is disabled.'}
                </p>
                <button
                  className="btn"
                  onClick={() => {
                    memory.delete(key)
                    notify('Memory cleared')
                  }}
                >
                  {tr('Clear memory')}
                </button>
              </>
            )}
            {tab === 'Output' && (
              <>
                <Options
                  title="Widget permissions"
                  options={kinds}
                  values={current.permissions ?? [...kinds]}
                  change={(permissions) => patch({ permissions })}
                />
                <button className="link" onClick={() => patch({ permissions: undefined })}>
                  {tr('Allow all widget types')}
                </button>
                <Field
                  title="JSON Schema"
                  mono
                  value={current.schema}
                  change={(schema) => patch({ schema })}
                  rows={13}
                />
                <div className="row">
                  <button className="link" onClick={() => patch({ schema: outputSchema })}>
                    Restore schema
                  </button>
                  <button
                    className="btn"
                    onClick={() =>
                      respond(
                        check(app).find((s) => s.includes(current.name) || s.startsWith('agents')) ||
                          'Required fields validated.',
                      )
                    }
                  >
                    {tr('Validate JSON')}
                  </button>
                </div>
              </>
            )}
            {tab === 'Security' && (
              <>
                <Options
                  title="Allowed simulation roles"
                  options={roles}
                  values={current.roles}
                  change={(roles) => patch({ roles })}
                />
                <p>Access rules apply to sample data. Production requests are disabled.</p>
              </>
            )}
            {['Evaluation', 'Playground'].includes(tab) && (
              <>
                {tables.length > 0 && (
                  <label className="field">
                    {tr('Input source')}
                    <select
                      value={sourceId || ''}
                      onChange={(e) => {
                        pickInput(e.target.value)
                        respond('')
                      }}
                    >
                      <option value="">Retail sample · {app.source}</option>
                      {tables.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.title}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <Select title="Test as" value={role} options={roles} change={(role) => set({ role })} />
                <Field title="Question" rows={3} value={question} change={type} />
                <button className="btn primary" onClick={() => test(role, tab === 'Evaluation')}>
                  <Play />
                  {tr(tab === 'Evaluation' ? 'Run checks' : 'Run agent')}
                </button>
                {app.widgets.some((w) => w.agent === current.id && !w.table) && (
                  <button
                    className="btn"
                    onClick={() =>
                      modal(
                        'agent-runtime:' +
                          app.widgets.find((w) => w.agent === current.id && !w.table)!.id,
                      )
                    }
                  >
                    <Bot />
                    {tr('Agent runtime')}
                  </button>
                )}
              </>
            )}
            {result && <pre role="status">{result}</pre>}
            <hr />
            <div className="actions">
              <button className="btn" onClick={() => save()}>
                <Check />
                {tr('Save draft')}
              </button>
            </div>
          </div>
          <div className="stack sheet">
            <button className="btn" onClick={() => go('teams')}>
              {tr('Agent Teams')} <ArrowLeft />
            </button>
            <h3>
              <Boxes /> Fusion binding
            </h3>
            <p>{tables.find((w) => w.id === sourceId)?.table?.snapshot.reference ?? app.source}</p>
            <small>{tr('Model')}</small>
            <strong>
              {current.model} · {tr('Simulated')}
            </strong>
            <small>{tr('Widgets')}</small>
            {app.widgets
              .filter((w) => w.agent === current.id)
              .map((w) => (
                <button
                  key={w.id}
                  className="link"
                  onClick={() => {
                    set({ selected: w.id })
                    go('builder')
                  }}
                >
                  {w.title}
                </button>
              ))}
            {!app.widgets.some((w) => w.agent === current.id) && <span>Not used on this canvas</span>}
            <hr />
            <small>
              <ShieldCheck /> {tr('External writes disabled')}
            </small>
            <button
              className="btn"
              onClick={() => {
                choose('Playground')
                respond('')
              }}
            >
              {tr('Open Playground')}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
