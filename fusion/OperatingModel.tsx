import { SystemRuns } from './SystemRuns'
import { PersonaAccess } from './PersonaAccess'
import { tr } from './locale'
import { ModuleLayer, NoMatches, matches } from './ModuleLayer'
import { credentials, templates } from './teams'
import { useState, useEffect } from 'react'
import {
  ArrowRight,
  Server,
  RefreshCw,
  ChevronDown,
  History,
  Cable,
  CheckCircle2,
  LockKeyhole,
  ShieldCheck,
  ClipboardList,
  Workflow,
  Download,
  Play,
  Plus,
  Trash2,
  Cloud,
  UserRoundCog,
  UsersRound,
} from 'lucide-react'
import { z } from 'zod'
import { go, modal, audit, notify, useStudio, set } from './store'
import { type App, type Screen, saveFile } from './schema'
import { Toggle, Field, Select } from './ui'
import { catalog, getHistory, invoiceGraph, runControl, type Run } from './control'

const foundation = [
  ['Enable Security Console integration', 'ORA_ASE_SAS_INTEGRATION_ENABLED · YES · Site'],
  ['Run Security Imports', 'Import User and Role Application Security Data'],
  ['Synchronize security data', 'Import roles and users to the application security store'],
  ['Index AI Help Agent content', 'Build the sample help index after security imports'],
  ['Enable HCM PWA', 'ORA_HCM_VBCS_PWA_ENABLED · Y · Site'],
]
const runtime = 'ORA_DR_FAI_GENERATIVE_AI_AGENT_RUNTIME_DUTY'
const admin = 'ORA_DR_FAI_GENERATIVE_AI_AGENT_HCM_ADMINISTRATOR_DUTY'
const chat = 'HRC_ACCESS_AI_AGENT_CHAT_PRV'
const alternatives = ['HRS_ACCESS_AI_AGENT_CHAT_PRIV', 'HRC_ACCESS_AI_AGENT_CHAT_PRIV']
const optional = [
  ['External REST authentication', 'ORA_FND_TRAP_PRIV'],
  ['Channel Manifest and External Chat Correlation', 'CRUD · AllRowsAllFields'],
  ['Workflow schedules', 'ORA_DR_BATCH_JOB_MANAGER_DUTY'],
]
const roleSchema = z.object({
  name: z.string().trim().min(1).max(60),
  type: z.enum(['Explorer', 'HCM administrator', 'Integration manager']),
  groups: z.boolean(),
  team: z.enum(['Payables', 'Benefits', 'Learning']),
  extensions: z.array(z.string()),
})
type Role = z.infer<typeof roleSchema>
const fresh: Role = {
  name: 'Payables Explorer',
  type: 'Explorer',
  team: 'Payables',
  groups: false,
  extensions: [],
}
function grants(role: Role) {
  const duties =
    role.type === 'Explorer' ? [chat, runtime] : role.type === 'HCM administrator' ? [admin] : []
  const extension =
    role.type === 'Integration manager'
      ? role.extensions.filter((code) => optional.some((o) => o[1] === code))
      : []
  const channels = extension.includes(optional[1][1])
    ? ['Channel Manifest', 'External Chat Correlation'].flatMap((resource) =>
        ['Create', 'Read', 'Update', 'Delete'].map((action) => ({
          resource,
          action,
          scope: 'AllRowsAllFields',
        })),
      )
    : []
  return { duties: [...duties, ...extension.filter((c) => c !== optional[1][1])], channels }
}
const planSchema = z.object({
  complete: z.number().min(0).max(5).int(),
  roles: z.array(roleSchema),
  reviewed: z.boolean(),
})
type Plan = z.infer<typeof planSchema>
const key = 'studio.dev.access.v1'
function readPlan(): Plan {
  try {
    return planSchema.parse(JSON.parse(localStorage.getItem(key) || ''))
  } catch {
    return { complete: 0, roles: [], reviewed: false }
  }
}
function Policy({ query, reset }: { query: string; reset: () => void }) {
  const [plan, apply] = useState(readPlan),
    [role, edit] = useState<Role>(fresh),
    [job, run] = useState(-1)
  const explorer = plan.roles.filter((r) => r.type === 'Explorer')
  const checks = [
    ['SAS enabled at Site level', plan.complete >= 1],
    ['Security imports completed in order', plan.complete >= 3],
    ['AI Help Agent content indexed', plan.complete >= 4],
    ['HCM PWA enabled', plan.complete >= 5],
    ['Permission groups enabled', !!plan.roles.length && plan.roles.every((r) => r.groups)],
    [
      'Explorer includes only chat and runtime duty',
      !!explorer.length && explorer.every((r) => grants(r).duties.length === 2),
    ],
    ['Agent team visibility reviewed', plan.reviewed && !!plan.roles.length],
  ] as const
  function update(next: Plan) {
    try {
      localStorage.setItem(key, JSON.stringify(next))
      apply(next)
    } catch {
      notify('Cannot save this access plan on the device.')
    }
  }
  useEffect(() => {
    if (job < 0) return
    const timer = setTimeout(() => {
      const next = { ...plan, complete: job + 1 }
      update(next)
      run(-1)
      audit('Simulated foundation task', foundation[job][0])
    }, 550)
    return () => clearTimeout(timer)
  }, [job, plan])
  const added = plan.roles.some((r) => r.name.toLowerCase() === role.name.trim().toLowerCase())
  function add() {
    const clean = roleSchema.safeParse(role)
    if (!clean.success || added) return notify('Choose a unique role name of 1–60 characters.')
    update({ ...plan, reviewed: false, roles: [...plan.roles, clean.data] })
    audit('Custom role added · DEV', role.name)
    edit({ ...fresh, name: '' })
  }
  const exportPlan = () =>
    saveFile(
      'fusion-security-review.json',
      JSON.stringify(
        {
          target: 'DEV simulation only',
          verifiedAgainstTenant: false,
          readyForProduction: false,
          foundation: foundation.map(([task, reference], i) => ({
            task,
            reference,
            simulated: plan.complete > i,
          })),
          roles: plan.roles.map((r) => ({ ...r, ...grants(r) })),
          checks,
          verifyWithTenant: [
            'ORA_ASE_SAS_INTERGRATION_ENABLED',
            chat,
            ...alternatives,
            admin,
            runtime,
            ...optional.map((o) => o[1]),
          ],
        },
        null,
        2,
      ),
    )
  const visible = [
    matches(query, 'Platform foundation', ...foundation.flat()),
    matches(
      query,
      'Role design',
      'Custom role name',
      'Enable permission groups',
      'Role profile',
      'Explorer',
      'HCM administrator',
      'Integration manager',
      runtime,
      admin,
      chat,
      ...optional.flat(),
    ),
    matches(
      query,
      'Agent access',
      'Team visibility reviewed',
      ...plan.roles.flatMap((r) => [r.name, r.team, r.type]),
    ),
    matches(query, 'Deployment checklist', ...checks.map(([name]) => name)),
    matches(
      query,
      'Tenant verification required',
      chat,
      ...alternatives,
      'ORA_ASE_SAS_INTERGRATION_ENABLED',
    ),
  ]
  if (!visible.some(Boolean)) return <NoMatches reset={reset} />
  return (
    <div className="policyGrid">
      <div className="policyStack" hidden={!visible.slice(0, 3).some(Boolean)}>
        {visible[0] && (
          <article>
            <h2>
              <Cloud />
              {tr('Platform foundation')}
            </h2>
            <p>{tr('Simulate the site configuration and run each job in sequence.')}</p>
            {foundation.map(([title, caption], i) => (
              <div className="policyRow" key={tr(title)}>
                <b>{i + 1}</b>
                <span>
                  <strong>{tr(title)}</strong>
                  <small>{tr(caption)}</small>
                </span>
                {plan.complete > i ? (
                  <CheckCircle2 className="passed" />
                ) : (
                  <button
                    className="btn"
                    disabled={job >= 0 || plan.complete !== i}
                    onClick={() => run(i)}
                  >
                    {tr(job === i ? 'Running…' : 'Simulate')}
                  </button>
                )}
              </div>
            ))}
          </article>
        )}
        {visible[1] && (
          <article>
            <h2>
              <UserRoundCog />
              {tr('Role design')}
            </h2>
            <div className="accessFields">
              <Field
                title="Custom role name"
                value={role.name}
                change={(name) => edit({ ...role, name })}
              />
              <Select
                title="Role profile"
                options={['Explorer', 'HCM administrator', 'Integration manager'] as const}
                value={role.type}
                change={(type) => edit({ ...role, type, name: role.team + ' ' + type, extensions: [] })}
              />
              <Select
                title="Agent team"
                options={['Payables', 'Benefits', 'Learning'] as const}
                value={role.team}
                change={(team) => edit({ ...role, team, name: team + ' ' + role.type })}
              />
              <Toggle
                title="Enable permission groups"
                value={role.groups}
                change={(groups) => edit({ ...role, groups })}
              />
            </div>
            {role.type === 'Integration manager' && (
              <div className="policyStack">
                <p>Optional extensions. Select only the operations that this role requires.</p>
                {optional.map(([label, code]) => (
                  <div key={code}>
                    <Toggle
                      title={label}
                      value={role.extensions.includes(code)}
                      change={(on) =>
                        edit({
                          ...role,
                          extensions: on
                            ? [...role.extensions, code]
                            : role.extensions.filter((v) => v !== code),
                        })
                      }
                    />
                    <small>{code}</small>
                  </div>
                ))}
              </div>
            )}
            <div className="grantList">
              {grants(role).duties.map((code) => (
                <code key={code}>{code}</code>
              ))}
              {grants(role).channels.map((g) => (
                <code key={g.resource + g.action}>
                  {g.action} · {g.resource} · {g.scope}
                </code>
              ))}
            </div>
            <button
              className="btn primary"
              onClick={add}
              disabled={
                added ||
                !role.name.trim() ||
                job >= 0 ||
                (role.type === 'Integration manager' && !role.extensions.length)
              }
            >
              <Plus />
              {tr('Create custom role')}
            </button>
          </article>
        )}
        {visible[2] && (
          <article>
            <h2>
              <ShieldCheck />
              {tr('Agent access')}
            </h2>
            {!plan.roles.length && <p>{tr('Create a role to review visibility by team.')}</p>}
            {plan.roles.map((r) => (
              <div key={r.name} className="policyRow">
                <span>
                  <strong>{r.name}</strong>
                  <small>
                    {r.team} only · {r.type} · {r.groups ? 'Groups enabled' : 'Groups disabled'}
                  </small>
                </span>
                <button
                  disabled={job >= 0}
                  aria-label={'Remove ' + r.name}
                  onClick={() =>
                    update({ ...plan, reviewed: false, roles: plan.roles.filter((o) => o !== r) })
                  }
                >
                  <Trash2 />
                </button>
              </div>
            ))}
            {!!plan.roles.length && (
              <Toggle
                title="Team visibility reviewed"
                value={plan.reviewed}
                change={(reviewed) => update({ ...plan, reviewed })}
              />
            )}
          </article>
        )}
      </div>
      <div className="policyStack" hidden={!visible.slice(3).some(Boolean)}>
        {visible[3] && (
          <article>
            <h2>
              <ClipboardList />
              {tr('Deployment checklist')}
            </h2>
            <strong>
              {checks.filter((row) => row[1]).length} of {checks.length} simulated checks
            </strong>
            {checks.map(([title, ok]) => (
              <div className="reviewItem" key={tr(title)}>
                <CheckCircle2 className={ok ? 'passed' : ''} />
                {tr(title)}
              </div>
            ))}
            <button className="btn" onClick={exportPlan}>
              <Download />
              {tr('Export review plan')}
            </button>
          </article>
        )}
        {visible[4] && (
          <article>
            <h2>{tr('Tenant verification required')}</h2>
            <p>
              No site change, user grant or job is submitted to Fusion. Confirm profile and privilege
              codes against the target release.
            </p>
            <p>
              Check the supplied spelling <code>ORA_ASE_SAS_INTERGRATION_ENABLED</code> against the site
              catalog. Confirm which chat policy applies before assigning privileges.
            </p>
            {[chat, ...alternatives].map((code) => (
              <code key={code}>{code}</code>
            ))}
          </article>
        )}
      </div>
    </div>
  )
}
function Credentials({
  app,
  store,
  query,
  reset,
}: {
  app: App
  store: string
  query: string
  reset: () => void
}) {
  const references = ['DEV / Payables reader', ...credentials.slice(1)]
    .map((name, i) => ({
      name,
      target: i === 0 ? 'Invoice Inquiry' : templates[i - 1],
      owner: i === 0 ? 'ERP' : 'HCM',
      teams: (app.teams ?? []).filter((team) => team.draft.credential === name),
    }))
    .filter((r) => matches(query, r.name, r.target, r.owner, ...r.teams.map((t) => t.draft.name)))
  const storage =
    store === 'adb'
      ? 'Autonomous Database · mTLS'
      : store === 'sqlite'
        ? 'SQLite · DEV'
        : store === 'offline'
          ? 'Browser simulation'
          : tr('Unavailable')
  const showStorage = matches(query, 'Workflow storage', storage)
  if (!references.length && !showStorage) return <NoMatches reset={reset} />
  return (
    <>
      {!!references.length && (
        <h2>
          <LockKeyhole />
          {tr('Credential references')}
        </h2>
      )}
      {references.map((r) => (
        <div key={r.name} className="flowRow credentialRow">
          <div>
            <strong>{tr(r.name)}</strong>
            <p>{tr('DEV reference only')}</p>
          </div>
          <div>
            <small>{tr('Family')}</small>
            {r.owner}
          </div>
          <div>
            <small>{tr('Used by')}</small>
            {r.teams.map((t) => t.draft.name).join(', ') || tr(r.target)}
          </div>
          <button
            className="btn"
            onClick={() => {
              if (r.owner === 'ERP') go('workflows')
              else {
                set({ teamSearch: r.target })
                go('teams')
              }
            }}
          >
            {tr('Open')} <ArrowRight />
          </button>
        </div>
      ))}
      {showStorage && (
        <div className="storageRow">
          <Cloud />
          <div>
            <strong>
              {tr('Workflow storage')} · {storage}
            </strong>
            <p>{tr('Database credentials and wallets stay on the server.')}</p>
          </div>
          <button className="btn" onClick={() => go('connectors')}>
            {tr('Connectors')}
            <ArrowRight />
          </button>
        </div>
      )}
    </>
  )
}

function RunDetails({ run }: { run: Run }) {
  return (
    <details className="runDetails">
      <summary>
        <ChevronDown />
        {run.trace.length} {tr('steps')}
      </summary>
      {run.trace.map((step, index) => (
        <div key={index}>
          <b>{index + 1}</b>
          <span>
            <strong>{tr(step.title)}</strong> · {step.kind}
            <p>{step.output}</p>
          </span>
        </div>
      ))}
      {run.answer && <p>{run.answer}</p>}
    </details>
  )
}
export function OperatingModel({ screen, app }: { screen: Screen; app: App }) {
  const [query, search] = useState('')
  const [personas, configure] = useState(true)
  const [total, setTotal] = useState<number>()
  const [revision, refresh] = useState(0)
  const [loading, load] = useState(screen !== 'policy')
  const [runs, list] = useState<Run[]>([]),
    [store, backend] = useState(''),
    [error, fail] = useState('')
  const [progress, score] = useState<string[]>([]),
    [busy, wait] = useState(false)
  const last = useStudio((s) => s.lastRun)
  useEffect(() => {
    if (screen === 'policy') return
    let live = true
    load(true)
    fail('')
    getHistory()
      .then((result) => {
        if (live) {
          setTotal(result.teamMetrics?.total)
          list(result.runs)
          backend(result.storage)
        }
      })
      .catch((e) => {
        if (live) {
          fail(e.message)
          setTotal(undefined)
          list([])
          backend('')
        }
      })
      .finally(() => {
        if (live) load(false)
      })
    return () => {
      live = false
    }
  }, [screen, revision])
  async function action(r: Run, command: 'approve' | 'reject') {
    wait(true)
    fail('')
    try {
      const next = await runControl(r.graph, r.question, command, r)
      list((items) => items.map((x) => (x.id === r.id ? next : x)))
      audit('Payables approval · ' + command, next.status)
      notify(next.status + ' · simulation only')
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  async function evaluate() {
    wait(true)
    score([])
    fail('')
    try {
      for (const [i, q] of catalog.samples.entries()) {
        const next = await runControl(app.control ?? invoiceGraph(), q, 'run')
        const ok =
          next.status === 'Completed' &&
          (i < 3
            ? next.context.found === true && next.answer.includes(q.match(/INV-\d{4}/)![0])
            : i === 3
              ? next.context.found === false && next.answer.includes('INV-9999')
              : i === 4
                ? next.context.intent === 'Review' && !next.context.found
                : !next.context.invoice && !next.context.found)
        score((rows) => rows.concat((ok ? 'Pass' : 'Review') + ' · ' + q + ' · ' + next.status))
        list((items) => [next, ...items].slice(0, 12))
      }
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  const approvals = screen === 'approvals'
  const monitoring = screen === 'monitor'
  const name =
    screen === 'policy'
      ? 'Policy'
      : screen === 'credentials'
        ? 'Credentials'
        : approvals
          ? 'Approvals'
          : 'Monitoring and Evaluation'
  const placeholder =
    screen === 'policy'
      ? 'Search policies'
      : screen === 'credentials'
        ? 'Search credentials'
        : approvals
          ? 'Search approvals'
          : 'Search executions'
  const all = runs.filter((r) => !approvals || r.status === 'Approval')
  const visible = all.filter((r) =>
    matches(query, r.question, r.graph.name, r.status, r.answer, ...r.trace.map((t) => t.title)),
  )
  const applicationApproval =
    approvals && last?.status === 'Approval' && matches(query, app.name, 'Review application action')
  const reset = () => search('')
  const actions =
    screen === 'policy' ? (
      <>
        <button
          aria-pressed={personas}
          onClick={() => {
            reset()
            configure(true)
          }}
        >
          <UsersRound />
          {tr('Persona access')}
        </button>
        <button
          aria-pressed={!personas}
          onClick={() => {
            reset()
            configure(false)
          }}
        >
          <LockKeyhole />
          {tr('Security setup')}
        </button>
        <button onClick={() => go('policies')}>
          <ShieldCheck />
          {tr('Policy Models')}
        </button>
        <button onClick={() => go('management')}>
          <UserRoundCog />
          {tr('Identity propagation')}
        </button>
      </>
    ) : screen === 'credentials' ? (
      <>
        <button onClick={() => modal('sources')}>
          <Cable />
          {tr('Manage connectors')}
        </button>
        <button onClick={() => go('policy')}>
          <ShieldCheck />
          {tr('Review access')}
        </button>
      </>
    ) : (
      <>
        {monitoring && (
          <button onClick={() => modal('infrastructure')}>
            <Server />
            {tr('Infrastructure')}
          </button>
        )}
        {monitoring && (
          <button
            disabled={busy || loading}
            onClick={() => {
              reset()
              void evaluate()
            }}
          >
            <Play />
            {tr(busy ? 'Running…' : 'Evaluate workflow')}
          </button>
        )}
        <button onClick={() => go('designer')}>
          <Workflow />
          {tr('Workflow Builder')}
        </button>
        <button onClick={() => modal('history')}>
          <History />
          {tr('Application history')}
        </button>
      </>
    )
  return (
    <ModuleLayer
      title={name}
      placeholder={placeholder}
      query={query}
      search={search}
      className="securityPage"
      actions={
        <>
          {actions}
          {screen !== 'policy' && (
            <button
              className="refreshModule"
              aria-label={tr('Refresh')}
              title={tr('Refresh')}
              disabled={busy || loading}
              onClick={() => refresh((value) => value + 1)}
            >
              <RefreshCw />
            </button>
          )}
        </>
      }
    >
      <SystemRuns screen={screen} query={query} revision={revision} />
      {!(screen === 'policy' && personas) && (
        <p className="moduleNotice">
          {tr('DEV simulation · Sample data only. This workspace does not update Oracle Fusion.')}
        </p>
      )}
      {error && (
        <div role="alert">
          {error}{' '}
          <button className="link" disabled={busy} onClick={() => refresh((v) => v + 1)}>
            {tr('Retry')}
          </button>
        </div>
      )}
      {screen === 'policy' ? (
        personas ? (
          <PersonaAccess query={query} reset={reset} />
        ) : (
          <Policy query={query} reset={reset} />
        )
      ) : loading ? (
        <div className="skeleton" role="status" />
      ) : screen === 'credentials' ? (
        <Credentials app={app} query={query} store={store} reset={reset} />
      ) : (
        <>
          {monitoring && total !== undefined && (
            <p>
              {tr('All runs')} · Payables · {total}
            </p>
          )}
          {monitoring && !query && (
            <div className="evaluation">
              <h2>
                <Workflow />
                {tr('Invoice Inquiry evaluation')}
              </h2>
              <p>
                {tr(
                  'Check invoice status, holds, missing records, payment requests and out-of-scope questions.',
                )}
              </p>
              <div aria-live="polite">
                {progress.map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </div>
            </div>
          )}
          <h2>
            <ClipboardList />
            {tr(approvals ? 'Waiting for human approval' : 'Recent executions')} (
            {visible.length + Number(applicationApproval)})
          </h2>
          {applicationApproval && (
            <button className="btn" onClick={() => modal('run')}>
              {tr('Review application action')}
            </button>
          )}
          {!visible.length &&
            !applicationApproval &&
            !error &&
            (query ? (
              <NoMatches reset={reset} />
            ) : (
              <div className="moduleEmpty">
                {approvals ? <CheckCircle2 /> : <History />}
                <strong>
                  {tr(approvals ? 'No pending invoice approvals.' : 'No workflow runs in this session.')}
                </strong>
                <button onClick={() => go('workflows')}>
                  {tr('Workflows')}
                  <ArrowRight />
                </button>
              </div>
            ))}
          {visible.map((r) => (
            <div className="flowRow executionRow" key={r.id}>
              <div>
                <strong>{tr(r.graph.name)}</strong>
                <p>{r.question}</p>
              </div>
              <div>
                <small>{tr('Status')}</small>
                <span className={'flowStatus ' + (r.status === 'Completed' ? 'published' : '')}>
                  {tr(r.status)}
                </span>
              </div>
              <RunDetails run={r} />
              {approvals && (
                <div className="flowTools">
                  <button className="btn" disabled={busy} onClick={() => void action(r, 'reject')}>
                    {tr('Reject')}
                  </button>
                  <button
                    className="btn primary"
                    disabled={busy}
                    onClick={() => void action(r, 'approve')}
                  >
                    {tr('Approve')}
                  </button>
                </div>
              )}
            </div>
          ))}
        </>
      )}
    </ModuleLayer>
  )
}
