import { deliveryFile, outreachFor } from './framework'
import { PageFrame } from './PageFrame'
import { glyph } from './NodeGlyph'
import { documentText } from './Layers'
import { tr } from './locale'
import { useState, createElement } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Bell,
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  Columns2,
  Columns3,
  Download,
  FileText,
  GitBranch,
  History,
  Mail,
  MessageSquare,
  PanelLeft,
  Play,
  Plus,
  Presentation,
  Send,
  Settings2,
  SlidersHorizontal,
  Trash2,
  Workflow,
  Zap,
} from 'lucide-react'
import { motion } from 'motion/react'
import {
  channels,
  displayType,
  displays,
  saveFile,
  type Channel,
  type Message,
  type App,
  type Widget,
  newMessage,
  roles,
  sources,
  stamp,
  kinds,
  agentNames,
  bindings,
  makeWidget,
} from './schema'
import { modal, useStudio, edit, set, go, runWorkflow, notify, audit, decide } from './store'
import { Field, Select, Icon, Window, Options, Toggle, TabBar, Empty } from './ui'
import { priorities, summary, metric, type Snapshot } from './retail'
import { BindingEditor } from './Sources'
import { describeTable } from './source'
import { setWidget, agentMime, bindAgent } from './Canvas'
import { exportDocument } from '../src/studio/runtime'

export function Inspector({ app }: { app: App }) {
  const selected = useStudio((s) => s.selected)
  const widget = app.widgets.find((w) => w.id === selected)
  const allowed = app.agents.find((a) => a.id === widget?.agent)?.permissions ?? kinds
  const [advanced, expand] = useState(false)
  const update = (delta: Partial<Widget>) => {
    if (widget) setWidget(app, widget.id, delta)
  }
  return (
    <div className="surface inspector">
      <div className="panelTitle">
        <SlidersHorizontal />
        <h3>{tr(widget ? 'Widget Settings' : 'App Settings')}</h3>
        <Icon
          name="Application settings"
          i={Settings2}
          on={() => {
            set({ selected: '' })
            expand(!advanced)
          }}
        />
      </div>
      <TabBar
        options={['Application', 'Widget']}
        value={widget ? 'Widget' : 'Application'}
        change={(v) => {
          if (v === 'Widget' && !app.widgets.length) {
            modal('widget')
            return
          }
          set({ selected: v === 'Widget' ? app.widgets[0].id : '' })
        }}
      />
      <PageFrame
        label="Properties"
        items=".fields > :not(.identity),.fields > .identity > *"
        key={widget?.id || 'app'}
      >
        <motion.div
          className="stack fields"
          initial={{ opacity: 0.5, x: 6 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.22 }}
        >
          {widget ? (
            <>
              <label className="field">
                Selected widget
                <select value={widget.id} onChange={(e) => set({ selected: e.target.value })}>
                  {app.widgets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {tr(w.title)}
                    </option>
                  ))}
                </select>
              </label>
              <Field title="Widget name" value={widget.title} change={(title) => update({ title })} />
              {widget.table ? (
                <>
                  <BindingEditor value={widget.table} change={(table) => update({ table })} />
                  <button className="btn" onClick={() => modal('sources')}>
                    Change source
                  </button>
                </>
              ) : (
                <>
                  <Select
                    title="Display type"
                    value={displayType(widget.kind)}
                    options={displays.filter((f) => allowed.some((kind) => displayType(kind) === f))}
                    change={(v) => update({ kind: allowed.find((k) => displayType(k) === v)! })}
                  />
                  <Select
                    title="Widget type"
                    value={widget.kind}
                    options={allowed}
                    change={(kind) => update({ kind })}
                  />
                  {!allowed.includes(widget.kind) && (
                    <small className="danger">
                      Choose a permitted widget or edit widget permissions.
                    </small>
                  )}
                </>
              )}
              <h3>Agent slot</h3>
              <Select
                title="Agent selection"
                value={widget.agent}
                options={agentNames}
                change={(agent) => bindAgent(app, widget, agent)}
              />
              <button
                className="link"
                onClick={() => {
                  set({ agent: widget.agent })
                  go('agents')
                }}
              >
                Configure agent <ArrowUpRight />
              </button>
              {!widget.table && (
                <>
                  <Field
                    title="Display prompt"
                    value={widget.prompt}
                    change={(prompt) => update({ prompt })}
                    rows={3}
                  />
                  <Select
                    title="Data binding"
                    value={widget.binding}
                    options={bindings}
                    change={(binding) => update({ binding })}
                  />
                </>
              )}
              <label className="field">
                Action workflow
                <select
                  value={widget.actionId || ''}
                  onChange={(e) => update({ actionId: e.target.value || undefined })}
                >
                  <option value="">Default workflow</option>
                  {app.actions?.map((a) => (
                    <option key={a.id} value={a.id}>
                      {tr(a.name)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Width · {widget.span} / 12
                <input
                  type="range"
                  min="3"
                  max="12"
                  value={widget.span}
                  onChange={(e) => update({ span: Number(e.target.value) })}
                />
              </label>
              <label className="field">
                Height · {widget.height} px
                <input
                  type="range"
                  min="200"
                  max="500"
                  value={widget.height}
                  onChange={(e) => update({ height: Number(e.target.value) })}
                />
              </label>
              <button
                className="danger"
                onClick={() => {
                  edit({ widgets: app.widgets.filter((w) => w.id !== widget.id) })
                  set({ selected: '' })
                }}
              >
                <Trash2 />
                Remove widget
              </button>
            </>
          ) : (
            <>
              <div className="stack identity">
                <Field title="Application name" value={app.name} change={(name) => edit({ name })} />
                <Field
                  title="Subtitle"
                  value={app.subtitle ?? ''}
                  change={(subtitle) => edit({ subtitle })}
                />
                <Field
                  title="Application code"
                  value={app.code}
                  change={(code) => edit({ code: code.toUpperCase().replace(/ /g, '_') })}
                />
                <Field
                  title="Description"
                  value={app.description}
                  change={(description) => edit({ description })}
                  rows={4}
                />
              </div>
              <hr />
              <div className="layoutTop">
                <div className="subhead">{tr('Layout')}</div>
                <div className="grid3 layouts">
                  {[PanelLeft, Columns2, Columns3].map((I, i) => (
                    <button
                      key={i}
                      className="option"
                      aria-pressed={app.columns === i + 1}
                      onClick={() => edit({ columns: i + 1 })}
                    >
                      <I />
                      {i + 1} {tr('col')}
                    </button>
                  ))}
                </div>
              </div>
              <Toggle
                title="Executive summary"
                value={app.summary}
                change={(summary) => edit({ summary })}
              />
              <hr />
              <details className="slotPicker">
                <summary>{tr('Agent slots')}</summary>
                <small>
                  Drag an agent onto a tile to replace its worker, or click to create a new slot.
                </small>
                <div className="chips">
                  {app.agents.map((a) => (
                    <button
                      key={a.id}
                      draggable
                      disabled={a.permissions?.length === 0}
                      aria-label={'Add slot · ' + a.name}
                      onDragStart={(e) => e.dataTransfer.setData(agentMime, a.id)}
                      onClick={() => {
                        const w = makeWidget(a.id, a.permissions?.[0] ?? 'KPI Card', a.name)
                        edit({ widgets: [...app.widgets, w] })
                        set({ selected: w.id })
                      }}
                    >
                      {tr(a.name)}
                    </button>
                  ))}
                </div>
              </details>
              <Toggle
                title="Ask Oracle"
                value={app.askEnabled !== false}
                change={(askEnabled) => edit({ askEnabled })}
              />
              {app.askEnabled !== false && (
                <Field
                  title="Ask Oracle prompt"
                  value={app.askPrompt ?? 'Ask Oracle'}
                  change={(askPrompt) => edit({ askPrompt })}
                />
              )}
              {app.summary && (
                <>
                  <Select
                    title="Summary focus"
                    value={app.summaryFocus ?? 'Priority'}
                    options={['Priority', 'Risk', 'Opportunity'] as const}
                    change={(summaryFocus) => edit({ summaryFocus })}
                  />
                  <Field
                    title="Summary prompt"
                    value={app.summaryPrompt ?? ''}
                    rows={2}
                    change={(summaryPrompt) => edit({ summaryPrompt })}
                  />
                </>
              )}
              <Toggle
                title="Agent-generated communications"
                value={app.suggest !== false}
                change={(suggest) => edit({ suggest })}
              />
              <button className="link" onClick={() => modal('templates')}>
                {tr('Template Editor')} <ArrowUpRight />
              </button>
              <Select
                title="Data source"
                options={sources}
                value={app.source}
                change={(source) => edit({ source })}
              />
              <label className="field">
                {tr('Refresh interval')}
                <select value={app.refresh} onChange={(e) => edit({ refresh: Number(e.target.value) })}>
                  {[0, 1, 5, 15, 30, 60].map((n) => (
                    <option value={n} key={n}>
                      {n ? n + ' ' + tr('min') : tr('Manual')}
                    </option>
                  ))}
                </select>
              </label>
              <button className="row" aria-expanded={advanced} onClick={() => expand(!advanced)}>
                {tr('Access permissions')} <ChevronDown />
              </button>
              {advanced ? (
                <Options
                  title="Workspace roles"
                  options={roles}
                  values={app.roles}
                  change={(roles) => edit({ roles })}
                />
              ) : (
                <small>{app.roles.join(' · ') || 'Choose a role'}</small>
              )}
            </>
          )}
        </motion.div>
      </PageFrame>
    </div>
  )
}
const channelIcons = {
  Email: Mail,
  PowerPoint: Presentation,
  PDF: FileText,
  SMS: MessageSquare,
  Text: MessageSquare,
  'In-App Notification': Bell,
  'Microsoft Teams': MessageSquare,
  Slack: MessageSquare,
  'Zalo OA': MessageSquare,
  Webhook: GitBranch,
  'Agent-to-Agent': Send,
}
export function Middle({
  app,
  data,
  runtime = false,
  outreach = true,
}: {
  app: App
  data: Snapshot
  runtime?: boolean
  outreach?: boolean
}) {
  const guided = useStudio((s) => s.guided)
  const [expanded, expandActions] = useState(!guided || runtime)
  const approvals = useStudio((s) => s.approvals)
  const logs = useStudio((s) => s.logs)
  const tasks = priorities(app, data)
  const run = useStudio((s) => s.lastRun)
  const version = useStudio((s) => (s.live ? s.projects.find((p) => p.draft.id === app.id)?.version : 0))
  const done = (key: string) => approvals.includes([app.id, version, app.source, key].join('|'))
  return (
    <div className={'surface middle ' + (runtime ? 'auto' : '')}>
      <PanelContents runtime={runtime}>
        {runtime && (
          <>
            <div className="panelTitle priorityHeading">
              <Zap />
              <h3>{tr('Priority Actions')}</h3>
              <span className="counter">{tasks.filter((t) => !done(t.binding)).length}</span>
            </div>
            <div className="groupList">
              {tasks.length ? (
                tasks.map((t) => (
                  <button
                    className="task"
                    data-block="actions"
                    key={t.binding}
                    onClick={() => modal('priority:' + t.binding)}
                  >
                    <span
                      className={
                        'badge ' +
                        (done(t.binding) ? 'success' : t.level === 'Critical' ? 'danger' : 'warning')
                      }
                    >
                      {done(t.binding) ? (
                        <>
                          <Check />
                          Approved
                        </>
                      ) : (
                        tr(t.level)
                      )}
                    </span>
                    <strong>{tr(t.title)}</strong>
                    <p>{t.detail}</p>
                    <span className="link">
                      {tr(done(t.binding) ? 'View decision' : 'Review')}
                      <ArrowRight />
                    </span>
                  </button>
                ))
              ) : (
                <Empty>No actions pending.</Empty>
              )}
            </div>
          </>
        )}
        {outreach && (
          <>
            <div className="panelTitle communicationHeading">
              <Send />
              <h3>{tr('Communications')}</h3>
              {!runtime && <Icon name="New communication" i={Plus} on={() => modal('message:new')} />}
            </div>
            <div className="groupList">
              {runtime &&
                app.suggest !== false &&
                tasks
                  .filter((t) => !done(t.binding))
                  .slice(0, 1)
                  .map((t) => (
                    <button
                      className="lineItem"
                      data-block="communications"
                      key={t.binding}
                      onClick={() => modal('message:suggest-' + t.binding)}
                    >
                      <span className="glyph Email">
                        <Mail />
                      </span>
                      <span>
                        <strong>{tr(t.title)} · follow-up</strong>
                        <small>{tr('Agent generated · Email')}</small>
                      </span>
                      <ChevronRight />
                    </button>
                  ))}
              {app.comms.map((c) => {
                const I = channelIcons[c.channel]
                return (
                  <button
                    key={c.id}
                    className="lineItem"
                    data-block="communications"
                    onClick={() => modal('message:' + c.id)}
                  >
                    <span className={'glyph ' + c.channel.split(' ')[0]}>
                      <I />
                    </span>
                    <span>
                      <strong>{tr(c.title || 'Untitled')}</strong>
                      <small>
                        {c.channel} · {c.recipients[0] || 'No recipient'}
                      </small>
                    </span>
                    <ChevronRight />
                  </button>
                )
              })}
              {!app.comms.length &&
                !(runtime && app.suggest !== false && tasks.some((t) => !done(t.binding))) && (
                  <Empty>{tr('No communications.')}</Empty>
                )}
              {!runtime && (
                <button className="dashed" onClick={() => modal('message:new')}>
                  <Plus />
                  {tr('Add communication')}
                </button>
              )}
              {!runtime && (
                <button className="link" onClick={() => modal('templates')}>
                  {tr('Template Editor')} <ArrowUpRight />
                </button>
              )}
            </div>
          </>
        )}
        <div className="panelTitle">
          <Workflow />
          {guided && !runtime ? (
            <h3>
              <button
                className="actionToggle"
                aria-expanded={expanded}
                onClick={() => expandActions(!expanded)}
              >
                {tr('Actions')}
                <ChevronRight />
              </button>
            </h3>
          ) : (
            <h3>{tr('Actions')}</h3>
          )}
          {!runtime && (
            <Icon
              name="Add workflow node"
              i={Plus}
              on={() => {
                go('actions')
                modal('node')
              }}
            />
          )}
        </div>
        {expanded && (
          <div className="groupList">
            {!runtime &&
              app.nodes.map((n, i) => (
                <button
                  key={n.id}
                  className="stepItem"
                  data-block="actions"
                  onClick={() => {
                    set({ selected: n.id })
                    go('actions')
                  }}
                >
                  <span className={'glyph ' + n.type.split(' ')[0]}>{createElement(glyph[n.type])}</span>
                  <span>
                    <strong>{tr(n.title)}</strong>
                    <small>{tr(n.type)}</small>
                  </span>
                  {i < app.nodes.length - 1 && <i />}
                  <ChevronRight />
                </button>
              ))}
            <button className="btn" onClick={() => (runtime ? runWorkflow(false, app) : go('actions'))}>
              {runtime ? <Play /> : <Workflow />}
              {tr(runtime ? 'Run workflow' : 'Edit workflow')}
            </button>
            {app.actions?.map((a) => (
              <button className="record" key={a.id} onClick={() => runWorkflow(false, app, a.id)}>
                <Play />
                {tr(a.name)}
              </button>
            ))}
            <button className="row muted" onClick={() => modal('history')}>
              <History />
              {tr('Execution history')} <span>{logs.filter((l) => l.appId === app.id).length}</span>
            </button>
            {run?.appId === app.id && (
              <button className="link" onClick={() => modal('run')}>
                Last run · {run.status}
              </button>
            )}
          </div>
        )}
      </PanelContents>
    </div>
  )
}

export function Communication({
  app,
  data,
  id,
  runtime,
}: {
  app: App
  data: Snapshot
  id: string
  runtime: boolean
}) {
  const review = useStudio((s) => (id === 'review' ? s.review : undefined))
  const reply = useStudio((s) => (id === 'answer' ? s.replyDraft : undefined))
  const original = app.comms.find((c) => c.id === id)
  const suggested = priorities(app, data).find((t) => id === 'suggest-' + t.binding)
  const channel = channels.find((k) => id === 'new-' + k) ?? 'Email'
  const [c, draft] = useState<Message>(
    review?.message ??
      ((reply
        ? {
            ...newMessage('Email', 'Ask Oracle · Follow-up', ''),
            instructions: 'Share this response with the designated reviewer.',
            content: reply,
          }
        : original) ||
        (suggested
          ? {
              ...newMessage('Email', suggested.title + ' · follow-up'),
              instructions: 'Send a brief summary of the exception and request a review.',
              content: suggested.detail + ' Please review and confirm next steps.',
            }
          : newMessage(channel as Channel, tr('New communication')))),
  )
  const [body, write] = useState(c.content)
  const [error, fail] = useState(''),
    [busy, wait] = useState(false)
  const update = (p: Partial<Message>) => {
    draft({ ...c, ...p })
    if (!review) write('')
    fail('')
  }
  const templates = app.documents?.filter((doc) => doc.published && doc.type === c.channel) ?? []
  const template = templates.find((d) => d.id === c.template)
  const generate = () => {
    if (review) return review.message.content
    if (template) {
      const text = documentText(template, app, data, c.applicable)
      return [
        template.subject ? template.name : '',
        template.recipients ? c.recipients.join(', ') : '',
        text,
      ]
        .filter(Boolean)
        .join('\n')
    }
    if (c.applicable?.length) {
      return (
        [
          ...new Set(
            c.applicable
              .map((id) => app.agents.find((a) => a.id === id))
              .flatMap((a) =>
                a
                  ? app.widgets
                      .filter((w) => w.agent === a.id && !w.table)
                      .map((w) => metric(data, w.binding).insight)
                  : [],
              ),
          ),
        ].join('\n') || tr('No matches')
      )
    }
    if (reply) return reply
    if (suggested)
      return (
        suggested.detail + ' Please review ' + suggested.title.toLowerCase() + ' and confirm next steps.'
      )
    const content = [
      ...new Set([
        summary(app, data),
        ...Array.from(
          new Set(
            app.widgets.map((w) => (w.table ? describeTable(w.table) : metric(data, w.binding).insight)),
          ),
        ),
        ...priorities(app, data).map((p) => p.title),
      ]),
    ]
    const brief = c.channel === 'Text' || c.channel === 'SMS' || /brief|short|ngắn/i.test(c.instructions)
    return (
      (c.channel === 'Email' ? 'Hello ' + c.recipients.join(', ') + ',\n\n' : '') +
      (brief ? content.slice(0, 2) : content).join(
        /bullet|list/i.test(c.instructions) && c.channel !== 'PowerPoint' ? '\n• ' : '\n\n',
      )
    )
  }
  function valid() {
    if (!c.title.trim() || !c.instructions.trim() || !c.recipients.some((r) => r.trim())) {
      fail('Fill in the name, recipient and instructions.')
      return false
    }
    return true
  }
  async function deliver() {
    if (!valid()) return
    wait(true)
    try {
      if (c.channel === 'PDF' || c.channel === 'PowerPoint')
        await exportDocument(
          {
            id: c.id,
            name: c.title,
            format: c.channel,
            recipient: c.recipients.join(', '),
            instruction: c.instructions,
          },
          body,
        )
      audit(
        c.channel +
          ' · ' +
          (c.channel === 'PDF' || c.channel === 'PowerPoint' ? 'Exported' : 'Simulated'),
        c.title + ' → ' + c.recipients.join(', '),
      )
      modal()
      notify(
        c.channel === 'PDF' || c.channel === 'PowerPoint'
          ? 'File exported'
          : 'Simulated delivery · nothing sent externally',
      )
    } catch {
      fail('Export failed. Retry with a shorter report.')
    } finally {
      wait(false)
    }
  }
  return (
    <Window title={runtime ? c.title : 'Communication'} wide>
      {!runtime && <div className="commInspector" />}
      <small>
        {review?.generated || suggested || reply
          ? tr('Agent-generated suggestion · Review before delivery')
          : tr('App-defined communication')}
      </small>
      <div className="grid2">
        <Field title="Name" value={c.title} change={(title) => update({ title })} />
        {review ? (
          <label className="field">
            {tr('Channel')}
            <input readOnly value={c.channel} />
          </label>
        ) : (
          <Select
            title="Channel"
            value={c.channel}
            options={channels}
            change={(channel) => update({ channel, template: undefined })}
          />
        )}
      </div>
      {!runtime && (
        <>
          <Field
            title="Description"
            rows={2}
            value={c.description || ''}
            change={(description) => update({ description: description.slice(0, 1000) })}
          />
          <details className="applicable">
            <summary>
              {tr('Applicable agents')} · {c.applicable?.length || tr('All')}
            </summary>
            <Options
              title="Agent slots"
              options={[...new Set(app.widgets.map((w) => w.agent))]}
              values={c.applicable || []}
              change={(applicable) => update({ applicable })}
            />
          </details>
          <label className="field">
            {tr('Document Template')}
            <select
              value={c.template || ''}
              onChange={(e) => update({ template: e.target.value || undefined })}
            >
              <option value="">{tr('Select a template')}</option>
              {templates.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      <Field
        title="Recipients · comma separated"
        placeholder="CEO, CFO"
        value={c.recipients.join(',')}
        change={(s) => update({ recipients: s.split(',') })}
      />
      {!review && (
        <>
          <Field
            title="Generation instructions"
            value={c.instructions}
            rows={2}
            change={(instructions) => update({ instructions })}
          />
          <button
            className="btn"
            onClick={() => {
              if (valid()) write(generate())
            }}
          >
            {tr('Generate draft · simulated')}
          </button>
        </>
      )}
      {body &&
        (template?.sections.some((s) => !s.editable) ? (
          <pre>{body}</pre>
        ) : (
          <Field title="Review content" value={body} rows={6} change={write} />
        ))}
      {error && (
        <p className="danger" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        {original && !runtime && (
          <Icon
            name="Delete communication"
            i={Trash2}
            on={() => {
              edit({
                comms: app.comms.filter((m) => m.id !== id),
                widgets: app.widgets.map((w) =>
                  w.outreach?.mode === 'App-defined' && w.outreach.messageId === id
                    ? { ...w, outreach: undefined }
                    : w,
                ),
              })
              modal()
            }}
          />
        )}
        {body && (c.channel === 'Email' || c.channel === 'Text') && (
          <button
            className="btn"
            onClick={() => {
              if (!valid()) return
              const file = deliveryFile(c, body)
              saveFile(file.name, file.payload, file.mime)
              audit(c.channel + ' · ' + tr('Export'), c.title)
            }}
          >
            <Download />
            {tr('Export')} {c.channel === 'Email' ? '.eml' : '.txt'}
          </button>
        )}
        {body && (
          <button disabled={busy} className="btn" onClick={deliver}>
            {['PowerPoint', 'PDF'].includes(c.channel) ? (
              <>
                <Download />
                {tr('Export')} {c.channel}
              </>
            ) : (
              <>
                <Send />
                {tr('Simulate delivery')}
              </>
            )}
          </button>
        )}
        {!runtime && (
          <button
            className="btn primary"
            onClick={() => {
              if (!valid()) return
              const saved = {
                ...c,
                recipients: c.recipients.map((s) => s.trim()).filter(Boolean),
                content: body,
              }
              edit({
                comms: original
                  ? app.comms.map((m) => (m.id === id ? saved : m))
                  : app.comms.concat(saved),
              })
              modal()
              notify('Communication saved')
            }}
          >
            {tr('Save template')}
          </button>
        )}
      </div>
    </Window>
  )
}
export function Review({ app, data, binding }: { app: App; data: Snapshot; binding: string }) {
  const task = priorities(app, data).find((p) => p.binding === binding)
  const { approvals, role, projects, live } = useStudio()
  const token = [
    app.id,
    live ? projects.find((p) => p.draft.id === app.id)?.version : 0,
    app.source,
    binding,
  ].join('|')
  const approved = approvals.includes(token)
  const allowed = app.roles.includes(role)
  return (
    <Window title={task?.title || 'Review request'}>
      <p>{task?.detail || summary(app, data)}</p>
      <small>Simulated decision · {role} · No changes to Oracle Fusion.</small>
      {approved ? (
        <motion.div
          className="success row"
          initial={{ scale: 0.92 }}
          animate={{ scale: 1 }}
          transition={{ duration: 0.3 }}
        >
          <Check />
          Approval recorded
        </motion.div>
      ) : (
        <div className="actions">
          <button
            className="btn"
            onClick={() => {
              audit('Deferred', task?.title || binding)
              modal()
              notify('Decision deferred')
            }}
          >
            Defer
          </button>
          <button
            className="btn primary"
            disabled={!allowed}
            onClick={() => {
              set({ approvals: [...approvals, token] })
              audit('Approved', task?.title || binding)
            }}
          >
            {tr('Approve')}
          </button>
        </div>
      )}
      {binding === 'Inventory' && (
        <button className="btn" onClick={() => runWorkflow(false, app)}>
          <Workflow />
          Simulate related workflow
        </button>
      )}
    </Window>
  )
}
export function HistoryPanel({ app, notifications = false }: { app: App; notifications?: boolean }) {
  const logs = useStudio((s) => s.logs).filter((l) => l.appId === app.id)
  return (
    <Window title={notifications ? 'Notification center' : 'Execution history'}>
      {logs.length ? (
        logs.map((l, i) => (
          <div className="event" key={i}>
            <strong>{l.title}</strong>
            <small>{stamp(l.time)} ICT</small>
            <p>{l.detail}</p>
          </div>
        ))
      ) : (
        <Empty>
          <Bell />
          No activity in this workspace yet.
        </Empty>
      )}
    </Window>
  )
}
export function RunPanel() {
  const { lastRun: run, role, active } = useStudio()
  if (!run) return null
  const current = run.flow[run.index]
  return (
    <Window title="Workflow simulation">
      <div className="row">
        <span className="muted">{run.app.name}</span>
        <span
          className={
            'badge ' +
            (run.status === 'Completed' ? 'success' : run.status === 'Failed' ? 'danger' : 'warning')
          }
        >
          {run.status}
        </span>
      </div>
      <div className="stageList">
        {run.flow.map((n, i) => (
          <div
            className={'stage ' + (run.index === i && run.status === 'Running' ? 'running' : '')}
            key={n.id}
          >
            {i < run.index ? <Check /> : <Clock3 />}
            {tr(n.title)}
          </div>
        ))}
      </div>
      <div className="logs">
        {run.logs.map((s, i) => (
          <div key={i}>{s}</div>
        ))}
      </div>
      {run.status === 'Approval' && run.appId === active && (
        <>
          {run.pending && (
            <div className="frameworkNext">
              <strong>
                {tr(run.pending.title)} · {tr(run.pending.channel)}
              </strong>
              <p>
                {tr('Recipients')} · {run.pending.recipients.join(', ')}
              </p>
              <p>{run.preserved?.recommendation}</p>
            </div>
          )}
          <div className="decisionCard">
            <strong>{tr(current.title)}</strong>
            <dl>
              <dt>{tr('Scope')}</dt>
              <dd>{tr(run.scope ?? run.source)}</dd>
              <dt>{tr('Quantity')}</dt>
              <dd>{run.pending ? run.pending.recipients.length + ' ' + tr('Recipients') : run.value}</dd>
              <dt>{tr('Approver')}</dt>
              <dd>{current.role}</dd>
            </dl>
          </div>
          <Select
            title="Reviewer role · simulation"
            options={roles}
            value={role}
            change={(role) => set({ role })}
          />
          <div className="actions">
            <button className="btn" disabled={role !== current.role} onClick={() => decide(false)}>
              {tr('Reject')}
            </button>
            <button
              className="btn primary"
              disabled={role !== current.role}
              onClick={() => decide(true)}
            >
              {tr('Approve & continue')}
            </button>
          </div>
        </>
      )}
      {run.status === 'Approval' && run.appId !== active && (
        <p>
          {tr('Open')} {run.app.name} to finish this review.
        </p>
      )}
      {run.status === 'Completed' && run.appId === active && run.draft && (
        <button
          className="btn primary"
          onClick={() => {
            const slot = run.app.widgets.find((w) => w.id === run.widgetId)
            if (slot && run.draft)
              set({
                review: {
                  message: run.draft,
                  generated: outreachFor(run.app, slot)?.mode === 'Agent-generated',
                },
                modal: 'message:review',
              })
          }}
        >
          <FileText />
          {tr('Review draft')}
        </button>
      )}
      <small>{tr('Local simulation · No external actions are authorized.')}</small>
    </Window>
  )
}

function PanelContents({ runtime, children }: { runtime: boolean; children: React.ReactNode }) {
  return runtime ? (
    <>{children}</>
  ) : (
    <PageFrame label="Communications" items=".panelTitle,.groupList > *">
      {children}
    </PageFrame>
  )
}
