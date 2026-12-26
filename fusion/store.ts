import { convertClassic, fusionBindings } from './fusion'
import { create } from 'zustand'
import {
  type App,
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
type Project = { updated?: number; draft: App; released?: App; version: number }
type Run = {
  revision?: string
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
  past: App[]
  future: App[]
  selected: string
  docIntent?: { type: import('./schema').DocumentTemplate['type'] } | { id: string }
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
  set({ modal: name, replyDraft: undefined })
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
      const app = data.projects.find((p) => p.draft.id === data.active)?.draft
      if (!app || !Array.isArray(app.widgets) || !Array.isArray(app.agents) || !app.nodes) throw Error()
      if (data.lastRun?.status === 'Running') {
        data.lastRun.status = 'Failed'
        data.lastRun.logs.push('Interrupted by reload. Start a new simulation.')
      }
      set({ ...data, app, role: app.roles.includes('COO') ? 'COO' : app.roles[0] || 'COO' })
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
  set({ app: { ...app, ...delta }, ...(record ? { past: [...past.slice(-59), app], future: [] } : {}) })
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
export function go(screen: Screen, push = true) {
  const live = screen === 'workspace'
  const project = state().projects.find((p) => p.draft.id === state().active)
  const app = live && project?.released ? project.released : state().app
  set({
    screen,
    moduleBrowser: false,
    live,
    replyDraft: undefined,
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
    history.pushState(null, '', target)
  }
}
export function activate(app: App) {
  const projects = state().projects.filter((p) => p.draft.id !== app.id)
  const project = state().projects.find((p) => p.draft.id === app.id) || { draft: app, version: 0 }
  set({
    active: app.id,
    projects: [project, ...projects],
    app,
    selected: '',
    past: [],
    future: [],
    agent: app.widgets[0]?.agent || 'Inventory',
    role: app.roles.includes('COO') ? 'COO' : app.roles[0] || 'COO',
  })
  save(true)
  go('builder')
}
export function publish() {
  const s = state()
  const errors = check(s.app)
  if (errors.length) {
    modal('validate')
    return
  }
  const projects = s.projects.map((p) =>
    p.draft.id === s.active
      ? { draft: s.app, released: structuredClone(s.app), version: p.version + 1 }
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
export function runWorkflow(failure = false, app = currentApp(state()), actionId?: string) {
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
  const run: Run = {
    id: uid(),
    appId: app.id,
    flow: ordered(app),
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
        const output = evaluateInput(run.app, node, data, run.role)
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
      if (node.type === 'Approval') {
        run.status = 'Approval'
        message = 'Awaiting ' + node.role + ' review'
      }
      if (node.type === 'API action') {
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
export function decide(approved: boolean) {
  const { lastRun: run, role } = state()
  if (!run || run.status !== 'Approval' || run.appId !== state().active) return
  const node = run.flow[run.index]
  if (role !== node.role) {
    notify('Select the ' + node.role + ' simulation role to review.')
    return
  }
  const logs = run.logs.concat((approved ? 'Approved' : 'Rejected') + ' by ' + role + ' · simulation')
  const next = { ...run, logs, index: run.index + 1 }
  audit('Approval decision', logs.at(-1)!)
  if (approved) void advance(next)
  else commitRun({ ...next, status: 'Rejected' })
}
