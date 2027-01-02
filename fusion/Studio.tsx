'use client'
import { workspaceFacts, selectedSite } from './systemLink'
import { loadSnapshot, watchBusiness } from './business'
import { SystemMenu, SystemDialog } from './SystemMenu'
import { BusinessWorkspace, isBusiness } from './BusinessWorkspace'
import { Robotics } from './Robotics'
import { FullScreen } from './WorkspaceControls'
import { useEffect, useState, useRef, type PointerEvent, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider, useQueryClient, useQuery } from '@tanstack/react-query'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { timing, useQuietMotion } from './motion'
import {
  Database,
  Users,
  Wrench,
  BookOpen,
  Bell,
  Home as HomeIcon,
  CheckCircle2,
  ChevronDown,
  CloudCheck,
  Download,
  FileCheck2,
  FolderOpen,
  Grid2X2,
  Layers,
  LayoutDashboard,
  PanelRight,
  PenLine,
  Play,
  Plus,
  RefreshCw,
  Send,
  Settings2,
  ShieldCheck,
  Workflow,
  X,
} from 'lucide-react'
import {
  useStudio,
  state,
  set,
  go,
  save,
  undo,
  modal,
  restore,
  notify,
  activate,
  currentApp,
  runWorkflow,
  publish,
  exportDefinition,
  importApp,
} from './store'
import { pages, check, type Screen, type App, saveFile, stamp, roles } from './schema'
import { readRetail, metric, type Snapshot } from './retail'
import { Busy, Icon, Pop, Window } from './ui'
import { Canvas, Library } from './Canvas'
import { Middle, Inspector, Communication, Review, RunPanel, HistoryPanel } from './Panels'
import { Delivery } from './Delivery'
import { Framework } from './FrameworkPanel'
import { AgentRuntime } from './AgentRuntime'
import { Agents } from './Agents'
import { Patterns } from './Patterns'
import { PublishDock, Versions } from './Dock'
import { Infrastructure } from './Infrastructure'
import { Operations } from './Operations'
import { Navigation } from './Navigation'
import { Home } from './Home'
import { Designer } from './Designer'
import { OperatingModel } from './OperatingModel'
import { Flow } from './Flow'
import { activeClassic, fusionBindings } from './fusion'
import { Sources, BoundTable } from './Sources'
import { Teams } from './Teams'
import { Generate } from './Generate'
import { Management } from './Management'
import { Applications, Documents, Connectors, Policies } from './Layers'
import { Models, Resources, Workflows, Systems } from './Catalog'
import { useDocumentLanguage, tr } from './locale'
function Shell() {
  useDocumentLanguage()
  const quiet = useQuietMotion()
  const {
    screen,
    ready,
    message,
    modal: dialog,
    unread,
    role,
    app: draft,
    storageError,
    projects,
    active,
    live,
  } = useStudio()
  const app = useStudio(currentApp)
  const runtime = screen === 'workspace' || screen === 'preview'
  const project = projects.find((p) => p.draft.id === active)!
  const q = useQuery({
    queryKey: ['retail', app.source],
    queryFn: () => readRetail(app.source),
    refetchInterval: app.refresh ? app.refresh * 60000 : false,
    enabled: ready,
  })
  const business = app.business
  const site = business ? selectedSite(business) : 0
  const businessQuery = useQuery({
    queryKey: ['builder-business', business, site, screen],

    queryFn: ({ signal }) => loadSnapshot(business!, site, signal),
    enabled:
      ready &&
      !!business &&
      !runtime &&
      !isBusiness(screen) &&
      typeof location !== 'undefined' &&
      location.protocol.startsWith('http'),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: true,
  })
  const { refetch: refreshBusiness, isEnabled: businessEnabled } = businessQuery
  useEffect(() => {
    if (!businessEnabled || !business) return
    return watchBusiness(business, () => void refreshBusiness({ cancelRefetch: false }), site)
  }, [business, site, businessEnabled, refreshBusiness, screen])
  const data =
    q.data &&
    app.business &&
    (businessQuery.data || (typeof location !== 'undefined' && location.protocol === 'file:'))
      ? { ...q.data, business: workspaceFacts(app.business, businessQuery.data?.records) }
      : q.data
  const client = useQueryClient()
  const refreshed = useStudio((s) => s.refreshed)
  useEffect(() => {
    if (!refreshed) return
    client.setQueryData(['retail', refreshed.source], refreshed)
    set({ refreshed: undefined })
  }, [refreshed, client])
  const release = live && project.released
  const offline = typeof location !== 'undefined' && !location.protocol.startsWith('http')
  useEffect(() => {
    function route() {
      const path = (location.hash.slice(1) ||
        (location.protocol.startsWith('http') ? location.pathname.split('/')[1] : '')) as Screen
      go(!path ? 'home' : pages.includes(path) ? path : 'builder', false)
    }
    restore()
    route()
    if (location.hash === '#import-classic') modal('classic')
    function key(e: KeyboardEvent) {
      if (state().modal) return
      if (!(e.metaKey || e.ctrlKey)) return
      if (e.key.toLowerCase() === 's') {
        e.preventDefault()
        save()
      }
      if (e.key === 'Enter') {
        e.preventDefault()
        go(state().screen === 'preview' ? 'builder' : 'preview')
      }
      if (
        e.key.toLowerCase() === 'z' &&
        !['preview', 'workspace'].includes(state().screen) &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
      ) {
        e.preventDefault()
        undo(e.shiftKey)
      }
    }
    window.addEventListener('popstate', route)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('popstate', route)
      window.removeEventListener('keydown', key)
    }
  }, [])
  useEffect(() => {
    if (!ready) return
    const run = () => {
      const s = state(),
        a = currentApp(s),
        trigger = a.nodes.find((n) => n.type === 'Trigger')
      if (!trigger || !['workspace', 'preview'].includes(s.screen) || s.modal) return
      if (trigger.trigger === 'Low stock') {
        const key = 'lowstock:' + a.id + ':' + a.source + ':' + trigger.id
        try {
          if (
            !sessionStorage.getItem(key) &&
            !check(a).length &&
            s.lastRun?.status !== 'Running' &&
            s.lastRun?.status !== 'Approval'
          ) {
            sessionStorage.setItem(key, 'started')
            runWorkflow(false, a)
          }
        } catch {
          return
        }
        return
      }
      if (trigger.trigger !== 'Schedule') return
      const time = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Ho_Chi_Minh',
        hour: '2-digit',
        minute: '2-digit',
      }).format(Date.now())
      const key = 'daily:' + a.id + ':' + time
      if (a.schedule === time && s.lastRun?.status !== 'Running' && s.lastRun?.status !== 'Approval') {
        const today = stamp(Date.now())
        try {
          if (sessionStorage.getItem(key) === today) return
          sessionStorage.setItem(key, today)
          runWorkflow(false, a)
        } catch {
          return
        }
      }
    }
    const timer = setInterval(run, 10000)
    return () => clearInterval(timer)
  }, [ready])
  if (!ready) return <Busy />
  function exportJson() {
    saveFile(app.code + '.json', JSON.stringify(exportDefinition(app), null, 2))
  }
  const paper = ['management', 'systems', 'models'].includes(screen)
  const hasDock =
    !isBusiness(screen) &&
    !['home', 'generate', 'builder', 'designer', 'policies', 'workspace', 'preview'].includes(screen)
  const view = screen === 'builder' || runtime
  const special = [
    'home',
    'workflows',
    'designer',
    'systems',
    'models',
    'policy',
    'approvals',
    'credentials',
    'monitor',
  ].includes(screen)
  const heading = view && (
    <div className="bar">
      <div className="appTitle">
        <Pop
          label="Application menu"
          trigger={
            <>
              <strong>
                {tr(runtime ? 'My Workspace' : app.name || 'Untitled workspace')}
                {!runtime && app.subtitle && <small className="subTitle">{app.subtitle}</small>}
              </strong>
              <ChevronDown />
            </>
          }
          choices={[
            [storageError ? 'Save failed' : 'Save draft', () => save(), CloudCheck],
            ['Validate', () => modal('validate'), FileCheck2],
            ['Test', () => runWorkflow(), Play],
            ['App framework', () => modal('framework'), Layers],
            ['Agent runtime', () => modal('agent-runtime'), Workflow],
            ['Studio home', () => go('home'), HomeIcon],
            ['Global navigation', () => modal('navigation'), Grid2X2],
            ['Oracle Fusion Business Systems', () => modal('business-link'), Grid2X2],
            ['Team Management Agent', () => modal('team-management'), Users],
            ['Review changes', () => modal('delivery'), FileCheck2],
            ['Persona access', () => go('policy'), ShieldCheck],
            ['Oracle CLI', () => modal('delivery:cli'), Download],
            ['My applications', () => go('apps'), FolderOpen],
            ['Application versions', () => modal('versions'), Database],
            ['Templates & models', () => modal('patterns'), Grid2X2],
            ['New application', () => go('generate'), Plus],
            ['Export JSON', exportJson, Download],
            ['Fusion connections', () => modal('about'), Settings2],
            ['Operations console', () => modal('operations'), Wrench],
          ]}
        />
        <span className={'badge ' + (release ? 'success' : '')}>
          {release ? tr('Published') + ' v' + project.version : tr(runtime ? 'Preview' : 'Draft')}
        </span>
      </div>
      {app.business && <SystemMenu />}
      <FullScreen />
    </div>
  )
  const controls = view && (
    <PublishDock
      key={screen}
      builder
      released={!!release}
      runtime={
        runtime ? (
          <>
            <span className="stamp">
              Linh Trần · {role} · {stamp(q.dataUpdatedAt)} ICT
            </span>
            <Icon
              name="Refresh"
              i={RefreshCw}
              on={() =>
                void q
                  .refetch()
                  .then((result) =>
                    notify(result.isError ? 'Snapshot unavailable.' : 'Snapshot refreshed'),
                  )
              }
            />
            <button className="btn" onClick={() => go('builder')}>
              <PenLine />
              {tr('Edit')}
            </button>
          </>
        ) : undefined
      }
    />
  )
  return (
    <Navigation
      screen={screen}
      utilities={
        <>
          <Icon name="Studio menu" i={FolderOpen} on={() => modal('projects')} />
          <Pop
            label="Tools"
            trigger={
              <>
                <Wrench />
                {tr('Tools')}
                <ChevronDown />
              </>
            }
            choices={[
              ['AI Agent Studio', () => go('teams'), Users],
              ['Workflow Builder', () => go('designer'), Workflow],
              ['Action Editor', () => go('actions'), Workflow],
              [
                'Template Editor',
                () => {
                  go('builder')
                  modal('templates')
                },
                Send,
              ],
              ['Six building blocks', () => modal('blocks'), BookOpen],
            ]}
          />
          {screen === 'builder' && (
            <button
              aria-label={tr('Data sources')}
              title={tr('Data sources')}
              className="dataBtn"
              onClick={() => modal('sources')}
            >
              <Database />
              <span>{tr('Data sources')}</span>
            </button>
          )}

          <button
            className="icon bell"
            aria-label={tr('Notifications')}
            onClick={() => {
              set({ unread: 0 })
              modal('notifications')
            }}
          >
            <Bell />
            {unread > 0 && <i />}
          </button>
          <Pop
            label="User and role"
            trigger={<span className="avatar">LT</span>}
            choices={[
              ...roles.map(
                (r) =>
                  [
                    r + (role === r ? ' ✓' : ''),
                    () => {
                      if (!app.roles.includes(r)) {
                        notify('Role not enabled on this application.')
                        return
                      }
                      set({ role: r })
                      notify('Simulating as ' + r)
                    },
                  ] as [string, () => void],
              ),
              ['About Studio', () => modal('about')],
            ]}
          />
        </>
      }
    >
      <main
        className={
          'fusionStudio screen-' +
          screen +
          (paper ? ' paperWorkspace' : '') +
          (hasDock ? ' withDock' : '')
        }
      >
        {paper && (
          <div className="paperTabs">
            <button onClick={() => modal('patterns')}>
              <Grid2X2 />
              {tr('Templates & models')}
            </button>
            <button onClick={() => modal('workflow-patterns')}>
              <Workflow />
              {tr('Workflow templates')}
            </button>
          </div>
        )}
        <motion.div
          className="body"
          key={screen + active}
          initial={quiet ? false : { opacity: 0.3, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: timing.page, ease: timing.ease }}
        >
          {isBusiness(screen) || (runtime && app.business) ? (
            <BusinessWorkspace
              data={q.data}
              domain={isBusiness(screen) ? screen : app.business!}
              app={app}
              version={release ? project.version : 0}
            />
          ) : screen === 'home' ? (
            <Home />
          ) : screen === 'management' ? (
            <Management />
          ) : screen === 'apps' ? (
            <Applications />
          ) : screen === 'resources' ? (
            <Resources app={draft} />
          ) : screen === 'marketplace' ? (
            <Patterns marketplace />
          ) : screen === 'documents' && data ? (
            <Documents app={draft} data={data} />
          ) : screen === 'connectors' ? (
            <Connectors app={draft} />
          ) : screen === 'policies' ? (
            <Policies app={draft} />
          ) : screen === 'workflows' ? (
            <Workflows app={draft} />
          ) : screen === 'systems' ? (
            q.isError ? (
              <button className="btn" onClick={() => void q.refetch()}>
                {tr('Retry')}
              </button>
            ) : data ? (
              <Systems app={draft} data={data} />
            ) : (
              <Busy />
            )
          ) : screen === 'models' ? (
            <Models app={draft} />
          ) : screen === 'designer' ? (
            <Designer app={draft} />
          ) : special ? (
            <OperatingModel screen={screen} app={draft} />
          ) : q.isError ? (
            <div className="empty">
              Snapshot unavailable.
              <button className="btn" onClick={() => void q.refetch()}>
                {tr('Retry')}
              </button>
            </div>
          ) : !data ? (
            <div className="skeleton" />
          ) : screen === 'generate' ? (
            <Generate />
          ) : screen === 'teams' ? (
            <Teams app={draft} />
          ) : screen === 'agents' ? (
            <Agents app={draft} data={data} />
          ) : screen === 'actions' ? (
            <Flow app={draft} />
          ) : (
            <Boards app={app} runtime={runtime} data={data} heading={heading} controls={controls} />
          )}
        </motion.div>
        {hasDock && <PublishDock />}
        {dialog === 'business-link' ? (
          <SystemDialog />
        ) : dialog.startsWith('delivery') ? (
          data ? (
            <Delivery data={data} initial={dialog.split(':')[1]} />
          ) : (
            <Window title="Application delivery">
              {q.isError ? <button onClick={() => void q.refetch()}>{tr('Retry')}</button> : <Busy />}
            </Window>
          )
        ) : dialog === 'robotics' ? (
          <Robotics />
        ) : dialog === 'versions' ? (
          <Versions />
        ) : dialog === 'patterns' || dialog === 'workflow-patterns' ? (
          <Window wide title={dialog === 'patterns' ? 'Templates & models' : 'Workflow templates'}>
            <Patterns workflows={dialog === 'workflow-patterns'} team={screen === 'management'} />
          </Window>
        ) : (
          data && (
            <Overlays
              dialog={dialog}
              data={data}
              app={app}
              runtime={runtime || isBusiness(screen)}
              offline={offline}
              exportJson={exportJson}
            />
          )
        )}
        <AnimatePresence>
          {message && (
            <motion.div
              className="toast"
              role="status"
              initial={quiet ? false : { x: 16, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: quiet ? 0 : 0.22 }}
            >
              {tr(message)}
              <Icon i={X} name="Dismiss" on={() => set({ message: '' })} />
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </Navigation>
  )
}
function Boards({
  app,
  data,
  runtime,
  heading,
  controls,
}: {
  app: App
  data: Snapshot
  runtime: boolean
  heading: ReactNode
  controls: ReactNode
}) {
  const quiet = useQuietMotion()
  const [phase, stage] = useState(runtime && !quiet ? 0 : 3)
  useEffect(() => {
    if (phase >= 3) return
    const id = window.setTimeout(() => stage(quiet ? 3 : phase + 1), quiet ? 0 : 85)
    return () => window.clearTimeout(id)
  }, [phase, quiet])
  const [widths, size] = useState(runtime ? [75, 25] : [55, 22])
  const guided = useStudio((s) => s.guided)
  const [hide, collapse] = useState(() => [false, !!guided && !runtime && window.innerWidth >= 1181])
  const [mobile, drawer] = useState('')
  const selected = useStudio((s) => s.selected)
  const destination = useStudio((s) => s.destination)
  const dialog = useStudio((s) => s.modal)
  const grid = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!destination || !runtime || phase < 3 || dialog || destination.appId !== app.id) return
    const widget = destination.section === 'Widget'
    drawer(widget ? '' : 'actions')
    if (!widget) collapse((h) => [false, h[1]])
    const frame = requestAnimationFrame(() => {
      const target = widget
        ? Array.from(grid.current?.querySelectorAll<HTMLElement>('[data-slot]') ?? []).find(
            (el) => el.dataset.slot === destination.widgetId,
          )
        : grid.current?.querySelector<HTMLElement>(
            destination.section === 'Communications' ? '.communicationHeading' : '.priorityHeading',
          )
      target?.scrollIntoView({ block: 'nearest' })
      if (target) {
        target.tabIndex = -1
        target.focus({ preventScroll: true })
        if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches)
          target.animate([{ boxShadow: '0 0 0 2px #e3c08c' }, { boxShadow: 'none' }], { duration: 1000 })
      }
      set({ destination: undefined })
    })
    return () => cancelAnimationFrame(frame)
  }, [destination, runtime, phase, dialog, app.id])
  const drag = useRef({ x: 0, from: [0, 0], side: 0 })
  const [dragging, resize] = useState(false)
  useEffect(() => {
    if (selected && app.widgets.some((w) => w.id === selected)) collapse((h) => [h[0], false])
  }, [selected, app.widgets])
  function change(i: number, delta: number, from = widths) {
    const copy = [...from]
    if (i === 0) {
      copy[0] = Math.min(Math.max(from[0] + delta, 35), runtime ? 81 : from[0] + from[1] - 17)
      copy[1] = from[1] + from[0] - copy[0]
    } else copy[1] = Math.min(Math.max(from[1] + delta, 17), 100 - from[0] - 18)
    size(copy)
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    if (!dragging || !e.currentTarget.hasPointerCapture(e.pointerId)) return
    const { x, side, from } = drag.current
    change(
      side,
      ((document.dir === 'rtl' ? -1 : 1) * ((e.clientX - x) * 100)) / (grid.current?.clientWidth || 1),
      from,
    )
  }
  const splitter = (i: number) => (
    <div
      className="split"
      tabIndex={0}
      role="separator"
      aria-label={i ? 'Resize properties' : 'Resize canvas'}
      aria-orientation="vertical"
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          change(i, e.key === 'ArrowLeft' ? -1 : 1)
        }
      }}
      onPointerDown={(e) => {
        drag.current = { x: e.clientX, from: widths, side: i }
        resize(true)
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={move}
      onPointerCancel={() => resize(false)}
      onPointerUp={() => resize(false)}
      onDoubleClick={() => size(runtime ? [75, 25] : [55, 22])}
    />
  )
  const right = runtime ? 0 : hide[1] ? 0 : 100 - widths[0] - widths[1]
  const column2 = hide[0] ? '42px' : widths[1] + '%'
  const column3 = runtime ? '0px' : hide[1] ? (guided ? '0px' : '42px') : right + '%'
  const compressed = (i: number, title: string) => (
    <button className="compressed" onClick={() => collapse((h) => h.map((v, j) => (i === j ? !v : v)))}>
      <PanelRight />
      {title}
    </button>
  )
  return (
    <div
      className="boardsWrap"
      data-guided={(guided && !runtime && hide[1]) || undefined}
      data-phase={
        [
          'Summary overview',
          'Initialize display widgets',
          'Initialize actions',
          'Initialize communications',
        ][phase]
      }
    >
      <div className="mobileTabs">
        <button aria-pressed={!mobile} onClick={() => drawer('')}>
          <LayoutDashboard />
          {tr('Canvas')}
        </button>
        <button aria-pressed={mobile === 'actions'} onClick={() => drawer('actions')}>
          <Send />
          {tr(runtime ? 'Priority Actions' : 'Actions')}
        </button>
        {!runtime && (
          <button
            aria-pressed={mobile === 'settings'}
            onClick={() => {
              drawer('settings')
              collapse((h) => [h[0], false])
            }}
          >
            <Settings2 />
            {tr('Properties')}
          </button>
        )}
      </div>
      <div
        ref={grid}
        className={'boards ' + (runtime ? 'viewer ' : '') + (dragging ? 'dragging ' : '') + mobile}
        style={{ gridTemplateColumns: 'minmax(0,1fr) ' + column2 + ' ' + column3 }}
      >
        <Canvas
          data={data}
          app={app}
          runtime={runtime}
          initialized={phase >= 1}
          heading={heading}
          settings={(show) => {
            if (window.innerWidth <= 950) {
              drawer('settings')
              collapse((h) => [h[0], false])
            } else collapse((h) => [h[0], show === undefined ? !h[1] : !show])
          }}
          controls={controls}
        />
        <div className="column second">
          {!hide[0] && splitter(0)}
          {hide[0] ? (
            compressed(0, 'Communications')
          ) : (
            <>
              {phase < 2 ? (
                <div className="skeleton" />
              ) : (
                <Middle app={app} data={data} runtime={runtime} outreach={phase >= 3} />
              )}
              <button
                className="fold"
                title="Collapse communications"
                onClick={() => collapse([true, hide[1]])}
              >
                <PanelRight />
              </button>
            </>
          )}
        </div>
        {!runtime && !(guided && hide[1]) && (
          <div className="column third">
            {!hide[1] && !hide[0] && splitter(1)}
            {hide[1] ? (
              compressed(1, 'Properties')
            ) : (
              <>
                <Inspector app={app} />
                <button
                  className="fold"
                  title="Collapse properties"
                  onClick={() => collapse([hide[0], true])}
                >
                  <PanelRight />
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
function Overlays({
  app,
  data,
  dialog,
  runtime,
  offline,
  exportJson,
}: {
  app: App
  data: Snapshot
  dialog: string
  runtime: boolean
  offline: boolean
  exportJson: () => void
}) {
  const { projects, active } = useStudio()
  const [error, fail] = useState('')
  const [mode, id] = dialog.split(':')
  const issues = check(app)
  if (mode === 'team-management')
    return (
      <Window title={tr('Team Management Agent')} wide>
        <Management embedded initialNumber={id} />
      </Window>
    )
  if (mode === 'infrastructure') return <Infrastructure />
  if (mode === 'agent-runtime')
    return (
      <AgentRuntime
        key={[app.id, data.source, data.revision, useStudio.getState().role].join(':')}
        app={app}
        data={data}
        initial={id}
      />
    )
  if (mode === 'operations')
    return <Operations app={app} data={data} scope={id === 'agent' ? 'agent' : 'operations'} />
  if (mode === 'framework') return <Framework app={app} data={data} runtime={runtime} initial={id} />
  if (mode === 'sources' && !runtime) return <Sources app={app} offline={offline} />
  if (mode === 'section' || mode === 'widget') return <Library app={app} section={mode === 'section'} />
  if (mode === 'message')
    return <Communication key={id} id={id} app={app} data={data} runtime={runtime || id === 'review'} />
  if (mode === 'priority') return <Review app={app} data={data} binding={id} />
  if (mode === 'history' || mode === 'notifications')
    return <HistoryPanel app={app} notifications={mode === 'notifications'} />
  if (mode === 'run') return <RunPanel />
  if (mode === 'details') {
    const w = app.widgets.find((w) => w.id === id)!
    if (w.table)
      return (
        <Window title={w.title} wide>
          <BoundTable binding={w.table} />
        </Window>
      )
    return (
      <Window title={w.title}>
        <small>
          {app.source} · {w.agent} {tr('Agent')}
        </small>
        <p>{metric(data, w.binding).insight}</p>
        <button className="btn" onClick={() => modal('framework:' + w.id)}>
          <Layers />
          {tr('App framework')}
        </button>
        <button className="btn" onClick={() => modal('priority:' + w.binding)}>
          Review action
        </button>
      </Window>
    )
  }
  if (mode === 'validate')
    return (
      <Window title="Validate application">
        {issues.length ? (
          issues.map((s, i) => (
            <p className="danger" key={i}>
              {s}
            </p>
          ))
        ) : (
          <>
            <div className="success flex items-center gap-2">
              <CheckCircle2 />
              {tr('Schema valid')}
            </div>
            <p>
              {app.widgets.length} widgets · {app.comms.length} communications · {app.nodes.length}{' '}
              workflow nodes
            </p>
          </>
        )}
        <button className="btn" onClick={exportJson}>
          <Download />
          {tr('Export JSON')}
        </button>
      </Window>
    )
  if (mode === 'publish')
    return (
      <Window title="Publish application">
        <h3>{app.name}</h3>
        <p>
          {tr(
            'Save a new version on this device and open the executive workspace. No Oracle Fusion records or external services will be changed.',
          )}
        </p>
        <small>Roles · {app.roles.join(', ')}</small>
        <button className="btn" onClick={() => modal('delivery')}>
          <FileCheck2 />
          {tr('Review changes')}
        </button>
        <button className="btn primary" onClick={() => publish()}>
          {tr('Confirm publish')}
        </button>
      </Window>
    )
  if (mode === 'classic')
    return (
      <Window title="Copy from Classic Studio">
        <p>
          Import the active classic draft into a new retail workspace. All pages will be combined. Agent
          types, prompts, card titles and templates will be mapped to their closest equivalents.
        </p>
        <p>
          Review the new sample workflow and roles before publishing. Live connections, prior approvals
          and version history stay in Classic Studio.
        </p>
        {error && <p className="danger">{error}</p>}
        <button
          className="btn primary"
          onClick={() => {
            try {
              activate(activeClassic())
              fail('')
              notify('Classic draft copied. Review the mapped agents and roles.')
            } catch {
              fail('Open a classic draft first, or use Import application with a saved JSON file.')
            }
          }}
        >
          Copy active draft
        </button>
        <a className="link" href="/classic/">
          Open Classic Studio
        </a>
      </Window>
    )
  if (mode === 'blocks')
    return (
      <Window title="Six building blocks" wide>
        {[
          ['Ask Oracle', 'Ask a question about an agent, selected record or published team.', 'builder'],
          [
            'Summary section',
            'Choose a priority, risk or opportunity focus in App Settings.',
            'builder',
          ],
          ['Agent slots', 'Arrange sales, inventory, finance and service agents.', 'section'],
          ['Widgets', 'Choose a permitted display and edit its prompt.', 'widget'],
          ['Actions', 'Build a reusable workflow with a human approval gate.', 'actions'],
          ['Communications', 'Create a reusable email, text, PDF or presentation.', 'templates'],
        ].map(([title, detail, target], i) => (
          <button
            className="record"
            key={title}
            onClick={() => {
              if (target === 'actions') go('actions')
              else {
                go('builder')
                if (target !== 'builder') modal(target)
              }
            }}
          >
            {i + 1}. {title}
            <small>{detail}</small>
          </button>
        ))}
      </Window>
    )
  if (mode === 'templates' && !runtime)
    return (
      <Window title="Template Editor" wide>
        <h3>App-defined communications</h3>
        {app.comms.map((c) => (
          <button key={c.id} className="record" onClick={() => modal('message:' + c.id)}>
            {c.title}
            <small>{c.channel}</small>
          </button>
        ))}
        <div className="chips">
          {['PowerPoint', 'PDF', 'Email', 'Text'].map((k) => (
            <button key={k} onClick={() => modal('message:new-' + k)}>
              <Plus />
              {k}
            </button>
          ))}
        </div>
        <small>Agent-generated suggestions appear in Preview when follow-up is needed.</small>
      </Window>
    )
  if (mode === 'about')
    return (
      <Window title="Oracle AI Agent Studio · DEV">
        <h3>AI Agent Studio · Fusion Applications</h3>
        <p>
          Independent prototype with ERP, SCM, HCM and CX agents. AI, approvals and connectors run in
          simulation. No Oracle tenant is connected.
        </p>
        <p>Simulated retail data · VND · Asia/Ho_Chi_Minh</p>
        <table>
          <thead>
            <tr>
              <th>Fusion</th>
              <th>{tr('Agent')}</th>
              <th>Binding</th>
            </tr>
          </thead>
          <tbody>
            {fusionBindings(app).map((b) => (
              <tr key={b.widgetId}>
                <td>{b.module}</td>
                <td>{b.agent}</td>
                <td>{b.binding}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!offline && (
          <div className="stack">
            {[
              ['/classic/', 'Classic Studio'],
              ['/builder/', 'Fusion REST workflow designer'],
              ['/allocation/', 'Smart Allocation'],
              ['/hcm/', 'HCM library'],
            ].map(([href, title]) => (
              <a className="record" href={href} key={href}>
                {title} ↗
              </a>
            ))}
          </div>
        )}
      </Window>
    )
  if (mode === 'projects')
    return (
      <Window title="My applications">
        <button className="btn primary" onClick={() => go('generate')}>
          <Plus />
          {tr('New application')}
        </button>
        {projects.map((p) => (
          <button className="record" key={p.draft.id} onClick={() => activate(p.draft)}>
            {p.draft.id === active && <CheckCircle2 />}
            {p.draft.name || 'Untitled'}
            <small>{p.version ? 'v' + p.version : 'Draft'}</small>
          </button>
        ))}
        <hr />
        {!offline && (
          <button
            className="btn"
            onClick={() => {
              fail('')
              modal('classic')
            }}
          >
            Copy from Classic Studio
          </button>
        )}
        <button className="btn" onClick={exportJson}>
          {tr('Export JSON')}
        </button>
        <label className="field">
          {tr('Import application')}
          <input
            type="file"
            accept="application/json"
            onChange={async (e) => {
              const f = e.target.files?.[0]
              if (!f) return
              try {
                if (f.size > 500000) throw Error()
                importApp(await f.text())
                fail('')
              } catch {
                fail('Invalid application JSON or file over 500 KB. Your draft is unchanged.')
              }
            }}
          />
        </label>
        {error && <p className="danger">{error}</p>}
        <button className="link" onClick={() => modal('about')}>
          Fusion Applications & connections
        </button>
      </Window>
    )
  return null
}
export default function Studio() {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: 1, staleTime: 30000, refetchOnWindowFocus: false } },
      }),
  )
  return (
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={client}>
        <Shell />
      </QueryClientProvider>
    </MotionConfig>
  )
}
