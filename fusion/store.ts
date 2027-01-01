import { analysisSchema, postArea, patternName } from './areaData'
import { isBusiness, loadSnapshot, offline } from './business'
import { workspaceDraft, lead, workspaceFacts, restorePanels, selectedSite } from './systemLink'
import { type Insight, reason, prepareOutreach, outreachFor, layers } from './framework'
import { convertClassic, fusionBindings } from './fusion'
import { create } from 'zustand'
import {
  type App,
  type Message,
  displayType,
  type Step,
  type Screen,
  type Role,
  createApp,
  definition,
  uid,
  zone,
  check,
  ordered,
} from './schema'
import { evaluateInput, readRetail, type Snapshot } from './retail'

export type Log = { time: number; title: string; detail: string; appId: string }
export type Revision = { app: App; version: number; date: number; note: string }
type Project = { history?: Revision[]; updated?: number; draft: App; released?: App; version: number }
type Run = {
  actionId?: string
  widgetId?: string
  preserved?: Insight
  pending?: Pick<Message, 'channel' | 'recipients' | 'title'>
  draft?: Message
  approved?: boolean

  revision?: string
  businessContext?: string
  businessRevision?: number
  businessScope?: string
  scope?: string
  sectionId?: string
  id: string
  appId: string
  flow: Step[]
  index: number
  status: 'Running' | 'Approval' | 'Completed' | 'Rejected' | 'Skipped' | 'Failed'
  logs: string[]
  failure: boolean
  role: Role
  value: number
  source: App['source']
  app: App
  version: number
}
type Data = { projects: Project[]; active: string; logs: Log[]; approvals: string[]; lastRun?: Run }
type State = Data & {
  app: App
  screen: Screen
  commandView?: boolean
  past: App[]
  future: App[]
  guided?: boolean
  selected: string
  docIntent?:
    | { type: import('./schema').DocumentTemplate['type'] }
    | { id: string }
    | { message: string }
  teamSearch?: string
  moduleBrowser?: boolean
  agent: string
  modal: string
  replyDraft?: string
  message: string
  live: boolean
  unread: number
  role: Role
  ready: boolean
  storageError: boolean
  refreshTime: number
  refreshed?: Snapshot
  destination?: { appId: string; widgetId: string; section: NonNullable<Step['destination']> }
  review?: { message: Message; generated: boolean }
}
export const storageKey = 'fusion.builder.v2'
const initial = createApp()
export const useStudio = create<State>(() => ({
  app: initial,
  screen: 'builder',
  projects: [{ draft: initial, version: 0 }],
  active: initial.id,
  logs: [],
  approvals: [],
  past: [],
  future: [],
  selected: '',
  agent: 'Inventory',
  modal: '',
  message: '',
  live: false,
  unread: 0,
  role: 'COO',
  ready: false,
  storageError: false,
  refreshTime: 0,
}))
export const state = useStudio.getState
export const set = useStudio.setState
let toastHandle: number
export function notify(message: string) {
  set({ message })
  window.clearTimeout(toastHandle)
  toastHandle = window.setTimeout(() => set({ message: '' }), 3600)
}
export function modal(name = '') {
  set({ modal: name, replyDraft: undefined, review: undefined })
}
export function save(silent = false) {
  const { active, app, projects, logs, approvals, lastRun } = state()
  const next = projects.map((p) =>
    p.draft.id === active ? { ...p, draft: app, updated: p.draft === app ? p.updated : Date.now() } : p,
  )
  try {
    localStorage.setItem(
      storageKey,
      JSON.stringify({
        projects: next,
        active,
        logs,
        approvals,
        lastRun: lastRun?.revision ? undefined : lastRun,
      }),
    )
    set({ projects: next, storageError: false })
    if (!silent) notify('Draft saved on this device')
    return true
  } catch {
    set({ storageError: true, projects: next })
    if (!silent) notify('Browser storage unavailable. Export JSON to keep a copy.')
    return false
  }
}
export function restore() {
  try {
    const previous = Object.keys(localStorage).find((key) => key.endsWith('.fusion.v1'))
    const saved = localStorage.getItem(storageKey) || (previous ? localStorage.getItem(previous) : null)
    if (saved) {
      const data = JSON.parse(saved) as Data
      for (const p of data.projects) {
        p.draft = restorePanels(p.draft)
        if (p.released) p.released = restorePanels(p.released)
        if (p.history) p.history = p.history.map((v) => ({ ...v, app: restorePanels(v.app) }))
      }
      const app = data.projects.find((p) => p.draft.id === data.active)?.draft
      if (!app || !Array.isArray(app.widgets) || !Array.isArray(app.agents) || !app.nodes) throw Error()
      if (data.lastRun?.status === 'Running') {
        data.lastRun.status = 'Failed'
        data.lastRun.logs.push('Interrupted by reload. Start a new simulation.')
      }
      set({
        ...data,
        app,
        agent: app.business ? lead(app, app.business) : app.widgets[0]?.agent || 'Inventory',
        role: app.roles.includes('COO') ? 'COO' : app.roles[0] || 'COO',
      })
    }
  } catch (err) {
    if (err instanceof DOMException) set({ storageError: true })
    else notify('Could not restore the local draft. Opened the sample workspace.')
  }
  set({ ready: true, refreshTime: Date.now() })
}
export function audit(title: string, detail: string, appId = state().active) {
  const s = state()
  set({
    logs: [{ time: Date.now(), appId, title, detail }, ...s.logs].slice(0, 150),
    unread: s.unread + 1,
  })
  save(true)
}
export function edit(delta: Partial<App>, record = true) {
  const { app, past } = state()
  const next = { ...app, ...delta }
  if (next.business !== app.business || delta.widgets)
    next.widgets = next.widgets.map((w) =>
      w.layerId &&
      (next.business !== app.business ||
        !!w.table ||
        app.widgets.some((prev) => prev.id === w.id && prev.agent !== w.agent))
        ? { ...w, layerId: undefined, topicId: undefined, pattern: undefined }
        : w,
    )
  if (next.businessPanels) {
    if (next.business !== next.businessPanels.domain) delete next.businessPanels
    else if (delta.widgets)
      next.businessPanels = {
        ...next.businessPanels,
        ids: next.businessPanels.ids.map((id) => (next.widgets.some((w) => w.id === id) ? id : null)),
      }
  }
  set({ app: next, ...(record ? { past: [...past.slice(-59), app], future: [] } : {}) })
  save(true)
}
export function undo(redo = false) {
  const { past, future, app } = state()
  const next = redo ? future[0] : past.at(-1)
  if (!next) return
  set(
    redo
      ? { app: next, past: [...past, app], future: future.slice(1), selected: '' }
      : { app: next, past: past.slice(0, -1), future: [app, ...future], selected: '' },
  )
  save(true)
}
export function openSystemLayer(d: NonNullable<App['business']>, screen: Screen, agent?: string) {
  if (state().app.business !== d)
    focusProject(state().projects.find((p) => p.draft.business === d)?.draft ?? workspaceDraft(d))
  set({ agent: agent ?? lead(state().app, d) })
  go(screen)
}
export function go(screen: Screen, push = true, command = false) {
  const commandView =
    isBusiness(screen) &&
    (push ? command : new URLSearchParams(location.search).get('view') === 'command')
  if (isBusiness(screen) && state().app.business !== screen) {
    const linked = state().projects.find((p) => p.draft.business === screen)
    focusProject(linked?.draft ?? workspaceDraft(screen))
  }
  const project = state().projects.find((p) => p.draft.id === state().active)
  const live = screen === 'workspace' || (isBusiness(screen) && project?.released?.business === screen)
  const app = live && project?.released ? project.released : state().app
  set({
    screen,
    commandView,
    moduleBrowser: false,
    live,
    replyDraft: undefined,
    review: undefined,
    destination: undefined,
    modal: '',
    role: app.roles.includes(state().role)
      ? state().role
      : app.roles.includes('COO')
        ? 'COO'
        : app.roles[0] || 'COO',
  })
  if (push) {
    const target =
      location.protocol === 'file:' || location.protocol === 'about:'
        ? '#' + screen
        : screen === 'home'
          ? '/'
          : screen === 'builder'
            ? '/applications/'
            : '/' + screen + '/'
    history.pushState(null, '', target + (commandView && !offline() ? '?view=command' : ''))
  }
}
function focusProject(app: App, guided = false) {
  const projects = state().projects.filter((p) => p.draft.id !== app.id)
  const project = state().projects.find((p) => p.draft.id === app.id) || { draft: app, version: 0 }
  set({
    guided,
    active: app.id,
    projects: [project, ...projects],
    app,
    selected: '',
    past: [],
    future: [],
    agent: app.business ? lead(app, app.business) : app.widgets[0]?.agent || 'Inventory',
    role: app.roles.includes('COO') ? 'COO' : app.roles[0] || 'COO',
  })
  save(true)
}
export function activate(app: App, guided = false) {
  focusProject(restorePanels(app), guided)
  go('builder')
}
export function publish(note = '') {
  const s = state()
  const errors = check(s.app)
  if (errors.length) {
    modal('validate')
    return
  }
  const projects = s.projects.map((p) =>
    p.draft.id === s.active
      ? {
          draft: s.app,
          released: structuredClone(s.app),
          version: p.version + 1,
          history: [
            ...(
              p.history ??
              (p.released
                ? [{ app: p.released, version: p.version, date: p.updated ?? 0, note: '' }]
                : [])
            ).slice(-5),
            {
              app: structuredClone(s.app),
              version: p.version + 1,
              date: Date.now(),
              note: note.trim().slice(0, 160),
            },
          ],
        }
      : p,
  )
  set({ projects })
  if (!save(true)) {
    set({ projects: s.projects })
    modal()
    notify('Storage unavailable. Release cancelled.')
    return
  }
  audit('Version published', s.app.name + ' · local browser only')
  go('workspace')
  notify('Published locally')
}
export function currentApp(s: State) {
  return s.live ? (s.projects.find((p) => p.draft.id === s.active)?.released ?? s.app) : s.app
}
export function exportDefinition(app: App) {
  return {
    schemaVersion: 1,
    framework: {
      layers,
      slots: app.widgets.map((w) => ({
        id: w.id,
        agent: w.agent,
        orchestration: w.orchestration ?? 'Workflow',
        display: displayType(w.kind),
        outreach: outreachFor(app, w),
        actionId: w.actionId,
      })),
    },
    timezone: zone,
    currency: 'VND',
    lifecycle: [
      'Summary overview',
      'Initialize display widgets',
      'Initialize actions',
      'Initialize communications',
    ],
    mode: 'simulation',
    authorization: 'deny-external',
    bindings: fusionBindings(app),
    app,
  }
}
export function importApp(raw: string) {
  const parsed = JSON.parse(raw)
  const obj = definition.parse(parsed.application ? convertClassic(parsed.application) : parsed.app)
  const issues = check(obj)
  if (issues.length) throw Error(issues[0])
  activate({ ...obj, id: uid() })
}
function runScope(source: string, data: Snapshot) {
  const facts = data.business
  return facts && source === facts.source ? source + ' · ' + facts.record.id : source
}
function contextKey(facts: ReturnType<typeof workspaceFacts>) {
  return JSON.stringify([
    facts.domain,
    facts.source,
    facts.record.id,
    facts.buffer,
    facts.record.transactionId,
  ])
}
export function runWorkflow(
  failure = false,
  app = currentApp(state()),
  actionId?: string,
  widgetId?: string,
) {
  if (actionId) {
    const action = app.actions?.find((a) => a.id === actionId)
    if (!action) {
      notify('Action not found. Check your widget binding.')
      return
    }
    app = { ...app, nodes: action.nodes, edges: action.edges }
  }
  if (['Running', 'Approval'].includes(state().lastRun?.status || '')) {
    modal('run')
    return
  }
  const issues = check(app)
  if (issues.length) {
    notify(issues[0])
    return
  }
  const s = state()
  // Only the generated single-agent workflow inherits the selected section.
  // Explicit nodes, edited workflows and reusable actions retain their bindings.
  const agents = app.nodes.filter((n) => n.type === 'Agent')
  const section =
    app.business &&
    widgetId &&
    !actionId &&
    !app.flowEdited &&
    agents.length === 1 &&
    !agents[0].inputWidget
      ? app.widgets.find((w) => w.id === widgetId)
      : undefined
  const run: Run = {
    businessContext: app.business ? contextKey(workspaceFacts(app.business)) : undefined,
    sectionId: section?.id,
    actionId,
    widgetId:
      widgetId ??
      app.widgets.find((w) => actionId && w.actionId === actionId)?.id ??
      app.widgets.find((w) => w.id === s.selected)?.id ??
      app.widgets[0]?.id,
    id: uid(),
    appId: app.id,
    flow: ordered(app).map((node) =>
      section && node.type === 'Agent'
        ? {
            ...node,
            agent: section.agent,
            title: app.agents.find((a) => a.id === section.agent)?.name ?? node.title,
          }
        : node,
    ),
    index: 0,
    status: 'Running',
    logs: [],
    failure,
    role: s.role,
    value: 0,
    source: app.source,
    app: structuredClone(app),
    version: s.live ? s.projects.find((p) => p.draft.id === app.id)?.version || 0 : 0,
  }
  set({ lastRun: run, modal: 'run' })
  audit('Simulation started', app.actions?.find((a) => a.id === actionId)?.name || app.name)
  void advance(run)
}
function commitRun(run: Run) {
  set({ lastRun: { ...run, logs: [...run.logs] } })
  save(true)
}
async function advance(start: Run) {
  const run = { ...start, logs: [...start.logs] }
  run.status = 'Running'
  commitRun(run)
  let data: Snapshot
  try {
    data = await readRetail(run.source)
    if (run.app.business) {
      if (!offline()) {
        const snapshot = await loadSnapshot(
          run.app.business,
          selectedSite(run.app.business),
          AbortSignal.timeout(15000),
        )
        const layer = run.app.widgets.find((w) => w.id === run.widgetId)?.layerId
        if (layer) {
          if (!snapshot.canStart || !snapshot.layers?.[layer]) throw Error('Access restricted')
          if (
            start.index &&
            (start.businessRevision !== snapshot.stateRevision ||
              start.businessScope !== snapshot.scopeKey)
          )
            throw Error('Business record changed. Restart the workflow.')
          run.businessRevision = snapshot.stateRevision
          run.businessScope = snapshot.scopeKey
        }
      }
      const facts = workspaceFacts(run.app.business)
      if (start.businessContext !== contextKey(facts))
        throw Error('Business record changed. Restart the workflow.')
      data.business = facts
    }
    if (state().lastRun?.id !== run.id) return
    if (start.index && start.revision !== data.revision)
      throw Error('Retail data changed. Restart the workflow.')
    run.revision = data.revision
  } catch (error) {
    if (state().lastRun?.id !== run.id) return
    run.status = 'Failed'
    run.logs.push(String(error))
    commitRun(run)
    audit(
      'Workflow · Failed',
      run.revision ? 'Jupyter · ' + run.revision.slice(0, 8) : run.logs.join(' → '),
      run.appId,
    )
    return
  }
  for (; run.index < run.flow.length; run.index++) {
    const node = run.flow[run.index]
    commitRun(run)
    await new Promise((resolve) =>
      setTimeout(resolve, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 420),
    )
    if (state().lastRun?.id !== run.id) return
    try {
      let message = node.title
      if (node.type === 'Trigger' && node.trigger === 'Low stock' && data.risk < 1) {
        run.status = 'Skipped'
        message = 'No low-stock exceptions.'
      }
      if (node.type === 'Agent' || node.type === 'LLM') {
        const slot =
          node.type === 'Agent' && run.sectionId
            ? run.app.widgets.find((w) => w.id === run.sectionId)
            : undefined
        const output = slot
          ? reason(run.app, slot, data, run.role).primary
          : evaluateInput(run.app, node, data, run.role)
        run.scope = runScope(output.source, data)
        run.value = output.value
        message =
          node.type === 'LLM'
            ? run.app.agents.find((a) => a.id === node.agent)?.model + ' · DEV · ' + output.insight
            : output.insight
      }
      if (node.type === 'Condition') {
        message = run.value + ' ≥ ' + node.threshold
        if (run.value < node.threshold) {
          run.status = 'Skipped'
          message = 'Threshold not reached · ' + run.value + ' < ' + node.threshold
        }
      }
      if (node.type === 'Preserve') {
        const widget = run.app.widgets.find((w) => w.id === run.widgetId)
        if (!widget) throw Error('Select an agent slot.')
        if (widget.layerId && widget.pattern && data.business && !offline()) {
          const { domain, site, buffer, record } = data.business
          const res = await postArea(
            { domain, site, buffer, recordId: record.id },
            {
              command: 'evaluate',
              layerId: widget.layerId,
              topicId: widget.topicId,
              pattern: widget.pattern,
            },
            AbortSignal.timeout(15000),
          )
          if (state().lastRun?.id !== run.id) return
          if (res.stateRevision !== run.businessRevision)
            throw Error('Business record changed. Restart the workflow.')
          const analysis = analysisSchema.parse(res.analysis)
          if (
            res.layerId !== widget.layerId ||
            analysis.pattern !== widget.pattern ||
            analysis.status === 'needsData'
          )
            throw Error('Check the source data.')
          if (analysis.status === 'noAction') {
            run.status = 'Skipped'
            run.logs.push('No action required.')
            commitRun(run)
            return
          }
          if (analysis.status !== 'ready') throw Error('Review required.')
          run.logs.push(
            [patternName(analysis.pattern), analysis.count, analysis.elapsedMs + ' ms'].join(' · '),
          )
        }
        run.preserved = reason(run.app, widget, data, run.role)
        run.scope = runScope(run.preserved.primary.source, data)
        run.value = run.preserved.primary.value
        run.approved = false
        message = widget.layerId
          ? run.preserved.primary.insight
          : node.title + ' · ' + widget.title + ' · ' + run.preserved.primary.insight
      }
      if (node.type === 'Navigate') {
        if (!run.preserved || state().active !== run.appId) throw Error('Workspace unavailable.')
        const section = node.destination ?? 'Widget'
        if (!['preview', 'workspace'].includes(state().screen)) {
          const review = state().modal === 'run'
          go('preview')
          if (review) modal('run')
        }
        set({ destination: { appId: run.appId, widgetId: run.preserved.widget, section } })
        message = node.title + ' · ' + section
      }
      if (node.type === 'Command') {
        if (!run.preserved || !run.approved) throw Error('Human approval required.')
        const widget = run.app.widgets.find((w) => w.id === run.preserved?.widget)
        if (!widget || state().active !== run.appId || !sameDefinition(run))
          throw Error('Configuration changed. Restart the workflow.')
        if (run.failure) throw Error('Command failed. No draft created.')
        run.draft = prepareOutreach(run.app, widget, run.preserved, node.command)
        run.approved = false
        message = node.command + ' · ' + run.draft.channel + ' · ' + run.draft.title
      }
      if (node.type === 'Refresh') {
        data = await readRetail(run.source)
        if (run.app.business) data.business = workspaceFacts(run.app.business)
        if (state().lastRun?.id !== run.id) return
        set({ refreshed: data })
        message = node.title + ' · ' + data.source
      }
      if (node.type === 'Approval') {
        const command = run.flow
          .slice(run.index + 1)
          .find((n) => ['Approval', 'Command', 'API action'].includes(n.type))
        if (command?.type === 'Command' && run.preserved) {
          const slot = run.app.widgets.find((w) => w.id === run.widgetId)
          if (!slot) throw Error('Select an agent slot.')
          const { channel, recipients, title } = prepareOutreach(
            run.app,
            slot,
            run.preserved,
            command.command,
          )
          run.pending = { channel, recipients, title }
        }
        run.status = 'Approval'
        message = 'Awaiting ' + node.role + ' review'
      }
      if (node.type === 'API action') {
        if (!run.approved) throw Error('Human approval required.')
        run.approved = false
        if (run.failure) {
          for (let i = 1; i <= node.retry; i++)
            run.logs.push('Retry ' + i + ' failed · simulated connector')
          throw Error('API failed. Temporary changes rolled back.')
        }
        message = node.command + ' · simulated locally, no external write'
      }
      run.logs.push(message)
      if (run.status !== 'Running') break
    } catch (e) {
      run.status = 'Failed'
      run.logs.push(String(e))
      break
    }
  }
  if (run.index >= run.flow.length) run.status = 'Completed'
  commitRun(run)
  audit(
    'Workflow · ' + run.status,
    run.revision ? 'Jupyter · ' + run.revision.slice(0, 8) : run.logs.join(' → '),
    run.appId,
  )
}
// A reusable action replaces the active graph for the duration of a run.
function sameDefinition(run: Run) {
  const app = currentApp(state())
  const action = app.actions?.find((a) => a.id === run.actionId)
  if (run.actionId && !action) return false
  const current = action ? { ...app, nodes: action.nodes, edges: action.edges } : app
  return JSON.stringify(current) === JSON.stringify(run.app)
}
export function decide(approved: boolean) {
  const { lastRun: run, role } = state()
  if (!run || run.status !== 'Approval' || run.appId !== state().active) return
  const node = run.flow[run.index]
  if (role !== node.role) {
    notify('Select the ' + node.role + ' simulation role to review.')
    return
  }
  if (approved && run.preserved && !sameDefinition(run)) {
    commitRun({
      ...run,
      status: 'Failed',
      logs: [...run.logs, 'Configuration changed. Restart the workflow.'],
    })
    audit('Workflow · Failed', 'Configuration changed', run.appId)
    return
  }
  const logs = run.logs.concat((approved ? 'Approved' : 'Rejected') + ' by ' + role + ' · simulation')
  const next = { ...run, logs, approved, pending: undefined, index: run.index + 1 }
  audit('Approval decision', logs.at(-1)!)
  if (approved) void advance(next)
  else commitRun({ ...next, status: 'Rejected' })
}
