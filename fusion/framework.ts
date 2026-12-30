import { areas, localName, displayTotal, layerValue, unitLabel } from './areaData'
import { phrase, tr } from './locale'
import { evaluate, evaluateInput, type Snapshot } from './retail'
import {
  type Action,
  type App,
  type Message,
  type Output,
  type Role,
  type Step,
  type Widget,
  makeNode,
  newMessage,
  outreachFormats,
  uid,
} from './schema'

export const layers = ['Intelligence', 'Visualization', 'Outreach', 'Execution'] as const
export type Layer = (typeof layers)[number]

export type Insight = {
  primary: Output
  contributors: Output[]
  recommendation: string
  evidence?: string
  widget: string
  revision?: string
}

function readSlot(app: App, widget: Widget, data: Snapshot, role: Role) {
  const agent = app.agents.find((a) => a.id === widget.agent)
  if (
    !agent ||
    !app.roles.includes(role) ||
    (agent.permissions && !agent.permissions.includes(widget.kind))
  )
    throw Error(tr('Access restricted'))
  if (widget.layerId) {
    const facts = data.business
    const area = app.business && areas(app.business).find((a) => a.id === widget.layerId)
    const value = facts && layerValue(facts.layers, widget.layerId, facts.records, facts.buffer)
    if (
      !area ||
      !agent.roles.includes(role) ||
      area.agent !== agent.id ||
      !facts ||
      facts.domain !== app.business ||
      !value ||
      !agent.tools.includes('Read retail snapshot')
    )
      throw Error(tr('Access restricted'))
    return {
      agent: agent.id,
      metric: widget.binding,
      value: value.total,
      unit: unitLabel(value) || tr('Records'),
      source: facts.source,
      insight: [
        facts.source,
        localName(area.metric),
        displayTotal(value),
        ...value.series
          .filter((p) => p.recordId === facts.record.id)
          .map((p) => facts.record.id + ' · ' + p.value),
        value.sample ? phrase('Illustrative', 'Minh họa', 'サンプル', 'توضيحي') : '',
      ]
        .filter(Boolean)
        .join(' · '),
      risk:
        ['ap', 'risk', 'inventory', 'talent', 'customer', 'quality', 'maintenance'].includes(area.id) &&
        value.total > 0,
    }
  }
  return widget.table
    ? evaluateInput(app, { agent: agent.id, inputWidget: widget.id }, data, role, widget.prompt)
    : evaluate(agent, data, role, widget.prompt, widget.binding)
}

// A supervisor may consult the other authorized slots of this application only.
export function reason(app: App, widget: Widget, data: Snapshot, role: Role): Insight {
  const primary = readSlot(app, widget, data, role)
  const contributors: Output[] = []
  if (widget.orchestration === 'Supervisor Team') {
    const seen = new Set([widget.agent])
    for (const other of app.widgets) {
      if (seen.has(other.agent)) continue
      const agent = app.agents.find((a) => a.id === other.agent)
      if (
        !agent?.roles.includes(role) ||
        !agent.tools.includes(other.table ? 'Read bound table' : 'Read retail snapshot') ||
        (agent.permissions && !agent.permissions.includes(other.kind))
      )
        continue
      contributors.push(readSlot(app, other, data, role))
      seen.add(other.agent)
    }
  }
  const focus = [primary, ...contributors].find((o) => o.risk)
  const recommendation = focus
    ? tr(
        {
          Inventory: 'Review replenishment with the supply team',
          Operations: 'Review delayed orders',
          Workforce: 'Review weekend staffing',
          Financial: 'Review the budget variance',
          Sales: 'Review stalled opportunities',
          Service: 'Review open service cases',
          'Data Table': 'Verify source records',
        }[focus.metric],
      )
    : tr(widget.table ? 'Verify source records' : 'Monitor at the next refresh')
  const evidence = focus && focus !== primary ? focus.insight : undefined
  return { primary, contributors, recommendation, evidence, widget: widget.id, revision: data.revision }
}

export function applicableMessages(app: App, w: Widget) {
  return app.comms.filter(
    (m) =>
      outreachFormats.some((f) => f === m.channel) &&
      (!m.applicable?.length || m.applicable.includes(w.agent)),
  )
}
export function outreachFor(app: App, w: Widget): Widget['outreach'] {
  const first = applicableMessages(app, w)[0]
  if (app.suggest === false && w.outreach?.mode !== 'App-defined')
    return first ? { mode: 'App-defined', messageId: first.id } : undefined
  return w.outreach ?? { mode: 'Agent-generated', channel: 'Email' }
}
export function prepareOutreach(
  app: App,
  w: Widget,
  result: Insight,
  command?: Step['command'],
): Message {
  const config = outreachFor(app, w)
  const defined =
    config?.mode === 'App-defined'
      ? applicableMessages(app, w).find((c) => c.id === config.messageId)
      : undefined
  if (!config || (config.mode === 'App-defined' && !defined)) throw Error(tr('Choose a communication'))
  const message =
    defined ??
    newMessage(
      config.mode === 'Agent-generated' ? config.channel : 'Email',
      tr(w.title) + ' · ' + tr(command ?? 'Follow-up'),
    )
  const doc =
    message.template &&
    app.documents?.find((d) => d.id === message.template && d.published && d.type === message.channel)
  if (message.template && !doc) throw Error(tr('Choose a published template'))
  const brief = message.channel === 'Text' || /short|brief|ngắn/i.test(message.instructions)
  const pieces = [
    result.primary.insight,
    ...(brief ? (result.evidence ? [result.evidence] : []) : result.contributors.map((r) => r.insight)),
    result.recommendation,
  ]
  const context = pieces.join(message.channel === 'Text' ? ' ' : '\n')
  const content = doc
    ? doc.sections
        .map((s) => {
          const text = s.static || !s.fill ? s.content : [s.content, context].filter(Boolean).join('\n')
          return s.presentation ? '• ' + text : text
        })
        .join('\n\n')
    : [message.content, command && tr(command), context].filter(Boolean).join('\n\n')
  return { ...message, content }
}

export function governedAction(name: string, role: Role): Action {
  const types: Step['type'][] = ['Trigger', 'Preserve', 'Navigate', 'Approval', 'Command', 'Refresh']
  const nodes = types.map((type, i) => {
    const node = makeNode(type, i)
    if (type === 'Trigger') node.title = 'Review insight'
    if (type === 'Approval') node.title = 'Approve draft'
    return { ...node, role }
  })
  return {
    id: uid(),
    name,
    nodes,
    edges: nodes.slice(1).map((node, i) => ({ id: uid(), source: nodes[i].id, target: node.id })),
  }
}

export function deliveryFile(message: Message, body: string) {
  const clean = (v: string) => v.replace(/[\r\n\0]/g, ' ').trim()
  const title = clean(message.title).replace(/[/\\:*?"<>|]/g, '-')
  if (message.channel === 'Text')
    return { name: title + '.txt', mime: 'text/plain;charset=utf-8', payload: body }
  const encode = (s: string) =>
    btoa(Array.from(new TextEncoder().encode(s), (n) => String.fromCharCode(n)).join(''))
  // Fold UTF-8 subjects without splitting a code point, and leave role aliases for the reviewer.
  const subject = Array.from(clean(message.title))
    .reduce<string[]>((parts, char, i) => {
      if (i % 10 === 0) parts.push('')
      parts[parts.length - 1] += char
      return parts
    }, [])
    .map((part) => '=?UTF-8?B?' + encode(part) + '?=')
    .join('\r\n ')
  const addresses = message.recipients
    .map(clean)
    .filter((a) => /^[^@\s<>:,;]+@[^@\s<>:,;]+\.[a-z]{2,}$/i.test(a))
  const payload = [
    'X-Unsent: 1',
    'To: ' + addresses.join(', '),
    'Subject: ' + subject,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    encode(body)
      .match(/.{1,76}/g)
      ?.join('\r\n') ?? '',
    '',
  ].join('\r\n')
  return { name: title + '.eml', mime: 'message/rfc822', payload }
}

export const restrictedHint = () =>
  phrase(
    'Check the role, tools and widget permissions.',
    'Kiểm tra vai trò, công cụ và quyền hiển thị.',
    'ロール、ツール、表示権限を確認してください。',
    'تحقق من الدور والأدوات وأذونات العرض.',
  )
