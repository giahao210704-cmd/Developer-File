import { useState } from 'react'
import {
  Plus,
  ArrowRight,
  ChevronDown,
  Check,
  Network,
  LayoutDashboard,
  Pencil,
  FileText,
  Contact,
  GitBranch,
  Bot,
  Cable,
  ShieldCheck,
  KeyRound,
  ClipboardCheck,
  Activity,
  Store,
  Workflow,
  Users,
  Boxes,
  MessageCircle,
  Layers,
  LayoutGrid,
} from 'lucide-react'
import { phrase, tr } from './locale'
import { Window } from './ui'
import { edit, go, openSystemLayer, modal, set, useStudio } from './store'
import { businessRoutes, businessTitles, type Domain } from './business'
import { lead, pillar, workspaceFacts } from './systemLink'
import type { Screen } from './schema'
import thumbs from './workspaceShots.json'

const routes = [
  ['builder', 'Edit in Builder', Pencil],
  ['apps', 'Applications', Boxes],
  ['workflows', 'Workflows', Workflow],
  ['resources', 'Resources', Contact],
  ['teams', 'Agent Teams', Users],
  ['agents', 'Agents', Bot],
  ['models', 'Models', Layers],
  ['actions', 'Action Editor', GitBranch],
  ['documents', 'Document Templates', FileText],
  ['connectors', 'Connectors', Cable],
  ['policy', 'Policy', ShieldCheck],
  ['credentials', 'Credentials', KeyRound],
  ['approvals', 'Approvals', ClipboardCheck],
  ['monitor', 'Monitoring and Evaluation', Activity],
  ['marketplace', 'Marketplace', Store],
  ['home', 'AI Agent Studio', LayoutGrid],
  ['systems', 'Oracle Fusion Business Systems', Network],
] as const

export function SystemMenu({ always = false }: { always?: boolean }) {
  const d = useStudio((s) => s.app.business)
  if (!d && !always) return null
  return (
    <button
      className="systemMenu"
      aria-label={tr('Fusion Business Systems')}
      title={d ? businessTitles[d] : 'Fusion Business Systems'}
      onClick={() => modal('business-link')}
    >
      <Network />
      {d ? pillar[d] : 'Fusion'}
      <ChevronDown />
    </button>
  )
}
export function SystemDialog() {
  const { app, screen, projects, commandView } = useStudio()
  const [target, pick] = useState<Domain>(app.business ?? 'scm')
  const linked = projects.find((p) => p.draft.business === target)
  const facts = workspaceFacts(target)
  const d = app.business
  const selected = target === d ? app : linked?.draft
  const agent = selected?.agents.find((a) => a.id === lead(selected, target))
  function visit(page: Screen) {
    openSystemLayer(target, page)
  }
  return (
    <Window wide title="Oracle Fusion Business Systems">
      <div className="systemPicker">
        <div className="linkChoices">
          {businessRoutes.map((value) => (
            <button key={value} aria-pressed={value === target} onClick={() => pick(value)}>
              <img src={thumbs[value]} alt="" />
              <strong>
                {pillar[value]}
                {value === d && <Check />}
              </strong>
            </button>
          ))}
        </div>
        <div className="selectionInfo">
          <div>
            <strong>{selected?.name ?? businessTitles[target]}</strong>
            <small>{facts.metric.insight}</small>
          </div>
          <button onClick={() => go(target, true, commandView)}>
            <LayoutDashboard />
            {tr('Workspace')}
            <ArrowRight />
          </button>
        </div>
        {screen === 'builder' && (
          <div className="linkDraft">
            <span>{app.name}</span>
            <button
              onClick={() => {
                const next = target === d ? undefined : target
                edit({ business: next })
                if (next) set({ agent: lead(app, next) })
                modal()
              }}
            >
              {target === d
                ? phrase('Unlink draft', 'Gỡ liên kết', '下書きのリンクを解除', 'إلغاء ربط المسودة')
                : phrase(
                    'Link this draft to',
                    'Liên kết bản nháp với',
                    '下書きをリンク',
                    'ربط المسودة مع',
                  ) +
                  ' ' +
                  pillar[target]}
            </button>
          </div>
        )}
        <>
          <div className="systemHeading">
            <div>
              <span>
                {pillar[target]} · {tr('Applications')}
              </span>
              <small>{agent ? agent.name + ' · ' + agent.model : tr('Workspace')}</small>
            </div>
            <button
              className="addLayer"
              onClick={() => {
                visit('builder')
                modal('section')
              }}
            >
              <Plus />
              {tr('Add section')} · {pillar[target]}
            </button>
          </div>
          <div className="layerLinks">
            {routes.map(([page, name, G]) => (
              <button key={page} disabled={screen === page && target === d} onClick={() => visit(page)}>
                <G />
                {tr(name)}
              </button>
            ))}
            {target === 'talent' && (
              <button onClick={() => visit('management')}>
                <Users />
                {tr('Team Management Agent')}
              </button>
            )}
            <button
              onClick={() => {
                if (target !== d) visit('builder')
                modal('framework')
              }}
            >
              <MessageCircle />
              {tr('App framework')}
            </button>
          </div>
        </>
      </div>
    </Window>
  )
}
