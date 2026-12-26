import { useState, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'motion/react'
import {
  ArrowRight,
  Bot,
  Check,
  CircleCheck,
  CircleAlert,
  Database,
  Download,
  FileDiff,
  GitBranch,
  History,
  Cable,
  Network,
  Play,
  RotateCcw,
  ShieldCheck,
  Terminal,
  Wrench,
  Workflow,
  LoaderCircle,
} from 'lucide-react'
import { tr, phrase } from './locale'
import { Window } from './ui'
import {
  edit,
  go,
  modal,
  useStudio,
  notify,
  exportDefinition,
  publish,
  audit,
  runWorkflow,
  set,
} from './store'
import { check, displayType, saveFile, stamp, type App, domainOf } from './schema'
import { reason } from './framework'
import type { Snapshot } from './retail'
import { changeSet } from './ChangeSet'

const tabs = [
  ['Review changes', FileDiff],
  ['Orchestration', Network],
  ['Version history', History],
  ['Oracle CLI', Terminal],
] as const
export function DeliveryButton() {
  return (
    <button
      className="deliveryLink"
      title={tr('Review changes')}
      aria-label={tr('Review changes')}
      onClick={() => modal('delivery')}
    >
      <GitBranch />
      <span>{tr('Review changes')}</span>
    </button>
  )
}
export function Delivery({ data, initial }: { data: Snapshot; initial: string }) {
  const { app, projects, active } = useStudio()
  const project = projects.find((p) => p.draft.id === active)!
  const releases =
    project.history ??
    (project.released
      ? [{ app: project.released, version: project.version, note: '', date: project.updated ?? 0 }]
      : [])
  const [baseline, compare] = useState(project.version)
  const [group, filter] = useState('')
  const [note, write] = useState('')
  const [tab, page] = useState(initial === 'cli' ? 3 : initial === 'map' ? 1 : 0)
  const [restore, choose] = useState(0)
  const previous = releases.find((v) => v.version === baseline)
  const issues = check(app)
  const changes = useMemo(() => changeSet(app, previous?.app), [app, previous?.app])
  const rows = group ? changes.filter((r) => r.group === group) : changes
  const [review, approve] = useState(false)
  const [sign, signOff] = useState('')
  const current = JSON.stringify(app)
  const approved = review && sign === current
  const title = tr('Review changes')
  return (
    <Window title={tr('Application delivery')} wide>
      <div className="delivery">
        <header>
          <span>
            <GitBranch />
            {app.name}
          </span>
          <small>
            {project.version ? 'v' + project.version : tr('New application')} <ArrowRight />{' '}
            {tr('Draft')} · v{project.version + 1}
          </small>
        </header>
        <nav>
          {tabs.map(([name, G], i) => (
            <button key={name} aria-pressed={tab === i} onClick={() => page(i)}>
              <G />
              {tr(name)}
            </button>
          ))}
        </nav>
        <motion.div
          className="deliveryPage"
          key={tab}
          initial={{ opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18 }}
        >
          {tab === 0 && (
            <>
              <div className="reviewTools">
                <strong>
                  {tr('Changes')} ({changes.length})
                </strong>
                <select aria-label={tr('Filter')} value={group} onChange={(e) => filter(e.target.value)}>
                  <option value="">{tr('All modules')}</option>
                  {Array.from(new Set(changes.map((row) => row.group))).map((g) => (
                    <option key={g}>{g}</option>
                  ))}
                </select>
                {releases.length > 0 && (
                  <select
                    aria-label={tr('Compare with')}
                    value={baseline}
                    onChange={(e) => {
                      compare(+e.target.value)
                      filter('')
                      approve(false)
                    }}
                  >
                    {releases.map((v) => (
                      <option key={v.version} value={v.version}>
                        {tr('Compare with')} v{v.version}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div className="reviewList">
                <div className="changeRow headings">
                  <span>{tr('Component')}</span>
                  <span>{tr('Before')}</span>
                  <span>{tr('After')}</span>
                </div>
                {rows.map((r, i) => (
                  <div className="changeRow" key={i}>
                    <span>
                      <small>{r.group}</small>
                      {r.name}
                    </span>
                    <span className={r.before ? 'oldValue' : ''}>{r.before || '—'}</span>
                    <span className={r.after ? 'newValue' : ''}>{r.after || '—'}</span>
                  </div>
                ))}
                {!rows.length && <p className="nothing">{tr('No changes')}</p>}
              </div>
              <div className="releaseChecks">
                {issues.length ? (
                  <button onClick={() => modal('validate')}>
                    <CircleAlert />
                    {issues[0]}
                  </button>
                ) : (
                  <span>
                    <CircleCheck />
                    {tr('Schema valid')}
                  </span>
                )}
                <button
                  onClick={() => {
                    go('builder')
                    runWorkflow()
                  }}
                >
                  <Play />
                  {tr('Test workflow')}
                </button>
                <button onClick={() => page(1)}>
                  <Network />
                  {tr('Review dependencies')}
                </button>
              </div>
              <input
                value={note}
                placeholder={tr('Release notes')}
                aria-label={tr('Release notes')}
                maxLength={160}
                onChange={(e) => write(e.target.value)}
              />
              <label className="signoff">
                <input
                  type="checkbox"
                  checked={approved}
                  disabled={!!issues.length || baseline !== project.version}
                  onChange={(e) => {
                    approve(e.target.checked)
                    signOff(current)
                  }}
                />
                {baseline !== project.version
                  ? tr('Compare with the latest release to continue.')
                  : tr('I reviewed the changes for local release.')}
              </label>
            </>
          )}
          {tab === 1 && <Orchestration app={app} data={data} />}
          {tab === 2 && (
            <div className="releaseList">
              <div className="reviewTools">
                <strong>{tr('Local versions')}</strong>
                <button onClick={() => modal('versions')}>
                  <Database />
                  {tr('Application versions')}
                </button>
              </div>
              {!releases.length && <p className="nothing">{tr('No saved versions')}</p>}
              {[...releases].reverse().map((r) => (
                <article key={r.version}>
                  <History />
                  <div>
                    <strong>
                      v{r.version} · {r.app.name}
                    </strong>
                    <small>
                      {r.date ? stamp(r.date) + ' ICT · ' : ''}
                      {r.app.widgets.length} {tr('Widgets')} · {r.app.comms.length}{' '}
                      {tr('Communications')}
                    </small>
                    {r.note && <p>{r.note}</p>}
                  </div>
                  <button
                    onClick={() => {
                      compare(r.version)
                      filter('')
                      approve(false)
                      page(0)
                    }}
                  >
                    {tr('Compare')}
                  </button>
                  <button
                    onClick={() => {
                      if (restore !== r.version) {
                        choose(r.version)
                        return
                      }
                      edit(structuredClone(r.app))
                      set({ selected: '' })
                      audit('Restored draft', 'v' + r.version)
                      go('builder')
                      notify('Draft restored')
                    }}
                  >
                    <RotateCcw />
                    {restore === r.version ? tr('Confirm restore') : tr('Restore draft')}
                  </button>
                </article>
              ))}
            </div>
          )}
          {tab === 3 && <OracleExport app={app} valid={!issues.length} />}
        </motion.div>
        <footer>
          <small>
            {tr('Local only')} · {tr('No external actions')}
          </small>
          <button
            className="btn"
            onClick={() =>
              saveFile(
                app.code + '.review.json',
                JSON.stringify(
                  {
                    ...exportDefinition(app),
                    review: {
                      baseVersion: baseline,
                      nextVersion: project.version + 1,
                      changes,
                      note,
                      reviewed: approved,
                      issues,
                    },
                  },
                  null,
                  2,
                ),
              )
            }
          >
            <Download />
            {tr('Export JSON')}
          </button>
          {tab === 0 ? (
            <button
              className="btn primary"
              disabled={!!issues.length || !approved || baseline !== project.version}
              onClick={() => publish(note)}
            >
              {tr('Publish')} v{project.version + 1}
            </button>
          ) : (
            <button className="btn primary" onClick={() => page(0)}>
              {title}
            </button>
          )}
        </footer>
      </div>
    </Window>
  )
}

function Orchestration({ app, data }: { app: App; data: Snapshot }) {
  const role = useStudio((s) => s.role)
  const [id, focus] = useState(
    app.widgets.find((w) => w.orchestration === 'Supervisor Team')?.id ?? app.widgets[0]?.id,
  )
  const w = app.widgets.find((w) => w.id === id)
  const [test, simulate] = useState('')
  if (!w)
    return (
      <button
        className="btn"
        onClick={() => {
          go('builder')
          modal('section')
        }}
      >
        {tr('Add section')}
      </button>
    )
  const agent = app.agents.find((a) => a.id === w.agent)!
  const supervisor = w.orchestration === 'Supervisor Team'
  const flow = app.actions?.find((a) => a.id === w.actionId) ?? app
  return (
    <section className="coordination">
      <div className="reviewTools">
        <strong>{tr('Agent slots')}</strong>
        <select
          aria-label={tr('Agent slots')}
          value={id}
          onChange={(e) => {
            focus(e.target.value)
            simulate('')
          }}
        >
          {app.widgets.map((a) => (
            <option value={a.id} key={a.id}>
              {tr(a.title)}
            </option>
          ))}
        </select>
        <select
          aria-label={tr('Orchestration')}
          value={w.orchestration ?? 'Workflow'}
          onChange={(e) => {
            edit({
              widgets: app.widgets.map((x) =>
                x.id === w.id
                  ? {
                      ...x,
                      orchestration: e.target.value === 'Workflow' ? 'Workflow' : 'Supervisor Team',
                    }
                  : x,
              ),
            })
            simulate('')
          }}
        >
          <option value="Workflow">{tr('Workflow')}</option>
          <option value="Supervisor Team">{tr('Supervisor Team')}</option>
        </select>
      </div>
      <div className="teamMap">
        <div className="mapRoot">
          <Bot />
          <span>
            {tr(w.title)}
            <small>
              {tr(w.orchestration ?? 'Workflow')} · {role}
            </small>
          </span>
        </div>
        <div className="mapBranches">
          {(supervisor ? app.widgets : [w])
            .filter((a, i, list) => list.findIndex((b) => b.agent === a.agent) === i)
            .map((a) => (
              <button
                key={a.id}
                aria-pressed={w.agent === a.agent}
                onClick={() => {
                  go('agents')
                  set({ agent: a.agent })
                }}
              >
                <Bot />
                <span>
                  {tr(a.agent)}
                  <small>
                    {domainOf(a.agent)} · {tr('Agent')}
                  </small>
                </span>
              </button>
            ))}
        </div>
        <div className="flowRibbon">
          {flow.nodes.map((n, i) => (
            <span key={n.id}>
              {i > 0 && <ArrowRight />}
              {tr(n.type)}
            </span>
          ))}
        </div>
      </div>
      <div className="wiring">
        <button
          onClick={() => {
            go('builder')
            modal('sources')
          }}
        >
          <Database />
          <span>
            {tr('Business object')}
            <small>{w.table?.snapshot.provider ?? tr(app.source)}</small>
          </span>
        </button>
        <button onClick={() => go('connectors')}>
          <Cable />
          <span>
            {tr('Connectors')}
            <small>{app.connectors?.map((c) => c.name).join(', ') || tr('Data sources')}</small>
          </span>
        </button>
        <button
          onClick={() => {
            go('agents')
            set({ agent: agent.id })
          }}
        >
          <Wrench />
          <span>
            {tr('Tools')}
            <small>{agent.tools.map((k) => tr(k)).join(', ') || '—'}</small>
          </span>
        </button>
        <button onClick={() => go('policy')}>
          <ShieldCheck />
          <span>
            {tr('Policy')}
            <small>
              {app.policyModel?.name ??
                agent.roles.filter((r) => app.roles.some((v) => v === r)).join(' · ')}
            </small>
          </span>
        </button>
      </div>
      <div className="releaseChecks">
        <button
          onClick={() => {
            try {
              const insight = reason(app, w, data, role)
              simulate(
                [
                  insight.primary.insight,
                  ...insight.contributors.map((o) => o.insight),
                  insight.recommendation,
                ].join('\n'),
              )
            } catch {
              simulate(tr('Access restricted'))
            }
          }}
        >
          <Play />
          {tr('Test team')}
        </button>
        <button onClick={() => go('actions')}>
          <Workflow />
          {tr('Action Editor')}
        </button>
        <button
          onClick={() => {
            go('builder')
            modal('framework:' + id)
          }}
        >
          {tr('App framework')}
          <ArrowRight />
        </button>
      </div>
      {test && (
        <div role="status" className="teamAnswer">
          {test}
        </div>
      )}
    </section>
  )
}
function OracleExport({ app, valid }: { app: App; valid: boolean }) {
  const url = '/api/devops/oracle'
  const info = useQuery({
    queryKey: ['oracle-cli'],
    retry: false,
    enabled: location.protocol.startsWith('http'),
    queryFn: async () => {
      const r = await fetch(url, { cache: 'no-store' })
      if (!r.ok) throw Error()
      return (await r.json()) as { version: string | null; tokenRequired: boolean }
    },
  })
  const [codes, bind] = useState(() =>
    app.widgets.map((w) => 'XX_' + w.agent.toUpperCase().replaceAll(' ', '_')),
  )
  const [token, authorize] = useState('')
  const [working, busy] = useState(false)
  const [status, answer] = useState('')
  const [ok, checked] = useState(false)
  const canExport =
    valid &&
    app.columns < 3 &&
    codes.length <= 16 &&
    codes.every((code) => /^[A-Z][A-Z0-9_]{1,59}$/.test(code))
  async function build() {
    busy(true)
    answer('')
    checked(false)
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
        },
        body: JSON.stringify({
          title: app.name,
          code: app.code,
          subtitle: app.subtitle ?? '',
          columns: app.columns,
          summary: app.summary ? app.summaryPrompt || app.name : '',
          slots: app.widgets.map((w, i) => ({
            code: codes[i],
            title: w.title,
            prompt: w.prompt,
            display: displayType(w.kind),
          })),
        }),
      })
      if (!r.ok)
        throw Error(
          r.status === 401
            ? tr('Access denied')
            : r.status === 429
              ? tr('Try again.')
              : tr('Check the application and agent codes.'),
        )
      const body = await r.json()
      if (body.checked !== true || body.artifact?.status !== 'DRAFT' || body.artifact?.code !== app.code)
        throw Error()
      saveFile(app.code.toLowerCase() + '.app', JSON.stringify(body.artifact, null, 2))
      checked(true)
      answer(tr('Validated draft') + ' · ' + app.code + ' · ' + tr('Warnings') + ' ' + body.warnings)
      audit('Oracle CLI · validate-app', app.code)
    } catch (e) {
      answer(e instanceof Error && e.message ? e.message : tr('Gateway offline'))
    } finally {
      busy(false)
      authorize('')
    }
  }
  return (
    <section className="oracleExport">
      <div className="releaseChecks">
        <strong>Fusion AI Agent Studio CLI</strong>
        <span>
          {info.isFetching ? (
            '…'
          ) : info.data?.version ? (
            <>
              <CircleCheck />
              26D · {info.data.version}
            </>
          ) : (
            tr('Gateway offline')
          )}
        </span>
      </div>
      <p>
        {phrase(
          'Map each panel to a Fusion workflow or team code. XX_ codes are local placeholders. The first panel also supplies the summary.',
          'Ánh xạ từng ô tới mã workflow hoặc nhóm Fusion. Mã XX_ chỉ dùng thử. Ô đầu tiên phụ trách phần tóm tắt.',
          '各パネルにワークフローまたはチームのコードを指定します。XX_ は仮のコードです。先頭パネルで要約します。',
          'اربط كل لوحة برمز سير عمل أو فريق. رموز XX_ مؤقتة. تتولى اللوحة الأولى الملخص.',
        )}
      </p>
      {app.widgets.map((w, i) => (
        <label className="appBinding" key={w.id}>
          <span>
            {tr(w.title)}
            <small>{tr(displayType(w.kind))}</small>
          </span>
          <input
            value={codes[i]}
            disabled={working}
            onChange={(e) => {
              bind(codes.map((v, j) => (i === j ? e.target.value.toUpperCase() : v)))
              answer('')
            }}
          />
        </label>
      ))}
      <small>
        {phrase(
          'Exports the layout, prompts and agent references. Review access, actions and communications in Fusion before deployment.',
          'Xuất bố cục, prompt và tham chiếu agent. Kiểm tra quyền, hành động và liên lạc trong Fusion trước triển khai.',
          'レイアウト、プロンプト、エージェント参照を出力。権限、アクションと通信は Fusion で確認してください。',
          'يتم تصدير التخطيط والتعليمات ومراجع الوكلاء. راجع الأذونات والإجراءات والاتصالات في Fusion.',
        )}
      </small>
      {!canExport && (
        <p role="alert">
          {tr('Use a valid app with 1–2 columns, up to 16 slots and valid agent codes.')}
        </p>
      )}
      {info.data?.tokenRequired && (
        <input
          type="password"
          autoComplete="off"
          aria-label={tr('Gateway access token')}
          placeholder={tr('Gateway access token')}
          value={token}
          onChange={(e) => authorize(e.target.value)}
        />
      )}
      <div className="releaseChecks">
        <button
          className="btn primary"
          disabled={!canExport || working || !info.data?.version || (info.data.tokenRequired && !token)}
          onClick={build}
        >
          {working ? <LoaderCircle className="spin" /> : <Download />}
          {tr('Validate & export .app')}
        </button>
        {status && (
          <span role="status">
            {ok ? <Check /> : <CircleAlert />}
            {status}
          </span>
        )}
      </div>
    </section>
  )
}
