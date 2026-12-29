import { pillar } from './systemLink'
import { useEffect, useState, type ReactNode } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { motion } from 'motion/react'
import {
  ChevronsLeft,
  ChevronsRight,
  BrainCircuit,
  Network,
  LayoutDashboard,
  LayoutTemplate,
  Users,
  Bot,
  GitBranch,
  Blocks,
  ArrowUpRight,
  TextSearch,
  Workflow,
  Cable,
  Files,
  ShieldCheck,
  ClipboardCheck,
  KeyRound,
  ChartNoAxesCombined,
  Store,
  History,
  ChevronDown,
  ServerCog,
  X,
} from 'lucide-react'
import { activate, go, modal, useStudio } from './store'
import { LanguagePicker, tr } from './locale'
import { Logo } from './ui'
import { FullScreen } from './WorkspaceControls'
import type { Screen } from './schema'

export const modules = [
  ['home', 'AI Agent Studio', Logo, 'Build an application from a prompt'],
  ['apps', 'Applications', Blocks, 'Create and manage agentic applications'],
  ['workflows', 'Workflows', Workflow, 'Design workflows and agent teams'],
  ['resources', 'Resources', TextSearch, 'Configure business agents and tools'],
  ['connectors', 'Connectors', Cable, 'Connect data sources and APIs'],
  ['documents', 'Document Templates', Files, 'Design document and message templates'],
  ['policy', 'Policy', ShieldCheck, 'Manage policies and access'],
  ['approvals', 'Approvals', ClipboardCheck, 'Review pending decisions'],
  ['credentials', 'Credentials', KeyRound, 'Review credential references'],
  ['monitor', 'Monitoring and Evaluation', ChartNoAxesCombined, 'Inspect runs and evaluate workflows'],
  ['marketplace', 'Marketplace', Store, 'Browse agent and application templates'],
] as const
const parents: Partial<Record<Screen, Screen>> = {
  policies: 'policy',
  builder: 'apps',
  preview: 'apps',
  workspace: 'apps',
  generate: 'apps',
  designer: 'workflows',
  actions: 'workflows',
  teams: 'workflows',
  agents: 'resources',
}
const layers = [
  ['systems', 'Oracle Fusion Business Systems', Network],
  ['management', 'Team Management Agent', Users],
  ['models', 'Models', BrainCircuit],
  ['workspace', 'Workspace', LayoutDashboard],
  ['teams', 'Agent Teams', Users],
  ['agents', 'Agents', Bot],
  ['actions', 'Action Editor', GitBranch],
] as const
type Recent = { id: string; screen: Screen; label: string }
function readRecents(): Recent[] {
  try {
    return JSON.parse(localStorage.getItem('studio.recents') || '[]')
      .filter((r: Recent) => r?.id && r?.screen)
      .slice(0, 4)
  } catch {
    return []
  }
}
export function Navigation({
  children,
  screen,
  utilities,
}: {
  utilities: ReactNode
  children: ReactNode
  screen: Screen
}) {
  const [toggledScreen, toggle] = useState<Screen>(),
    [mobile, drawer] = useState(false)
  const fold = toggledScreen === screen
  const [recent, remember] = useState<Recent[]>(readRecents)
  const { app, projects, modal: dialog } = useStudio()
  const [profile, open] = useState(false)
  const home = screen === 'home'
  const directory =
    modules.some(([id]) => id === screen) || ['models', 'systems', 'management'].includes(screen)
  const canvas = ['builder', 'preview', 'workspace', 'erp', 'scm', 'talent', 'cx'].includes(screen)
  const immersive = canvas || screen === 'home' || screen === 'generate'
  const canvasNav = canvas && dialog === 'navigation'
  const compact = canvas || (immersive || !directory ? !fold : fold)
  const entry =
    [...layers, ...modules].find(([id]) => id === screen) ??
    modules.find(([id]) => id === parents[screen])
  const Emblem = entry?.[2] ?? ServerCog
  const title = entry?.[1] ?? 'AI Agent Studio'
  const active =
    dialog === 'sources'
      ? 'connectors'
      : dialog === 'templates'
        ? 'documents'
        : (parents[screen] ?? screen)
  useEffect(() => {
    if (
      !['designer', 'workflows', 'builder', 'workspace', 'actions', 'teams', 'agents'].includes(screen)
    )
      return
    const label = ['designer', 'workflows'].includes(screen)
      ? (app.control?.name ?? 'Invoice Inquiry')
      : screen === 'actions'
        ? 'Action Editor'
        : screen === 'teams'
          ? 'Agent Teams'
          : screen === 'agents'
            ? 'Agent registry'
            : app.name
    const row = { id: app.id, screen, label }
    const rows = [
      row,
      ...readRecents().filter(
        (r) => !(r.id === app.id && (r.label === row.label || r.screen === screen)),
      ),
    ].slice(0, 4)
    remember(rows)
    try {
      localStorage.setItem('studio.recents', JSON.stringify(rows))
    } catch {
      /* Keep this preference for the current session. */
    }
  }, [app.id, app.name, app.control?.name, screen])
  useEffect(() => {
    drawer(false)
    open(false)
    toggle(undefined)
  }, [screen])
  const nav = (
    <aside id="global-nav" aria-label={tr('Global navigation')} className="redNav">
      <div className="railHead">
        <button className="railLogo" aria-label="Oracle home" onClick={() => go('home')}>
          <OracleWord />
        </button>
        {canvas && (
          <Dialog.Close className="icon" aria-label={tr('Close navigation')}>
            <X />
          </Dialog.Close>
        )}
      </div>
      <div className="railScroll">
        {modules.map(([id, title, Glyph]) => (
          <button
            key={id}
            className="railItem"
            title={tr(title)}
            aria-label={tr(title)}
            aria-current={active === id ? 'page' : undefined}
            onClick={() => {
              drawer(false)
              toggle(undefined)
              go(id)
            }}
          >
            {active === id && <motion.i layoutId="nav-marker" transition={{ duration: 0.2 }} />}
            <Glyph />
            <span>{tr(title)}</span>
          </button>
        ))}
        <div className="railLayers">
          {app.business && (
            <button
              className="backToBusiness"
              onClick={() => {
                drawer(false)
                modal('business-link')
              }}
            >
              <Network />
              <span>
                {pillar[app.business]} · {app.name}
              </span>
            </button>
          )}
          <FullScreen nav />
          <button
            aria-label={tr('Application delivery')}
            title={tr('Application delivery')}
            onClick={() => {
              drawer(false)
              modal('delivery')
            }}
          >
            <GitBranch />
            <span>{tr('Application delivery')}</span>
          </button>
          <button
            aria-label={tr('Browse templates and models')}
            title={tr('Templates & models')}
            onClick={() => {
              drawer(false)
              modal('patterns')
            }}
          >
            <LayoutTemplate />
            <span>{tr('Templates & models')}</span>
          </button>
          {layers.slice(0, directory || screen === 'designer' ? 3 : undefined).map(([id, label, G]) => (
            <button
              key={id}
              aria-label={tr(label)}
              title={tr(label)}
              aria-current={screen === id ? 'page' : undefined}
              onClick={() => {
                drawer(false)
                toggle(undefined)
                go(id)
              }}
            >
              <G />
              <span>{tr(label)}</span>
            </button>
          ))}
          {!directory && screen !== 'designer' && <div className="railUtils">{utilities}</div>}
        </div>
        <div className="railRecent">
          <h4>{tr('Recents')}</h4>
          {recent.length ? (
            recent.map((r) => (
              <button
                key={r.id + r.screen}
                title={tr(r.label)}
                onClick={() => {
                  const project = projects.find((p) => p.draft.id === r.id)
                  if (project && project.draft.id !== app.id) activate(project.draft)
                  go(r.screen)
                  drawer(false)
                }}
              >
                <History />
                <span>{tr(r.label)}</span>
              </button>
            ))
          ) : (
            <>
              <button onClick={() => go('builder')}>
                <History />
                <span>{tr(app.name)}</span>
              </button>
              <button onClick={() => go('workflows')}>
                <History />
                <span>{tr('Invoice Inquiry')}</span>
              </button>
            </>
          )}
        </div>
      </div>
      {!directory && (
        <div className="railLanguage">
          <LanguagePicker />
        </div>
      )}
      {profile && (
        <div className="railProfile">
          <small>{tr('Related environments')}</small>
          {location.protocol.startsWith('http') && (
            <>
              <a href="/classic/" target="_blank" rel="noreferrer">
                Classic Studio <ArrowUpRight />
              </a>
              <a href="/hcm/" target="_blank" rel="noreferrer">
                Fusion HCM demo <ArrowUpRight />
              </a>
            </>
          )}
          <button
            onClick={() => {
              modal('about')
              open(false)
              drawer(false)
            }}
          >
            {tr('Environment details')}
          </button>
        </div>
      )}
      <button
        className="railUser"
        aria-label="Studio environments"
        onClick={() => open(!profile)}
        aria-expanded={profile}
      >
        <b>LT</b>
        <span>Linh Trần</span>
        <ChevronDown />
      </button>
    </aside>
  )
  return (
    <div
      data-immersive={immersive}
      className={
        'redFrame ' +
        (compact ? 'miniRail ' : '') +
        ((canvas ? canvasNav : mobile) ? 'openRail ' : '') +
        (home ? 'startFrame' : '')
      }
    >
      {canvas ? (
        <Dialog.Root open={canvasNav} onOpenChange={(visible) => !visible && modal('')}>
          <Dialog.Overlay className="canvasNavShade" />
          <Dialog.Content
            className="canvasNav"
            aria-describedby={undefined}
            onCloseAutoFocus={(event) => {
              event.preventDefault()
              document.querySelector<HTMLButtonElement>('.appTitle .pop, .bizNav')?.focus()
            }}
          >
            <Dialog.Title hidden>{tr('Global navigation')}</Dialog.Title>
            {nav}
          </Dialog.Content>
        </Dialog.Root>
      ) : (
        <>
          <button
            className="edgeTab desktopPull"
            aria-controls="global-nav"
            aria-expanded={!compact}
            aria-label={tr(compact ? 'Expand sidebar' : 'Collapse sidebar')}
            onClick={() => toggle(fold ? undefined : screen)}
          >
            <span className="appEmblem">
              <Emblem />
            </span>
            <span className="edgeName">{tr(title)}</span>
            {compact ? <ChevronsRight /> : <ChevronsLeft />}
          </button>
          <button
            className="edgeTab phonePull"
            aria-controls="global-nav"
            aria-expanded={mobile}
            aria-label={tr(mobile ? 'Close navigation' : 'Open navigation')}
            onClick={() => drawer(!mobile)}
          >
            <span className="appEmblem">{mobile ? <X /> : <Emblem />}</span>
          </button>
          {mobile && (
            <button className="railScrim" aria-label={tr('Dismiss')} onClick={() => drawer(false)} />
          )}
          {nav}
        </>
      )}
      <div className="redContent">{children}</div>
    </div>
  )
}

export function OracleWord() {
  return (
    <svg viewBox="0 0 162 22" width="103" role="img" aria-label="Oracle">
      <g stroke="currentColor" strokeWidth="3.4" fill="none">
        <rect x="2" y="2.4" width="26" height="17" rx="8.5" />
        <path d="M34 21V2.4H50a5.5 5.5 0 0 1 0 11H43l11 7M59 21L72 2q1-1 2 0l13 19M67 15h15M111 2.4h-13a8.5 8.5 0 0 0 0 17h13M116 1v18.4h19M161 2.4h-14a8.5 8.5 0 0 0 0 17h14M139 11h20" />
      </g>
    </svg>
  )
}
