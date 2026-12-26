import { tr } from './locale'
import { useState } from 'react'
import {
  ArrowRight,
  Bot,
  Check,
  ChevronUp,
  ChevronDown,
  Copy,
  GraduationCap,
  GripVertical,
  HeartPulse,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Play,
  Upload,
  Workflow,
} from 'lucide-react'
import { motion } from 'motion/react'
import {
  type Team,
  type Config,
  type Answer,
  catalog,
  templates,
  credentials,
  createCopy,
  sampleFor,
  configError,
  testTeam,
} from './teams'
import { type App, uid, label } from './schema'
import { audit, edit, notify, go, state } from './store'
import { Field, Select, Toggle, Icon, Options, Empty } from './ui'

const path = [
  'Define Tools',
  'Define Topics',
  'Add Credentials',
  'Build Agents',
  'Create Team',
  'Test and Deploy',
] as const
const toolActions = [
  'Review the submitted learning request',
  'Make additional workers available in Ask Oracle',
  'Draft a follow-up from a reviewed answer',
  'Open the selected worker’s display',
  'Prepare a draft for human approval',
]
const descriptions = [
  'Create a course draft from an approved REST input and route it for human review.',
  'Answer benefits questions from approved policies and escalate unresolved cases.',
]
export function Teams({ app }: { app: App }) {
  const [search, filter] = useState(state().teamSearch || '')
  const [active, select] = useState('')
  const teams = app.teams ?? []
  const current = teams.find((t) => t.id === active)
  const results = templates.filter((t) => label(t + ' ' + tr(t)).includes(label(search)))
  function copy(template: Config['template']) {
    const team: Team = { id: uid(), draft: createCopy(template, teams.length), version: 0 }
    edit({ teams: [team, ...teams] })
    select(team.id)
    filter('')
    audit('Created working copy', template)
  }
  function change(team: Team) {
    edit({ teams: teams.map((t) => (t.id === team.id ? team : t)) })
  }
  return (
    <div className="teamPage">
      <aside className="auto directory">
        <div className="row">
          <h3>{tr('Agent Teams')}</h3>
          <Icon name="Browse templates" i={Plus} on={() => select('')} />
        </div>
        <label className="search">
          <Search />
          <input
            aria-label={tr('Search templates')}
            value={search}
            placeholder="Search for learning…"
            onChange={(e) => {
              filter(e.target.value)
              select('')
            }}
          />
        </label>
        <h4>{tr('Prebuilt Templates')}</h4>
        {results.map((t) => (
          <button
            key={tr(t)}
            className="record"
            onClick={() => {
              filter(t)
              select('')
            }}
          >
            <Bot />
            {tr(t)}
          </button>
        ))}
        <h4>{tr('Your Agent Teams')}</h4>
        {!teams.length && <small>Copy a template to start a team.</small>}
        {teams.map((t) => (
          <button
            key={t.id}
            className="record"
            aria-pressed={active === t.id}
            onClick={() => select(t.id)}
          >
            {t.draft.name || 'Untitled'}
            <small>{t.version ? 'v' + t.version : 'Draft'}</small>
          </button>
        ))}
      </aside>
      <div className="auto teamBody">
        {current ? (
          <TeamEditor
            key={current.id}
            team={current}
            change={change}
            app={app}
            back={() => select('')}
          />
        ) : (
          <>
            <div className="crumb">Tools / AI Agent Studio / Agent Teams</div>
            <h1>{tr('Preconfigured agent templates')}</h1>
            <p>Start with a prebuilt team. Your working copy keeps the original template intact.</p>
            <div className="teamJourney">
              {['Original template', 'Copy', 'Configure', 'Test', 'Publish'].map((t, i) => (
                <span key={tr(t)}>
                  {i > 0 && <ArrowRight />}
                  {tr(t)}
                </span>
              ))}
            </div>
            <div className="grid2">
              {results.map((t) => {
                const learning = t === templates[0]
                return (
                  <article className="templateTile stack" key={tr(t)}>
                    <div className="row">
                      {learning ? <GraduationCap /> : <HeartPulse />}
                      <small>HCM · Original template</small>
                    </div>
                    <h2>{tr(t)}</h2>
                    <p>{tr(descriptions[learning ? 0 : 1])}</p>
                    <small>
                      {tr(learning ? 'Workflow agent · REST' : 'AI agent · Benefits policy lookup')}
                    </small>
                    <button
                      className="btn primary"
                      aria-label={tr('Copy template') + ' · ' + tr(t)}
                      onClick={() => copy(t)}
                    >
                      <Copy />
                      {tr('Copy template')}
                    </button>
                  </article>
                )
              })}
            </div>
            {!results.length && (
              <Empty>
                No matching assistants.
                <button className="link" onClick={() => filter('')}>
                  Clear search
                </button>
              </Empty>
            )}
            {!search && (
              <button className="btn" onClick={() => go('workflows')}>
                <Workflow />
                Payables Agent · Invoice Inquiry
                <ArrowRight />
              </button>
            )}
            <h2>Build path</h2>
            <div className="pathSteps">
              {path.map((p, i) => (
                <div key={tr(p)}>
                  <small>0{i + 1}</small>
                  {tr(p)}
                </div>
              ))}
            </div>
            <button className="btn" onClick={() => go('agents')}>
              <Bot />
              Configure individual agents
            </button>
          </>
        )}
      </div>
    </div>
  )
}
function TeamEditor({
  team,
  app,
  change,
  back,
}: {
  team: Team
  app: App
  change: (team: Team) => void
  back: () => void
}) {
  const c = team.draft
  const learning = c.template === templates[0]
  const [page, show] = useState(learning ? 3 : 0)
  const [input, type] = useState(sampleFor(c))
  const [error, fail] = useState('')
  const [validation, verify] = useState<{ signature: string; result: Answer }>()
  const [waiting, busy] = useState(false)
  const [copied, copy] = useState(false)
  const [decision, decide] = useState('')
  const [variable, remember] = useState('')
  const signature = JSON.stringify([c, input])
  const result = validation?.signature === signature ? validation.result : null
  const isCurrent = JSON.stringify(team.release) === JSON.stringify(c)
  function patch(delta: Partial<Config>) {
    change({ ...team, draft: { ...c, ...delta } })
    verify(undefined)
    fail('')
    decide('')
  }
  const issue = configError(c)
  const publish = () => {
    if (!result || issue || isCurrent || (result.review && decision !== 'Approved')) return
    change({ ...team, version: team.version + 1, release: structuredClone(c) })
    if (state().storageError) {
      change(team)
      fail('Storage unavailable. Team release cancelled.')
      return
    }
    audit('Team published locally', c.name + ' · v' + (team.version + 1))
    notify('Team available in Ask Oracle on this draft')
  }
  async function run() {
    busy(true)
    fail('')
    verify(undefined)
    decide('')
    try {
      const result = await testTeam(c, input)
      verify({ signature, result })
      audit('Team test', c.name + ' · ' + result.topic)
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Test failed.')
    } finally {
      busy(false)
    }
  }
  function place(name: string, index = c.workers.length) {
    const members = c.workers.filter((w) => w !== name)
    if (name !== c.template && !app.agents.some((a) => a.id === name)) return
    members.splice(index, 0, name)
    patch({ workers: members })
  }
  return (
    <div className="stack teamEditor">
      <div className="crumb">
        <button onClick={back}>{tr('Agent Teams')}</button> / {c.template} / Your copy
      </div>
      <div className="row teamHead">
        <h1>{c.name || 'Untitled team'}</h1>
        <span className={'badge ' + (isCurrent ? 'success' : '')}>
          {isCurrent
            ? 'Published v' + team.version
            : team.version
              ? 'Draft · v' + team.version + ' active'
              : 'Working copy'}
        </span>
      </div>
      <div className="pathSteps">
        {path.map((t, i) => (
          <button key={tr(t)} aria-pressed={i === page} onClick={() => show(i)}>
            <small>0{i + 1}</small>
            {tr(t)}
          </button>
        ))}
      </div>
      <div className="configureGrid">
        <motion.div
          key={page}
          initial={{ opacity: 0.5, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          className="stack sheet"
        >
          {page === 0 && (
            <>
              <h2>Approved tools</h2>
              <p>
                {learning
                  ? 'Only create learning drafts from the configured input.'
                  : 'Benefits policy lookup retrieves approved passages from the demo benefits handbook.'}
              </p>
              {catalog.categories.map((t, i) => (
                <div key={tr(t)}>
                  <Toggle
                    title={tr(t)}
                    value={c.tools.includes(t)}
                    change={(on) =>
                      patch({ tools: on ? [...c.tools, t] : c.tools.filter((v) => v !== t) })
                    }
                  />
                  <small>{!learning && i === 0 ? 'Benefits policy lookup' : toolActions[i]}</small>
                </div>
              ))}
              {!learning && (
                <details>
                  <summary>Approved policy records · sample</summary>
                  {catalog.policies.map((p) => (
                    <p key={p.id}>
                      {p.id} · {p.name} — {p.answer}
                    </p>
                  ))}
                </details>
              )}
            </>
          )}
          {page === 1 && (
            <>
              <h2>{tr('Topics')}</h2>
              <Options
                title="Enabled conversation routes"
                options={catalog.topics}
                values={c.topics}
                change={(topics) => patch({ topics })}
              />
              <p>
                {learning
                  ? 'REST input is handled by the workflow. These topics apply to benefits conversations.'
                  : 'When no approved policy matches, the agent uses Conversation escalation. Greetings are answered without a lookup.'}
              </p>
              <hr />
              <Toggle
                title="Human approval"
                value={c.approval}
                change={(approval) => patch({ approval })}
              />
              <small>Required for learning drafts and escalations. No outbound action is sent.</small>
            </>
          )}
          {page === 2 && (
            <>
              <h2>{tr('Credentials')}</h2>
              <Select
                title="Credential reference"
                options={credentials}
                value={c.credential}
                change={(credential) => patch({ credential })}
              />
              <p>
                Only sandbox references are stored. Never paste passwords, API keys or access tokens into
                instructions.
              </p>
              <div className="record">
                <ShieldCheck />
                {c.credential === credentials[learning ? 1 : 2]
                  ? 'Approved for this assistant'
                  : 'Scope mismatch'}
              </div>
            </>
          )}
          {page === 3 && (
            <>
              <h2>Worker agent settings</h2>
              <div className="record">
                <Workflow />
                {c.template}
                <small>{learning ? 'Workflow agent' : 'AI agent'}</small>
              </div>
              {learning && (
                <>
                  <div className="settingsNode stack">
                    <h3>1. Review settings</h3>
                    <small>Learning creation input · worker variable</small>
                    <div className="row">
                      <code>{catalog.variable}</code>
                      <button
                        className="btn mini"
                        onClick={() => {
                          remember(catalog.variable)
                          copy(true)
                          void navigator.clipboard?.writeText(catalog.variable).catch(() => undefined)
                        }}
                      >
                        {copied ? <Check /> : <Copy />}Copy variable
                      </button>
                    </div>
                    <h3>2. Configure REST input</h3>
                    {!c.trigger ? (
                      <button className="btn" onClick={() => patch({ trigger: true, variable })}>
                        <Plus />
                        Add REST trigger
                      </button>
                    ) : (
                      <>
                        <div className="grid2">
                          <Field
                            title="REST input name"
                            value={c.variable}
                            change={(variable) => patch({ variable })}
                          />
                          <Select
                            title="Input type"
                            value={c.inputType}
                            options={['string', 'number', 'object'] as const}
                            change={(inputType) => patch({ inputType })}
                          />
                        </div>
                        <div className="row">
                          <button
                            className="link"
                            onClick={() => patch({ variable: variable || catalog.variable })}
                          >
                            Insert variable
                          </button>
                          <button className="danger" onClick={() => patch({ trigger: false })}>
                            Remove trigger
                          </button>
                        </div>
                      </>
                    )}
                    <h3>3. Set Input from message</h3>
                    <Field
                      title="Node expression"
                      mono
                      value={c.expression}
                      change={(expression) => patch({ expression })}
                      rows={2}
                      placeholder={catalog.expression}
                    />
                    <button className="link" onClick={() => patch({ expression: catalog.expression })}>
                      Use REST mapping
                    </button>
                  </div>
                </>
              )}
              <Field
                title="Worker instructions"
                rows={3}
                value={c.prompt}
                change={(prompt) => patch({ prompt })}
              />
              <Select
                title="Output settings"
                value={c.format}
                options={['Text', 'JSON'] as const}
                change={(format) => patch({ format })}
              />
            </>
          )}
          {page === 4 && (
            <>
              <h2>{tr('Create team')}</h2>
              <Field title="Team name" value={c.name} change={(name) => patch({ name })} />
              <p>
                Drag workers into the team, or click an agent to add it. The original worker handles the
                main request. Enable Integrate to select additional workers in Ask Oracle after
                publication.
              </p>
              <div
                className="dropTeam stack"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  place(e.dataTransfer.getData('text/plain'))
                }}
              >
                {c.workers.map((name, i) => (
                  <div
                    key={name}
                    className="record"
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData('text/plain', name)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      place(e.dataTransfer.getData('text/plain'), i)
                    }}
                  >
                    <GripVertical />
                    {app.agents.find((a) => a.id === name)?.name || name}
                    <span className="flex">
                      <Icon
                        i={ChevronUp}
                        name={'Move up ' + name}
                        disabled={!i}
                        on={() => place(name, i - 1)}
                      />
                      <Icon
                        i={ChevronDown}
                        name={'Move down ' + name}
                        disabled={i === c.workers.length - 1}
                        on={() => place(name, i + 1)}
                      />
                      {name !== c.template && (
                        <Icon
                          i={Trash2}
                          name={'Remove ' + name}
                          on={() => patch({ workers: c.workers.filter((w) => w !== name) })}
                        />
                      )}
                    </span>
                  </div>
                ))}
              </div>
              <div className="chips">
                {app.agents
                  .filter((a) => !c.workers.includes(a.id))
                  .map((a) => (
                    <button
                      key={a.id}
                      draggable
                      onDragStart={(e) => e.dataTransfer.setData('text/plain', a.id)}
                      onClick={() => place(a.id)}
                    >
                      <Plus />
                      {a.name}
                    </button>
                  ))}
              </div>
            </>
          )}
          {page === 5 && (
            <>
              <h2>Test and deploy</h2>
              <p>
                Test the current working copy. Publish a passing version to this application’s Ask Oracle
                menu.
              </p>
              {[
                'Approved tools',
                'Topics and human approval',
                'Credential scope',
                'Worker settings',
                'Team membership',
                'Test completed',
              ].map((t, i) => (
                <button className="record" key={tr(t)} onClick={() => show(i)}>
                  {tr(t)}
                  <small>
                    {i === 5
                      ? result
                        ? 'Passed'
                        : 'Pending'
                      : [
                          'Review',
                          c.approval ? 'Approval on' : 'Disabled',
                          c.credential,
                          c.template,
                          c.workers.length + ' workers',
                        ][i]}
                  </small>
                </button>
              ))}
              <small>
                Publication is local to this browser. Publish the application separately to update an
                existing workspace.
              </small>
            </>
          )}
          {page < 5 && (
            <button className="btn" onClick={() => show(page + 1)}>
              {tr('Next ·')} {path[page + 1]}
              <ArrowRight />
            </button>
          )}
        </motion.div>
        <div className="sheet stack testing">
          <div className="row">
            <h2>{tr('Testing')}</h2>
            <span className="badge">Simulation</span>
          </div>
          <Field
            title={learning ? 'REST payload' : 'Question'}
            rows={learning ? 5 : 3}
            mono={learning}
            value={input}
            change={(v) => {
              type(v)
              fail('')
              verify(undefined)
              decide('')
            }}
          />
          {learning ? (
            <button
              className="link"
              onClick={() => {
                type(sampleFor(c))
                verify(undefined)
                decide('')
                fail('')
              }}
            >
              Restore sample input
            </button>
          ) : (
            <div className="chips">
              {['Hello', 'What is the annual leave policy?', 'Ask a human'].map((q) => (
                <button
                  key={q}
                  onClick={() => {
                    type(q)
                    verify(undefined)
                    fail('')
                    decide('')
                  }}
                >
                  {q}
                </button>
              ))}
            </div>
          )}
          <button className="btn" disabled={waiting} onClick={() => void run()}>
            <Play />
            {waiting ? 'Validating…' : 'Run and Validate'}
          </button>
          {error ? (
            <p role="alert" className="danger">
              {error}
            </p>
          ) : issue ? (
            <small>{issue}</small>
          ) : null}
          {result && (
            <div role="status" className="testResult stack">
              <strong className="success">Validation passed</strong>
              <small>{result.trace.join(' → ')}</small>
              {c.format === 'JSON' ? <pre>{JSON.stringify(result, null, 2)}</pre> : <p>{result.text}</p>}
              <small>{result.source} · Sample</small>
              {result.review &&
                (decision ? (
                  <strong>{decision} · simulation only</strong>
                ) : (
                  <div className="row">
                    {['Approve', 'Reject'].map((v) => (
                      <button
                        className="btn"
                        key={v}
                        onClick={() => {
                          decide(v === 'Approve' ? 'Approved' : 'Rejected')
                          audit('Team review', v + ' · ' + c.name)
                        }}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                ))}
            </div>
          )}
          <button
            className="btn primary"
            disabled={
              !result || isCurrent || waiting || !!issue || (result.review && decision !== 'Approved')
            }
            onClick={publish}
          >
            <Upload />
            {tr('Publish team')}
          </button>
          {team.version > 0 && (
            <button className="link" onClick={() => go('builder')}>
              {tr('Open in Builder')} <ArrowRight />
            </button>
          )}
          <small>
            Version {team.version} · {c.workers.length} worker(s)
          </small>
        </div>
      </div>
    </div>
  )
}
