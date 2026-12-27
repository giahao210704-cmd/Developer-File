import { useState } from 'react'
import { motion } from 'motion/react'
import {
  ArrowRight,
  Bot,
  ChartNoAxesCombined,
  ChevronRight,
  FileCheck2,
  FileText,
  GitBranch,
  Grid2X2,
  Layers,
  Mail,
  MessageSquare,
  Play,
  Plus,
  Presentation,
  ShieldCheck,
  Workflow,
} from 'lucide-react'
import { bindAgent, RenderWidget, setWidget } from './Canvas'
import {
  applicableMessages,
  governedAction,
  layers,
  outreachFor,
  prepareOutreach,
  reason,
  restrictedHint,
  type Insight,
  type Layer,
} from './framework'
import { tr } from './locale'
import { glyph } from './NodeGlyph'
import type { Snapshot } from './retail'
import {
  agentNames,
  displays,
  displayType,
  kinds,
  ordered,
  outreachFormats,
  roles,
  type App,
  type Message,
  type Widget,
} from './schema'
import { audit, edit, go, modal, runWorkflow, set, useStudio } from './store'
import { Field, Select, Window } from './ui'

const symbols = [Bot, ChartNoAxesCombined, Mail, Workflow]
const formats = { Email: Mail, Text: MessageSquare, PowerPoint: Presentation, PDF: FileText }
const diagram = [
  ChartNoAxesCombined,
  Layers,
  MessageSquare,
  GitBranch,
  FileText,
  Grid2X2,
  Workflow,
  FileCheck2,
  Layers,
]

export function Framework({
  app,
  data,
  runtime,
  initial,
}: {
  app: App
  data: Snapshot
  runtime: boolean
  initial: string
}) {
  const { role, selected } = useStudio()
  const [slot, choose] = useState(initial || selected)
  const [tab, open] = useState<Layer>('Intelligence')
  const [reviewer, assign] = useState(role)
  const w = app.widgets.find((widget) => widget.id === slot) ?? app.widgets[0]
  if (!w)
    return (
      <Window title="App framework">
        <p>{tr('Start with a widget')}</p>
        {!runtime && (
          <button className="btn primary" onClick={() => modal('widget')}>
            <Plus />
            {tr('Add widget')}
          </button>
        )}
      </Window>
    )
  const agent = app.agents.find((a) => a.id === w.agent)!
  const allowed = agent.permissions ?? kinds
  const display = displayType(w.kind)
  const route = outreachFor(app, w)
  const messages = applicableMessages(app, w)
  const action = app.actions?.find((a) => a.id === w.actionId)
  const orchestration = w.orchestration ?? 'Workflow'
  const update = (delta: Partial<Widget>) => {
    if (!runtime) setWidget(app, w.id, delta)
  }
  let insight: Insight | undefined
  let draft: Message | undefined
  let error = ''
  try {
    insight = reason(app, w, data, role)
    draft = prepareOutreach(app, w, insight)
  } catch (e) {
    error = e instanceof Error ? e.message : restrictedHint()
  }
  const FormatIcon =
    draft && draft.channel in formats ? formats[draft.channel as keyof typeof formats] : Mail
  const next = layers[layers.indexOf(tab) + 1]
  const steps = action ?? app
  let flow = steps.nodes
  let invalid = ''
  try {
    flow = ordered({ ...app, nodes: steps.nodes, edges: steps.edges })
  } catch (e) {
    invalid = String(e)
  }
  const governed = flow.some((n) => n.type === 'Command')
  const guide = [
    tr(orchestration),
    tr(display),
    tr(draft?.channel ?? 'Choose a communication'),
    tr(action?.name ?? 'Application workflow'),
  ]
  function addAction() {
    const base = tr('Review insight') + ' · ' + tr(w.title)
    let name = base
    for (let n = 2; app.actions?.some((a) => a.name === name); n++) name = base + ' ' + n
    const created = governedAction(name, reviewer)
    edit({
      actions: [...(app.actions ?? []), created],
      widgets: app.widgets.map((item) => (item.id === w.id ? { ...w, actionId: created.id } : item)),
    })
    audit(tr('Action created'), created.name)
  }
  return (
    <Window title="App framework" wide>
      <div className="framework">
        <div className="frameworkBar">
          <label>
            <Layers />
            <select aria-label={tr('Agent slot')} value={w.id} onChange={(e) => choose(e.target.value)}>
              {app.widgets.map((widget) => (
                <option value={widget.id} key={widget.id}>
                  {tr(widget.title)}
                </option>
              ))}
            </select>
          </label>
          <span>{tr(app.name)}</span>
          <button className="btn" aria-label={tr('Agent runtime')} title={tr('Agent runtime')} onClick={() => modal('agent-runtime:' + w.id)}>
            <Bot />
            <span>{tr('Agent runtime')}</span>
          </button>
        </div>
        <div role="group" className="frameworkTabs" aria-label={tr('Framework')}>
          {layers.map((layer, i) => {
            const Icon = symbols[i]
            return (
              <button
                key={layer}
                aria-pressed={tab === layer}
                aria-label={tr(layer)}
                onClick={() => open(layer)}
              >
                <Icon />
                <span>
                  <strong>{tr(layer)}</strong>
                  <small>{guide[i]}</small>
                </span>
              </button>
            )
          })}
        </div>
        <motion.section
          className="frameworkContent"
          key={tab + w.id}
          initial={{ opacity: 0.3, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
        >
          <div className="frameworkConfig">
            {tab === 'Intelligence' && (
              <>
                <h3>{tr('Agents')}</h3>
                <fieldset disabled={runtime}>
                  <Select
                    title="Orchestration"
                    options={['Workflow', 'Supervisor Team'] as const}
                    value={orchestration}
                    change={(orchestration) => update({ orchestration })}
                  />
                  <Select
                    title="Agent selection"
                    value={w.agent}
                    change={(id) => bindAgent(app, w, id)}
                    options={agentNames}
                  />
                </fieldset>
                <small>{tr(agent.task)}</small>
                {orchestration === 'Supervisor Team' && (
                  <div className="frameworkRoster">
                    {insight?.contributors.map((output) => (
                      <div key={output.agent}>
                        <Bot />
                        {tr(output.agent)}
                        <strong>
                          {output.value} {output.unit}
                        </strong>
                      </div>
                    ))}
                    {!insight?.contributors.length && <small>{tr('No other authorized slots')}</small>}
                  </div>
                )}
                {!runtime && (
                  <button
                    className="link"
                    onClick={() => {
                      set({ agent: w.agent })
                      go('agents')
                    }}
                  >
                    {tr('Configure agent')}
                    <ArrowRight />
                  </button>
                )}
              </>
            )}
            {tab === 'Visualization' && (
              <>
                <h3>{tr('Widgets')}</h3>
                <div className="frameworkTypes">
                  {displays.map((family, i) => {
                    const first = allowed.find((k) => displayType(k) === family)
                    const Icon = diagram[i]
                    return (
                      <button
                        key={family}
                        aria-pressed={display === family}
                        disabled={runtime || !first || !!w.table}
                        onClick={() => {
                          if (first && display !== family) update({ kind: first })
                        }}
                      >
                        <Icon />
                        {tr(family)}
                      </button>
                    )
                  })}
                </div>
                {!w.table && (
                  <fieldset disabled={runtime}>
                    <Select
                      title="Widget type"
                      value={w.kind}
                      options={allowed.filter((k) => displayType(k) === display)}
                      change={(kind) => update({ kind })}
                    />
                    <Field
                      title="Display prompt"
                      rows={2}
                      value={w.prompt}
                      change={(prompt) => update({ prompt })}
                    />
                  </fieldset>
                )}
              </>
            )}
            {tab === 'Outreach' && (
              <>
                <h3>{tr('Communications')}</h3>
                <fieldset disabled={runtime}>
                  <div className="frameworkChoice">
                    <button
                      disabled={!messages.length}
                      aria-pressed={route?.mode === 'App-defined'}
                      onClick={() => {
                        if (route?.mode !== 'App-defined')
                          update({ outreach: { mode: 'App-defined', messageId: messages[0].id } })
                      }}
                    >
                      {tr('App-defined')}
                    </button>
                    <button
                      disabled={app.suggest === false}
                      aria-pressed={route?.mode === 'Agent-generated'}
                      onClick={() => {
                        if (route?.mode !== 'Agent-generated')
                          update({ outreach: { mode: 'Agent-generated', channel: 'Email' } })
                      }}
                    >
                      {tr('Agent-generated')}
                    </button>
                  </div>
                  {route?.mode === 'Agent-generated' && (
                    <div className="frameworkChoice four">
                      {outreachFormats.map((channel) => {
                        const Icon = formats[channel]
                        return (
                          <button
                            key={channel}
                            aria-pressed={route.channel === channel}
                            onClick={() => update({ outreach: { ...route, channel } })}
                          >
                            <Icon />
                            {tr(channel)}
                          </button>
                        )
                      })}
                    </div>
                  )}
                  {route?.mode === 'App-defined' && (
                    <label className="field">
                      {tr('Template')}
                      <select
                        value={route.messageId}
                        onChange={(e) =>
                          update({ outreach: { mode: 'App-defined', messageId: e.target.value } })
                        }
                      >
                        {!messages.some((m) => m.id === route.messageId) && (
                          <option value={route.messageId} disabled>
                            {tr('Choose a communication')}
                          </option>
                        )}
                        {messages.map((m) => (
                          <option key={m.id} value={m.id}>
                            {tr(m.title)} · {m.channel}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </fieldset>
                {draft && (
                  <small>
                    {tr('Recipients')} · {draft.recipients.join(', ')}
                  </small>
                )}
                {!runtime && (
                  <button className="link" onClick={() => modal('message:new')}>
                    <Plus />
                    {tr('New communication')}
                  </button>
                )}
                <button
                  className="btn"
                  disabled={!draft}
                  onClick={() => {
                    if (draft)
                      set({
                        review: { message: draft, generated: route?.mode === 'Agent-generated' },
                        modal: 'message:review',
                      })
                  }}
                >
                  <FileCheck2 />
                  {tr('Review draft')}
                </button>
              </>
            )}
            {tab === 'Execution' && (
              <>
                <h3>{tr('Actions')}</h3>
                <fieldset disabled={runtime}>
                  <label className="field">
                    {tr('Action workflow')}
                    <select
                      value={w.actionId ?? ''}
                      onChange={(e) => update({ actionId: e.target.value || undefined })}
                    >
                      <option value="">{tr('Application workflow')}</option>
                      {app.actions?.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  {!runtime && (
                    <>
                      <Select
                        title="Reviewer for new action"
                        options={roles}
                        value={reviewer}
                        change={assign}
                      />
                      <button className="btn" onClick={addAction}>
                        <Plus />
                        {tr('Create governed action')}
                      </button>
                      <small>
                        {['Preserve', 'Navigate', 'Command', 'Refresh'].map((t) => tr(t)).join(' → ')}
                      </small>
                    </>
                  )}
                </fieldset>
                {!runtime && (
                  <button
                    className="link"
                    onClick={() => {
                      if (action)
                        edit({
                          nodes: structuredClone(action.nodes),
                          edges: structuredClone(action.edges),
                        })
                      set({ selected: '' })
                      go('actions')
                    }}
                  >
                    {tr(action ? 'Edit a copy' : 'Action Editor')} <ArrowRight />
                  </button>
                )}
                {invalid && (
                  <p role="alert" className="danger">
                    {invalid}
                  </p>
                )}
              </>
            )}
          </div>
          <div className="frameworkPreview">
            {!insight ? (
              <p className="danger" role="alert">
                {error} {restrictedHint()}
              </p>
            ) : (
              <>
                {tab === 'Intelligence' && (
                  <>
                    <div className="frameworkSource">
                      <Bot />
                      {tr(agent.name)} <small>{tr(insight.primary.source)}</small>
                    </div>
                    <div className="frameworkNumber">
                      {insight.primary.value.toLocaleString()} <small>{tr(insight.primary.unit)}</small>
                    </div>
                    <p>{insight.primary.insight}</p>
                    <div className="frameworkNext">
                      <strong>{tr('Recommended next step')}</strong>
                      <p>{insight.recommendation}</p>
                      {insight.evidence && <small>{insight.evidence}</small>}
                    </div>
                    <button className="link" onClick={() => modal('operations:agent')}>
                      <Bot /> OpenAI · GLM
                    </button>
                    <details>
                      <summary>{tr('Structured output')}</summary>
                      <pre dir="ltr">{JSON.stringify(insight, null, 2)}</pre>
                    </details>
                  </>
                )}
                {tab === 'Visualization' && (
                  <>
                    <div className="frameworkSource">
                      <ChartNoAxesCombined />
                      {tr(w.title)}
                    </div>
                    <div className="tile frameworkWidget">
                      <RenderWidget w={w} app={app} data={data} />
                    </div>
                    <small>
                      {tr(agent.name)} · {tr(insight.primary.source)}
                    </small>
                  </>
                )}
                {tab === 'Outreach' && draft && (
                  <>
                    <div className="frameworkSource">
                      <FormatIcon />
                      {tr(draft.title)}
                    </div>
                    <p className="frameworkBody">{draft.content}</p>
                  </>
                )}
                {tab === 'Execution' && (
                  <div className="frameworkChain">
                    {flow.map((n) => {
                      const Icon = glyph[n.type]
                      return (
                        <div key={n.id}>
                          <Icon />
                          <strong>{tr(n.type)}</strong>
                          <small>
                            {tr(
                              n.type === 'Approval'
                                ? n.role
                                : n.type === 'Command'
                                  ? n.command
                                  : n.type === 'Navigate'
                                    ? (n.destination ?? 'Widget')
                                    : n.title,
                            )}
                          </small>
                        </div>
                      )
                    })}
                  </div>
                )}
                {error && (tab === 'Outreach' || (tab === 'Execution' && governed)) && (
                  <p role="alert" className="danger">
                    {error}
                  </p>
                )}
              </>
            )}
          </div>
        </motion.section>
        <div className="frameworkFooter">
          <small>
            <ShieldCheck />
            {tr(role)} · {tr('Local simulation')}
          </small>
          {next ? (
            <button className="btn primary" onClick={() => open(next)}>
              {tr(next)} <ChevronRight />
            </button>
          ) : (
            <button
              className="btn primary"
              disabled={!insight || !!invalid || (governed && !draft)}
              onClick={() => runWorkflow(false, app, action?.id, w.id)}
            >
              <Play />
              {tr('Run action')}
            </button>
          )}
        </div>
      </div>
    </Window>
  )
}
