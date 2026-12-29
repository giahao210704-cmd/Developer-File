import { SystemRuns } from './SystemRuns'
import { PageFrame } from './PageFrame'
import { Motif, executiveAdvisor } from './Patterns'
import { DockMenu } from './Dock'
import { useState, useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  Copy,
  Download,
  Database,
  RefreshCw,
  FileInput,
  Grid2x2,
  House,
  List,
  Mail,
  Pencil,
  Play,
  Plus,
  Redo2,
  Save,
  Trash2,
  Undo2,
  X,
} from 'lucide-react'
import {
  type App,
  type DocumentTemplate,
  type Message,
  createApp,
  uid,
  saveFile,
  roles,
  templateSchema,
} from './schema'
import {
  useStudio,
  activate,
  edit,
  exportDefinition,
  go,
  importApp,
  modal,
  notify,
  save,
  set,
  undo,
} from './store'
import { locale, tr } from './locale'
import { ModuleLayer, NoMatches, matches } from './ModuleLayer'
import { Field, Icon, Options, Select, TabBar, Toggle, Window } from './ui'
import { type Snapshot, metric } from './retail'
import { catalog } from './control'
function date(value?: number) {
  return value
    ? new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeZone: 'Asia/Ho_Chi_Minh' }).format(
        value,
      )
    : '—'
}
function Status({ published }: { published: boolean }) {
  return (
    <span className={'flowStatus ' + (published ? 'published' : '')}>
      {tr(published ? 'Published' : 'Draft')}
    </span>
  )
}
function Confirm({ name, close, on }: { name: string; close: () => void; on: () => void }) {
  return (
    <Window title={tr('Delete')} close={close}>
      <p>{name}</p>
      <button
        className="btn"
        onClick={() => {
          on()
          close()
        }}
      >
        {tr('Confirm delete')}
      </button>
    </Window>
  )
}
export function Applications() {
  const { projects, active } = useStudio()
  const [search, filter] = useState(''),
    [sort, change] = useState('Recent'),
    [pending, confirm] = useState<App>(),
    [error, fail] = useState('')
  const rows = projects.filter(({ draft: a }) =>
    matches(search, a.name, a.code, a.domain, a.description),
  )
  if (sort === 'Name') rows.sort((a, b) => a.draft.name.localeCompare(b.draft.name, locale()))
  else rows.sort((a, b) => (b.updated || 0) - (a.updated || 0))
  function remove(id: string) {
    const rest = projects.filter((p) => p.draft.id !== id)
    if (!rest.length) return
    set({ projects: rest })
    if (id === active) {
      activate(rest[0].draft)
      go('apps')
    } else save(true)
  }
  return (
    <ModuleLayer
      title="My applications"
      query={search}
      search={filter}
      placeholder="Search applications"
      className="myApps"
      paged
      actions={
        <>
          <button onClick={() => go('generate')}>
            <Plus />
            {tr('New application')}
          </button>
          <button onClick={() => modal('versions')}>
            <Database />
            {tr('Application versions')}
          </button>
          <label className="importFlow">
            <FileInput />
            {tr('Import')}
            <input
              type="file"
              accept=".json"
              onChange={async (e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (!file) return
                try {
                  if (file.size > 5000000) throw Error()
                  importApp(await file.text())
                } catch {
                  fail(tr('Invalid application'))
                }
              }}
            />
          </label>
          <label className="sortFlow">
            <select aria-label={tr('Sorted by')} value={sort} onChange={(e) => change(e.target.value)}>
              <option value="Recent">{tr('Recently edited')}</option>
              <option value="Name">{tr('Name')}</option>
            </select>
            <ChevronDown />
          </label>
        </>
      }
    >
      {error && <p role="alert">{error}</p>}
      <PageFrame
        key={search + ':' + sort}
        label="My applications"
        items=".flowRow,.sampleApps,.appEmpty"
      >
        {rows.map(({ draft: a, released, updated }) => (
          <article className="flowRow" key={a.id}>
            <div>
              <button className="flowName" onClick={() => activate(a)}>
                {tr(a.name)}
              </button>
              <p>{tr(a.description)}</p>
            </div>
            <div>
              <small>{tr('Code')}</small>
              <bdi>{a.code}</bdi>
            </div>
            <div>
              <small>{tr('Edited by')}</small>Linh Trần
            </div>
            <div>
              <small>{tr('Edited on')}</small>
              {date(updated)}
            </div>
            <div>
              <small>{tr('Status')}</small>
              <Status published={!!released && JSON.stringify(released) === JSON.stringify(a)} />
            </div>
            <div className="flowTools">
              {released && (
                <Icon
                  name="Run"
                  i={Play}
                  on={() => {
                    activate(a)
                    go('workspace')
                  }}
                />
              )}
              <Icon name="Edit" i={Pencil} on={() => activate(a)} />
              <Icon
                name="Copy"
                i={Copy}
                on={() =>
                  activate({
                    ...structuredClone(a),
                    name: a.name + ' · ' + tr('Copy'),
                    id: uid(),
                    code: 'APP_' + uid().replaceAll('-', '').slice(0, 10).toUpperCase(),
                  })
                }
              />
              <Icon
                name="Download"
                i={Download}
                on={() => saveFile(a.code + '.json', JSON.stringify(exportDefinition(a), null, 2))}
              />
              <Icon name="Delete" disabled={projects.length < 2} i={Trash2} on={() => confirm(a)} />
            </div>
          </article>
        ))}
        {!rows.length && <p className="appEmpty">{tr('No matches')}</p>}
        {pending && (
          <Confirm name={pending.name} close={() => confirm(undefined)} on={() => remove(pending.id)} />
        )}
        <div className="sampleApps">
          {[
            ['Executive Advisor App', ['Workforce', 'Sales', 'Logistics', 'Financial']],
            ['Finance Planning', ['Financial', 'Budget', 'Cash Flow']],
            ['Inventory Valuation Analysis', ['Inventory', 'Procurement', 'Wastage']],
          ].map(([title, agents]) => (
            <button
              key={String(title)}
              onClick={() =>
                activate(
                  title === 'Executive Advisor App'
                    ? executiveAdvisor()
                    : createApp(String(title), agents as App['agents'][number]['id'][]),
                )
              }
            >
              <Plus />
              {tr(String(title))}
            </button>
          ))}
          <button onClick={() => go('management')}>
            <Play />
            {tr('Team Management Agent')}
          </button>
        </div>
      </PageFrame>
    </ModuleLayer>
  )
}
function section(content = '') {
  return { id: uid(), static: false, fill: true, editable: true, presentation: false, content }
}
const makeDoc = (): DocumentTemplate => ({
  id: uid(),
  name: tr('New communication'),
  code: 'DOC_' + uid().replaceAll('-', '').slice(0, 8).toUpperCase(),
  type: 'Email',
  published: false,
  updated: Date.now(),
  recipients: true,
  subject: true,
  sections: [section()],
})
function fromCommunication(c: App['comms'][number]): DocumentTemplate {
  return {
    ...makeDoc(),
    name: tr(c.title),
    type:
      c.channel === 'Email' || c.channel === 'PDF' || c.channel === 'PowerPoint' ? c.channel : 'Text',
    sections: [section(c.content || c.instructions)],
  }
}
export function documentText(
  doc: DocumentTemplate,
  app: App,
  data: Snapshot,
  applicable?: Message['applicable'],
) {
  const slots = app.widgets.filter(
    (w) => !w.table && (!applicable?.length || applicable.includes(w.agent)),
  )
  return doc.sections
    .map((s, i) => {
      const insight = slots.length ? metric(data, slots[i % slots.length].binding).insight : ''
      const value = s.static || !s.fill ? s.content : [s.content, insight].filter(Boolean).join('\n')
      return s.presentation ? '• ' + value : value
    })
    .join('\n\n')
}
export function Documents({ app, data }: { app: App; data: Snapshot }) {
  const [search, filter] = useState(''),
    [draft, select] = useState<DocumentTemplate>(),
    [pending, confirm] = useState<DocumentTemplate>()
  const [past, back] = useState<DocumentTemplate[]>([]),
    [future, next] = useState<DocumentTemplate[]>([])
  const docs = app.documents || []
  const intent = useStudio((s) => s.docIntent)
  useEffect(() => {
    if (!intent) return
    if ('message' in intent) {
      const message = app.comms.find((item) => item.id === intent.message)
      if (message) start(fromCommunication(message))
    } else
      start(
        'id' in intent
          ? app.documents?.find((d) => d.id === intent.id)
          : { ...makeDoc(), type: intent.type },
      )
    set({ docIntent: undefined })
  }, [intent, app.documents, app.comms])
  function start(d?: DocumentTemplate) {
    select(d)
    back([])
    next([])
  }
  function change(delta: Partial<DocumentTemplate>) {
    if (!draft) return
    back([...past.slice(-39), draft])
    next([])
    select({ ...draft, ...delta, published: false })
  }
  function store(published: boolean) {
    if (!draft) return
    const result = templateSchema.safeParse({
      ...draft,
      name: draft.name.trim(),
      published,
      updated: Date.now(),
    })
    if (!result.success || docs.some((d) => d.id !== draft.id && d.code === draft.code)) {
      notify(tr('Check the name and unique code.'))
      return
    }
    if (!published && app.comms.some((c) => c.template === draft.id)) {
      notify(tr('Publish changes to a linked template.'))
      return
    }
    edit({ documents: [result.data, ...docs.filter((d) => d.id !== draft.id)] })
    notify(tr(published ? 'Published' : 'Draft saved on this device'))
    start()
  }
  function move(i: number, j: number) {
    if (!draft) return
    const items = [...draft.sections]
    items.splice(j, 0, ...items.splice(i, 1))
    change({ sections: items })
  }
  if (draft)
    return (
      <section className="layerEditor documentLayer">
        <div className="auto stack">
          <h1>
            <Mail />
            {draft.name}
          </h1>
          <Toggle
            title="Generate recipients"
            value={draft.recipients}
            change={(recipients) => change({ recipients })}
          />
          <Toggle
            title="Generate subject"
            value={draft.subject}
            change={(subject) => change({ subject })}
          />
          {draft.sections.map((s, i) => {
            const patch = (delta: Partial<typeof s>) =>
              change({
                sections: draft.sections.map((row) => (row.id === s.id ? { ...row, ...delta } : row)),
              })
            return (
              <div key={s.id} className="docSection stack">
                <div className="row">
                  <strong>
                    {tr('Section')} {i + 1}
                  </strong>
                  <div className="flowTools">
                    <Icon i={ArrowUp} name="Move up" disabled={!i} on={() => move(i, i - 1)} />
                    <Icon
                      i={ArrowDown}
                      name="Move down"
                      disabled={i === draft.sections.length - 1}
                      on={() => move(i, i + 1)}
                    />
                    <Icon
                      i={X}
                      name="Delete"
                      disabled={draft.sections.length < 2}
                      on={() => change({ sections: draft.sections.filter((v) => v !== s) })}
                    />
                  </div>
                </div>
                <Toggle
                  title="Static content"
                  value={s.static}
                  change={(v) => patch({ static: v, fill: !v })}
                />
                <Field
                  title="Section content"
                  rows={4}
                  value={s.content}
                  change={(v) => patch({ content: v.slice(0, 4000) })}
                />
                {!s.static && (
                  <Toggle
                    title="Allow agent to fill"
                    value={s.fill}
                    change={(fill) => patch({ fill })}
                  />
                )}
                <Toggle
                  title="Bullet format"
                  value={s.presentation}
                  change={(presentation) => patch({ presentation })}
                />
                <Toggle
                  title="Allow editing"
                  value={s.editable}
                  change={(editable) => patch({ editable })}
                />
              </div>
            )
          })}
          <button
            className="dashed"
            disabled={draft.sections.length >= 20}
            onClick={() => change({ sections: [...draft.sections, section()] })}
          >
            <Plus />
            {tr('Add section')}
          </button>
        </div>
        <aside className="auto stack">
          <h2>{tr('Document Template')}</h2>
          <Field title="Name" value={draft.name} change={(name) => change({ name })} />
          <Field
            title="Code"
            value={draft.code}
            change={(code) => change({ code: code.toUpperCase().replace(/ /g, '_') })}
          />
          <Select
            title="Channel"
            options={['Email', 'PDF', 'PowerPoint', 'Text'] as const}
            value={draft.type}
            change={(type) => change({ type })}
          />
          <h2>
            {draft.type} · {tr('Preview')}
          </h2>
          <div className="docPreview">
            {draft.recipients && <small>COO</small>}
            {draft.subject && <h3>{draft.name}</h3>}
            {documentText(draft, app, data)}
          </div>
        </aside>
        <footer className="designFooter">
          <DockMenu />
          <Icon i={House} name="Close" on={() => start()} />
          <Icon i={Save} name="Save draft" on={() => store(false)} />
          <Icon
            i={Undo2}
            name="Undo"
            disabled={!past.length}
            on={() => {
              select(past.at(-1))
              back(past.slice(0, -1))
              next([draft, ...future])
            }}
          />
          <Icon
            i={Redo2}
            name="Redo"
            disabled={!future.length}
            on={() => {
              select(future[0])
              back([...past, draft])
              next(future.slice(1))
            }}
          />
          <button className="releaseFlow" onClick={() => store(true)}>
            {tr('Publish')}
          </button>
        </footer>
      </section>
    )
  const visibleDocs = docs.filter((d) => matches(search, d.name, d.type, d.code))
  const messages = app.comms.filter((c) => matches(search, c.title, c.channel))
  return (
    <ModuleLayer
      title="Document Templates"
      query={search}
      search={filter}
      placeholder="Search document templates"
      actions={
        <>
          <button onClick={() => start(makeDoc())}>{tr('Add')}</button>
        </>
      }
    >
      {visibleDocs.map((d) => (
        <article key={d.id} className="flowRow templateRow">
          <div>
            <button className="flowName" onClick={() => start(d)}>
              {d.name}
            </button>
            <p>{d.type}</p>
          </div>
          <div>
            <small>{tr('Edited by')}</small>Linh Trần
          </div>
          <div>
            <small>{tr('Edited on')}</small>
            {date(d.updated)}
          </div>
          <div>
            <small>{tr('Status')}</small>
            <Status published={d.published} />
          </div>
          <div className="flowTools">
            <Icon i={Pencil} name="Edit" on={() => start(d)} />
            <Icon
              i={Copy}
              name="Copy"
              on={() => {
                const copy = makeDoc()
                start({
                  ...d,
                  id: copy.id,
                  code: copy.code,
                  published: false,
                  name: d.name + ' · ' + tr('Copy'),
                })
              }}
            />
            <Icon
              i={Trash2}
              name="Delete"
              disabled={app.comms.some((c) => c.template === d.id)}
              on={() => confirm(d)}
            />
          </div>
        </article>
      ))}
      {pending && (
        <Confirm
          name={pending.name}
          close={() => confirm(undefined)}
          on={() => edit({ documents: docs.filter((d) => d !== pending) })}
        />
      )}
      {!visibleDocs.length && !messages.length && search && <NoMatches reset={() => filter('')} />}
      {!docs.length && !search && <p>{tr('Use an existing communication to start a template.')}</p>}
      <div className="sampleApps">
        {messages.map((c) => (
          <button key={c.id} onClick={() => start(fromCommunication(c))}>
            <Copy />
            {tr(c.title)}
          </button>
        ))}
      </div>
    </ModuleLayer>
  )
}
const providers = ['HCM', 'GitHub', 'File', 'Hugging Face', 'ORDS'] as const
type Connector = NonNullable<App['connectors']>[number]
const defaultConnectors: Connector[] = [
  { name: 'Fusion HCM', provider: 'HCM', id: 'hcm', description: 'Team Management Agent' },
  { name: 'Purchase order', provider: 'GitHub', id: 'po', description: 'PO-1001 · USD' },
  { name: 'CSV / JSON', provider: 'File', id: 'file', description: 'Local data' },
]
async function checkWorkflowStore({ signal }: { signal: AbortSignal }) {
  if (!location.protocol.startsWith('http')) return 'Offline'
  const response = await fetch('/api/fusion/workflows/connection', {
    signal,
    cache: 'no-store',
    redirect: 'error',
  })
  if (response.status === 403) return 'Access denied'
  if (!response.ok) throw Error('Connection unavailable')
  const data = await response.json()
  if (data?.readable !== true || !['adb', 'sqlite'].includes(data.storage))
    throw Error('Unknown workflow store')
  return data.storage === 'adb' ? 'ADB' : 'SQLite'
}

function WorkflowStorage() {
  const { data, isFetching, isError, refetch } = useQuery({
    queryKey: ['workflow-store'],
    queryFn: checkWorkflowStore,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  })
  const result = isFetching
    ? 'Checking connection…'
    : isError
      ? 'Connection unavailable'
      : data === 'ADB'
        ? 'Connected · Workflow schema readable'
        : data === 'SQLite'
          ? 'DEV · SQLite active. ADB is not connected.'
          : (data ?? 'Connection unavailable')
  return (
    <article className="workflowConnection">
      <Database />
      <div>
        <small>OCI · {tr('Workflow history')}</small>
        <h3>Autonomous Database</h3>
        <p
          role="status"
          aria-live="polite"
          className={isFetching ? '' : isError ? 'danger' : data === 'ADB' ? 'success' : ''}
        >
          {tr(result)}
        </p>
      </div>
      <button className="btn" disabled={isFetching} onClick={() => void refetch()}>
        <RefreshCw />
        {tr('Test connection')}
      </button>
    </article>
  )
}

export function Connectors({ app }: { app: App }) {
  const [q, search] = useState(''),
    [list, layout] = useState(false),
    [draft, select] = useState<Connector>()
  const items = app.connectors ?? defaultConnectors
  function open(item: Connector) {
    if (item.provider === 'HCM') go('management')
    else modal('sources:' + item.provider)
  }
  const found = items.filter((c) => matches(q, c.name, c.description, c.provider))
  const storage = matches(q, 'Autonomous Database', 'ADB', 'OCI', 'Workflow history', 'SQLite')
  return (
    <ModuleLayer
      title="Connectors"
      query={q}
      search={search}
      placeholder="Search connectors"
      actions={
        <>
          <Icon name="Grid" i={Grid2x2} on={() => layout(false)} active={!list} />
          <Icon name="List" i={List} on={() => layout(true)} active={list} />
        </>
      }
    >
      <div className="sampleApps">
        <button onClick={() => modal('sources')}>
          <Plus />
          {tr('Add Connector')}
        </button>
        <button onClick={() => select({ id: uid(), name: '', provider: 'File', description: '' })}>
          <Plus />
          {tr('Create Connector Definition')}
        </button>
      </div>
      <SystemRuns screen="connectors" query={q} />
      {storage && <WorkflowStorage />}
      {!!found.length && <h2>{tr('Configured connectors')}</h2>}
      {!found.length && !storage && <NoMatches reset={() => search('')} />}
      <div className={'connectionGrid ' + (list ? 'connectionList' : '')}>
        {found.map((c) => (
          <article key={c.id}>
            <button onClick={() => open(c)}>
              <Motif
                family={
                  c.provider === 'HCM'
                    ? 'HCM'
                    : c.provider === 'GitHub'
                      ? 'SCM'
                      : c.provider === 'ORDS'
                        ? 'ERP'
                        : 'CX'
                }
              />
              <small>{c.provider}</small>
              <strong>{tr(c.name)}</strong>
              <span>{tr(c.description)}</span>
            </button>
            <Icon i={Pencil} name="Edit" on={() => select(c)} />
          </article>
        ))}
      </div>
      {draft && (
        <Window title="Create Connector Definition" close={() => select(undefined)}>
          <Field title="Name" value={draft.name} change={(name) => select({ ...draft, name })} />
          <Select
            title="Data source"
            value={draft.provider}
            options={providers}
            change={(provider) => select({ ...draft, provider })}
          />
          <Field
            title="Description"
            rows={3}
            value={draft.description}
            change={(description) => select({ ...draft, description: description.slice(0, 500) })}
          />
          <button
            className="btn primary"
            disabled={!draft.name.trim()}
            onClick={() => {
              edit({ connectors: [draft, ...items.filter((c) => c.id !== draft.id)] })
              select(undefined)
            }}
          >
            {tr('Save draft')}
          </button>
          <button
            className="btn"
            onClick={() => {
              edit({ connectors: items.filter((c) => c.id !== draft.id) })
              select(undefined)
            }}
          >
            {tr('Delete')}
          </button>
        </Window>
      )}
    </ModuleLayer>
  )
}

const functions = [
  'AnomalyControlPolicyAndDetails',
  'DocProcessingPolicyDetails',
  'AccountCoding',
  'TaxDeterminants',
  'AIProjectDetails',
  'PaymentDetails',
  'AssetDetails',
  'Unknown',
  'AnomalyVerificationDetails',
]
const initial: NonNullable<App['policyModel']> = {
  name: 'Payables Compliance and Controls',
  code: 'ORA_PAYABLES_CONTROLS',
  roles: ['CFO'],
  published: false,
  prompt: 'Read invoice data only. Flag missing receipts for review. Never initiate a payment.',
  functions: functions.map((f) => ({
    name: 'get' + f,
    prompt:
      'Review ' +
      f.replace(/([A-Z])/g, ' $1').trim() +
      ' using approved invoice status and receipt evidence.',
  })),
}
export function Policies({ app }: { app: App }) {
  const model = app.policyModel ?? initial
  const [selected, pick] = useState(0),
    [tab, choose] = useState('Info'),
    [tests, load] = useState<string[]>([]),
    [result, show] = useState('')
  const index = Math.min(selected, model.functions.length - 1)
  const fn = model.functions[index]
  const { past, future } = useStudio()
  function patch(delta: Partial<typeof model>) {
    edit({ policyModel: { ...model, published: false, ...delta } })
    show('')
  }
  function change(delta: Partial<typeof fn>) {
    patch({ functions: model.functions.map((v, i) => (i === index ? { ...v, ...delta } : v)) })
  }
  const valid =
    !!model.name.trim() &&
    !!model.code.trim() &&
    !!model.prompt.trim() &&
    model.roles.length &&
    model.functions.length &&
    model.functions.every((f) => f.name.trim() && f.prompt.trim())
  return (
    <section className="layerEditor policyLayer">
      <div className="auto stack">
        <h1>{model.name}</h1>
        <Status published={model.published} />
        <Field title="Name" value={model.name} change={(name) => patch({ name })} />
        <Field title="Code" value={model.code} change={(code) => patch({ code })} />
        <Field
          title="System Prompt"
          mono
          rows={12}
          value={model.prompt}
          change={(prompt) => patch({ prompt })}
        />
        <Options
          title="Security roles"
          options={roles}
          values={model.roles}
          change={(roles) => patch({ roles })}
        />
        <button className="btn" onClick={() => go('policy')}>
          <ShieldLink />
          {tr('Review access')}
        </button>
      </div>
      <div className="auto stack">
        <div className="row">
          <h2>{tr('Functions')}</h2>
          <button
            className="btn"
            onClick={() => {
              patch({
                functions: [
                  ...model.functions,
                  { name: 'reviewInvoice' + model.functions.length, prompt: model.prompt },
                ],
              })
              pick(model.functions.length)
              choose('Info')
            }}
          >
            <Plus />
            {tr('Add function')}
          </button>
        </div>
        {model.functions.map((f, i) => (
          <div className="policyFn" key={i}>
            <button
              aria-pressed={index === i}
              onClick={() => {
                pick(i)
                show('')
              }}
            >
              <i>fx</i>
              {f.name}
            </button>
            <Icon
              name="Delete"
              i={Trash2}
              disabled={model.functions.length === 1}
              on={() => {
                patch({ functions: model.functions.filter((_, j) => i !== j) })
                pick(0)
              }}
            />
          </div>
        ))}
      </div>
      <aside className="auto stack">
        <h3>{fn.name}</h3>
        <TabBar
          options={['Info', 'Input', 'Output', 'Test Cases', 'Source Code']}
          value={tab}
          change={choose}
        />
        {tab === 'Info' ? (
          <>
            <Field title="Name" value={fn.name} change={(name) => change({ name })} />
            <Field
              title="Instructions"
              mono
              value={fn.prompt}
              rows={18}
              change={(prompt) => change({ prompt })}
            />
          </>
        ) : tab === 'Test Cases' ? (
          <>
            <button
              className="btn"
              onClick={() => {
                load(Object.keys(catalog.invoices))
                show('')
              }}
            >
              {tr('Generate test cases')}
            </button>
            {tests.map((id) => (
              <p key={id}>
                {id} · {catalog.invoices[id as keyof typeof catalog.invoices].status}
              </p>
            ))}
            <button
              className="btn"
              disabled={!tests.length}
              onClick={() =>
                show(
                  tests
                    .map(
                      (id) =>
                        id +
                        ' · ' +
                        (catalog.invoices[id as keyof typeof catalog.invoices].status.startsWith(
                          'On hold',
                        )
                          ? tr('Review')
                          : tr('Read only')),
                    )
                    .join('\n'),
                )
              }
            >
              {tr('Run test cases')}
            </button>
            <small>
              {tr('Sample data')} · {tr('Read only')}
            </small>
            <pre>{result}</pre>
          </>
        ) : (
          <pre>
            {JSON.stringify(
              tab === 'Input'
                ? catalog.invoices
                : tab === 'Output'
                  ? { number: 'INV-2001', decision: 'Review' }
                  : {
                      function: fn.name,
                      instructions: fn.prompt,
                      rule: 'On hold → Review',
                      mode: 'read-only',
                    },
              null,
              2,
            )}
          </pre>
        )}
      </aside>
      <footer className="designFooter">
        <DockMenu />
        <Icon name="Close" i={House} on={() => go('policy')} />
        <Icon i={Undo2} name="Undo" disabled={!past.length} on={() => undo()} />
        <Icon i={Redo2} name="Redo" disabled={!future.length} on={() => undo(true)} />
        <button
          onClick={() => {
            if (save(true)) go('policy')
          }}
        >
          {tr('Save and close')}
        </button>
        <button
          className="releaseFlow"
          disabled={!valid}
          onClick={() => {
            patch({ published: true })
            notify(tr('Published'))
          }}
        >
          {tr('Publish')}
        </button>
      </footer>
    </section>
  )
}
function ShieldLink() {
  return <Check />
}
