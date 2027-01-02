import { ImportRows } from './widget-engine/Import'
import { CommandCenter, ConversationWidget } from './widget-engine/CommandCenter'
import { permitted, matchWidget, analyze, type Reply } from './widget-engine/registry'
import { PanelsTopLeft } from 'lucide-react'
import { PriorityActions } from './PriorityActions'
import { localName } from './areaData'
import { useExpired } from './business'
import { Diff } from './RecordChange'
import { changeSchema } from './areaData'
import { ExpertWindow } from './ExpertDesk'
import { areaWidget, LayerAnswer } from './AreaPanel'
import { askArea, areas, defaultArea, patternName, type Advice } from './areaData'
import { BlockTabs, BusinessSummary, SectionList, blockName } from './BusinessSidebar'
import { WorkspaceSections } from './WorkspaceSections'
import type { Snapshot } from './retail'
import { useEffect, useState, useRef, useImperativeHandle, type Ref, type ReactNode } from 'react'
import {
  LayoutGrid,
  Layers,
  Pencil,
  ArrowUp,
  ArrowLeft,
  ChevronDown,
  X,
  PanelRightOpen,
  Download,
  Check,
  Square,
  MessageCircle,
  Workflow,
  PanelLeft,
  FileText,
} from 'lucide-react'
import fixture from '../data/pillars.json'
import {
  id,
  label,
  t,
  offline,
  useBusiness,
  useSaved,
  type Business,
  type Domain,
  type RecordItem,
} from './business'
import { PromptTools } from './PromptTools'
import { Logo } from './ui'
import { SystemMenu } from './SystemMenu'
import { lead, hasPanel, canReadLayer } from './systemLink'
import { deliveryFile } from './framework'
import { check, saveFile, newMessage, type Message as Communication, type App } from './schema'
import { go, modal, useStudio } from './store'
import { tr, locale } from './locale'
import { FullScreen } from './WorkspaceControls'
import { ERP, SCM, Art } from './FinancialSupply'
import { Talent, Pipeline } from './PeopleSales'
export { isBusiness } from './business'
export type Mode =
  | 'summary'
  | 'widgets'
  | 'sections'
  | 'tasks'
  | 'chat'
  | 'configure'
  | 'draft'
  | 'closed'
export type Context = {
  b: Business
  extra: ReactNode
  panel: (index: number) => boolean
  all: boolean
  navAsk: ReactNode
  nav: ReactNode
  tools: ReactNode
  review: (r: RecordItem, sectionId?: string) => void
  open: (mode: Mode) => void
}
const forms = {
  erp: 'Cost Accounting',
  scm: 'Kanban Stock',
  talent: 'Talent Review',
  cx: 'Sales Pipeline',
}
function explain(b: Business, r: RecordItem = b.selected) {
  const site = fixture.sites[b.site].name
  const name = label(r)
  if (r.transactionId) {
    const effect =
      b.domain === 'scm'
        ? site + ' · ' + r.id + ' · ' + t('Requested', 'Đã yêu cầu mua') + ' ' + r.ordered
        : b.domain === 'erp'
          ? t('Posted', 'Đã hạch toán') + ' ' + r.processed?.toLocaleString(locale())
          : b.domain === 'cx'
            ? t('Follow-up assigned to', 'Giao theo dõi cho') + ' ' + r.assignee
            : [t('Talent review recorded', 'Đã lưu đánh giá'), ...(r.memberships ?? [])].join(' · ')
    return [name, effect, r.transactionId].join(' · ')
  }
  if (b.domain === 'scm')
    return t(
      site +
        ' · ' +
        r.id +
        ' · ' +
        name +
        ' has ' +
        r.stock +
        ' units on hand against a target of ' +
        r.target +
        '. Replenish ' +
        (r.quantity! + b.buffer) +
        ' units, including ' +
        b.buffer +
        ' safety stock.',
      site +
        ' · ' +
        r.id +
        ' · ' +
        name +
        ' còn ' +
        r.stock +
        ' sản phẩm, mức mục tiêu ' +
        r.target +
        '. Đề xuất mua ' +
        (r.quantity! + b.buffer) +
        ' sản phẩm, gồm ' +
        b.buffer +
        ' dự phòng.',
    )
  if (b.domain === 'erp')
    return (
      name +
      ' · ' +
      r.count?.toLocaleString(locale()) +
      ' · ' +
      t(r.step!, r.task!) +
      ' · ' +
      fixture.periods[0]
    )
  if (b.domain === 'cx')
    return (
      name +
      ' · $' +
      r.amount +
      'M · ' +
      t('Win probability', 'Khả năng thắng') +
      ' ' +
      r.probability +
      '%. ' +
      t('Review next steps with', 'Trao đổi bước tiếp theo với') +
      ' ' +
      fixture.pipeline[+r.id][1] +
      '.'
    )
  return (
    name +
    ' · ' +
    t(
      'Review performance, potential and succession options in Plans and Pools.',
      'Đánh giá hiệu suất, tiềm năng và phương án kế nhiệm trong mục kế hoạch nhân tài.',
    )
  )
}

function steps(b: Business) {
  if (b.run?.proposal?.kind === 'import')
    return [
      t('Read file', 'Đọc tệp'),
      t('Check source', 'Đối chiếu nguồn'),
      t('Await approval', 'Chờ duyệt'),
      t('Update widget', 'Cập nhật widget'),
    ]
  return [
    b.domain === 'scm' ? t('Read inventory', 'Đọc tồn kho') : t('Read record', 'Đọc bản ghi'),
    b.run?.proposal?.field === 'stock'
      ? t('Check count', 'Kiểm tra số đếm')
      : b.domain === 'scm'
        ? t('Calculate quantity', 'Tính lượng đề xuất')
        : t('Prepare recommendation', 'Lập đề xuất'),
    t('Await approval', 'Chờ duyệt'),
    b.run?.proposal?.field === 'stock'
      ? t('Update inventory', 'Cập nhật tồn kho')
      : b.domain === 'scm'
        ? t('Create requisition', 'Lập yêu cầu mua')
        : t('Record decision', 'Ghi nhận quyết định'),
  ]
}
function RunPanel({ b }: { b: Business }) {
  const run = b.run
  const expired = useExpired(run?.approvalExpiresAt)
  if (!run || !b.notice) return null
  const progress = ['read', 'calculate', 'waiting', 'approved', 'rejected'].indexOf(run.status)
  return (
    <section className="businessRun" data-pattern={run.patternId} aria-live="polite">
      <div className="bizRow">
        <strong>
          {run.proposal?.kind === 'import'
            ? t('Widget update', 'Cập nhật widget')
            : run.proposal?.field === 'stock'
              ? t('Inventory adjustment', 'Điều chỉnh tồn kho')
              : b.domain === 'scm'
                ? t('Purchase request', 'Yêu cầu mua hàng')
                : t('Review action', 'Xem xét đề xuất')}
        </strong>
        {b.closed && (
          <button aria-label={tr('Close')} onClick={() => b.show(false)}>
            <X />
          </button>
        )}
      </div>
      {run.sectionId && (
        <div className="runOrigin">
          <span>{tr(b.app.widgets.find((w) => w.id === run.sectionId)?.title ?? '')}</span>
          {run.analysis && <small>{patternName(run.analysis.pattern)}</small>}
        </div>
      )}
      <div className="trace">
        {steps(b)
          .slice(0, b.closed ? 2 : progress + 1)
          .map((name, i) => (
            <div key={name} data-running={!b.error && i === progress && progress < 2}>
              {i < progress ? <Check /> : <i />}
              {name}
            </div>
          ))}
      </div>
      <p>
        {label(run.record)} · {run.record.id}
      </p>
      {run.proposal?.importData && <ImportRows data={run.proposal.importData} />}
      {run.proposal?.kind === 'edit' && <Diff change={changeSchema.parse(run.proposal)} />}
      {run.proposal?.kind === 'followUp' && (
        <p>
          {t('Assign follow-up', 'Giao theo dõi')} · {run.proposal.assignee} · {run.proposal.stage} ·{' '}
          {run.proposal.amount} M USD
        </p>
      )}
      {run.proposal?.kind === 'talentReview' && (
        <p>
          {t('Succession review', 'Đánh giá kế nhiệm')} ·{' '}
          {run.proposal.memberships?.join(', ') || t('No plan assigned', 'Chưa gán kế hoạch')}
        </p>
      )}
      {run.quantity !== undefined && b.domain !== 'cx' && b.domain !== 'talent' && (
        <p>
          {t('Quantity', 'Số lượng')} <b>{run.quantity.toLocaleString(locale())}</b>
        </p>
      )}
      <small>
        {t('Approver', 'Người duyệt')} ·{' '}
        {run.approver === 'Business Approver'
          ? t('Business Approver', 'Người phụ trách nghiệp vụ')
          : run.approver}
      </small>
      {run.status === 'waiting' && expired && (
        <p role="status">
          {t('Approval expired. Reject and resubmit.', 'Phiếu hết hạn. Từ chối và gửi lại đề xuất.')}
        </p>
      )}
      {run.status === 'waiting' &&
        (b.canApprove && run.canReview !== false ? (
          <div className="reviewChoices">
            <button
              className="bizSolid"
              disabled={b.busy || !!b.error || expired}
              onClick={() => void b.send('approve')}
            >
              {tr('Approve')}
            </button>
            <button
              className="bizSolid"
              disabled={b.busy || b.retrying}
              onClick={() => void b.send('reject')}
            >
              {tr('Reject')}
            </button>
          </div>
        ) : (
          <p>{t('View only', 'Chỉ xem')}</p>
        ))}
      {b.closed && (
        <strong className="receipt">
          {run.status === 'approved' ? t('Approved', 'Đã duyệt') : t('Rejected', 'Đã từ chối')}{' '}
          <code>{run.transactionId}</code>
        </strong>
      )}
      <details>
        <summary>{t('History', 'Lịch sử')}</summary>
        {run.analysis && (
          <p>
            {patternName(run.analysis.pattern)} · {run.analysis.elapsedMs} ms
          </p>
        )}
        <code>{run.runId}</code>
        {run.history.map(([step, when]) => (
          <p key={step}>
            {new Date(when * 1000).toLocaleTimeString(locale())} ·{' '}
            {step === 'approved'
              ? t('Approved', 'Đã duyệt')
              : step === 'rejected'
                ? t('Rejected', 'Đã từ chối')
                : (steps(b)[['read', 'calculate', 'waiting'].indexOf(step)] ?? step)}
          </p>
        ))}
      </details>
    </section>
  )
}
function Draft({ b, suggested }: { b: Business; suggested: boolean }) {
  const hint = suggested ? b.priority?.items.find((v) => v.recordId === b.selected.id) : undefined
  const [selected, select] = useState(0)
  const [fallback] = useState(() => newMessage('Email', forms[b.domain]))
  const message = hint
    ? {
        ...fallback,
        title: t('Follow-up', 'Trao đổi') + ' · ' + label(b.selected),
        recipients: [],
        content: localName(hint.message),
      }
    : (b.app.comms[selected] ?? fallback)
  return (
    <>
      {hint && (
        <p>
          {t('Suggested recipient', 'Người nhận đề xuất')} · {localName(hint.recipient)}
        </p>
      )}
      {!hint && b.app.comms.length > 1 && (
        <div className="bizFields">
          <label>
            {tr('Communications')}
            <select value={selected} onChange={(e) => select(Number(e.target.value))}>
              {b.app.comms.map((m, i) => (
                <option key={m.id} value={i}>
                  {tr(m.title)} · {tr(m.channel)}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {offline() || b.blocks ? (
        <DraftForm
          key={[message.id, b.selected.id, b.buffer].join('.')}
          message={message}
          b={b}
          suggested={!!hint}
        />
      ) : (
        !b.blockError && <p role="status">{tr('Loading')}</p>
      )}
    </>
  )
}
function DraftForm({
  b,
  message,
  suggested,
}: {
  b: Business
  message: Communication
  suggested: boolean
}) {
  const template = b.app.documents?.find(
    (doc) => doc.published && doc.id === message.template && doc.type === message.channel,
  )
  const [text, edit] = useState(() => {
    if (suggested) return message.content
    const detail = explain(b, b.blocks?.communications.record ?? b.selected)
    const receipt = b.selected.transactionId ? '' : t('For review', 'Để xem xét')
    const parts = template?.sections.map((s) =>
      s.static || !s.fill ? s.content : [tr(s.content), detail].filter(Boolean).join('\n'),
    )
    return [tr(b.app.name), tr(message.content), ...(parts?.length ? parts : [detail]), receipt]
      .filter(Boolean)
      .join('\n\n')
  })
  const email = message.channel === 'Email'
  const [to, recipient] = useState(() => message.recipients.filter((r) => r.includes('@')).join(', '))
  function save() {
    const output = deliveryFile(
      { ...message, channel: email ? 'Email' : 'Text', recipients: to.split(',') },
      text,
    )
    saveFile(output.name, output.payload, output.mime)
  }
  return (
    <div className="bizFields" data-pattern={b.blocks?.communications.patternId}>
      <h3>{tr(message.title)}</h3>
      {email && (
        <label>
          {t('Recipient', 'Người nhận')}
          <input type="email" multiple value={to} onChange={(e) => recipient(e.target.value)} />
        </label>
      )}
      <textarea rows={10} value={text} onChange={(e) => edit(e.target.value)} />
      <button className="bizSolid" disabled={!text.trim()} onClick={save}>
        <Download />
        {email ? t('Download draft', 'Tải thư nháp') : t('Download text', 'Tải văn bản')}
      </button>
      <button className="bizSolid" onClick={() => window.print()}>
        <FileText />
        {t('Print / PDF', 'In / PDF')}
      </button>
      <pre className="printDraft">{text}</pre>
    </div>
  )
}
function Configure({ b, open }: Context) {
  const [v, set] = useState(b.buffer)
  return (
    <div className="bizFields">
      <h3>
        {b.app.name} · {b.version ? 'v' + b.version : tr('Draft')}
      </h3>
      <details className="areaSettings">
        <summary>
          {t('Agent sections', 'Các mục tác tử')} ({b.app.widgets.length})
        </summary>
        {b.app.widgets.map((w) => {
          const a = b.app.agents.find((a) => a.id === w.agent)
          return (
            <div className="configStage" key={w.id}>
              <Workflow />
              <div>
                {tr(w.title)}
                <small>
                  {a?.name} · {a?.model}
                </small>
              </div>
            </div>
          )
        })}
      </details>
      <button
        className="bizSolid"
        onClick={() => {
          go('builder')
          modal('section')
        }}
      >
        <Layers />
        {tr('Add section')} · {areas(b.domain).length}
      </button>
      <h3>{tr('Workflow')}</h3>
      {steps(b).map((s, i) => (
        <div className="configStage" key={s}>
          <b>{i + 1}</b>
          <div>
            {s}
            <small>
              {
                [
                  label(b.selected),
                  b.domain === 'scm'
                    ? t('Target − on hand + reserve', 'Mục tiêu − tồn kho + dự phòng')
                    : forms[b.domain],
                  'Business Approver',
                  forms[b.domain],
                ][i]
              }
            </small>
          </div>
        </div>
      ))}
      {b.domain === 'scm' && (
        <>
          <label>
            {t('Safety stock', 'Hàng dự phòng')} · {v}
            <input type="range" min={0} max={50} value={v} onChange={(e) => set(+e.target.value)} />
          </label>
          <p>
            {b.selected.id} · {b.selected.quantity! + v} {t('units', 'sản phẩm')}
          </p>
          <button
            className="bizSolid"
            disabled={b.pending}
            onClick={() => {
              b.saveBuffer(v)
              open('tasks')
            }}
          >
            {tr('Save')}
          </button>
        </>
      )}
      <button className="bizSolid" onClick={() => go('builder')}>
        <Pencil />
        {tr('Edit in Builder')}
      </button>
      <button className="bizSolid" onClick={() => go('actions')}>
        {tr('Action Editor')}
      </button>
      <button className="bizSolid" onClick={() => go('models')}>
        {tr('Models')}
      </button>
      <button className="bizSolid" onClick={() => go('workflows')}>
        <Workflow />
        {tr('Workflows')}
      </button>
      <button className="bizSolid" onClick={() => go('teams')}>
        {tr('Agent Teams')}
      </button>
    </div>
  )
}
type Message = { messageId: string; text: string; user: boolean }
function Chat({
  inCenter,
  showWidget,
  b,
  review,
  open,
  visible,
  send,
}: {
  inCenter: boolean
  showWidget: (id: string) => void
  send: Ref<(q: string, repeat?: boolean, topicId?: string) => boolean>
  b: Business
  review: (r: RecordItem, sectionId?: string) => void
  open: (s: Mode) => void
  visible: boolean
}) {
  const [conversationId] = useSaved(b.key + '.' + b.app.id + '.thread' + (b.scopeKey ?? ''), id())
  const [history, write] = useSaved<Message[]>(conversationId, [])
  const [draft, type] = useState('')
  const [typing, stream] = useState(false)
  const [last, display] = useState<{ answer: Advice; buffer: number }>()
  const [visual, setVisual] = useState<Reply>()
  const [savedSection, pin] = useState('')
  const role = useStudio((s) => s.role)
  const end = useRef(true),
    box = useRef<HTMLDivElement>(null),
    task = useRef<number>(0)
  const [jump, mark] = useState(false)
  const controller = useRef<AbortController | null>(null)
  const [failed, retry] = useState('')
  const [failedTopic, keepTopic] = useState<string>()
  const [denied, deny] = useState(false)
  function stop() {
    window.clearTimeout(task.current)
    controller.current?.abort()
    stream(false)
  }
  useEffect(
    () => () => {
      window.clearTimeout(task.current)
      controller.current?.abort()
    },
    [],
  )

  useEffect(() => {
    if (!visible) return
    const el = box.current
    if (el && end.current) el.scrollTop = el.scrollHeight
    else if (typing) mark(true)
  }, [history, visible, typing, visual])
  function ask(q: string, repeat = false, topicId?: string) {
    if (!b.allowed || b.app.askEnabled === false || !q.trim() || typing) return false
    const match =
      b.records.find(
        (r) =>
          q.toLowerCase().includes(r.name.toLowerCase()) ||
          (r.id.length > 3 && q.toUpperCase().includes(r.id)),
      ) ?? b.selected
    b.pick(match.id)
    const msg = { messageId: id(), text: q.trim(), user: true }
    const reply = { messageId: id(), text: '', user: false }
    const prev = repeat ? history : [...history.slice(-28), msg]
    retry('')
    deny(false)
    display(undefined)
    setVisual(undefined)
    pin('')
    write(prev)
    type('')
    stream(true)
    open('chat')
    end.current = true
    const request = new AbortController()
    controller.current = request
    async function answerQuestion() {
      let answer: string
      let response: Advice | undefined
      let result: Reply | undefined
      let shown = ''
      let renderedAt = 0
      const onFrame = (answer: Advice) => {
        if (!canReadLayer(b.app, areaWidget(b.domain, answer), role))
          throw Error(tr('Access restricted'))
        if ((!shown || performance.now() - renderedAt >= 45) && !request.signal.aborted) {
          renderedAt = performance.now()
          shown = answer.text
          write([...prev, { ...reply, text: shown }])
        }
      }
      try {
        const definition = !topicId && matchWidget(q, permitted(b, role), inCenter)
        if (definition) {
          result = await analyze({ ...b, selected: match }, definition, request.signal, (text) => {
            if ((!shown || performance.now() - renderedAt >= 45) && !request.signal.aborted) {
              renderedAt = performance.now()
              shown = text
              write([...prev, { ...reply, text }])
            }
          })
          answer = result.text
        } else if (offline()) {
          const records = /\ball\b|tất cả|toàn bộ|tổng|すべて|جميع/i.test(q) ? b.records : [match]
          answer = records.map((r) => explain(b, r)).join('\n\n')
        } else {
          response = await askArea(
            { domain: b.domain, site: b.site, recordId: match.id, buffer: b.buffer },
            q.trim(),
            request.signal,
            undefined,
            topicId,
            last &&
              last.answer.recordId === match.id &&
              last.answer.stateRevision === b.stateRevision &&
              last.buffer === b.buffer
              ? last.answer.topicId
              : undefined,
            onFrame,
          )
          if (request.signal.aborted) return
          if (!canReadLayer(b.app, areaWidget(b.domain, response), role))
            throw Error(tr('Access restricted'))
          answer = response.text
          b.pick(response.recordId)
        }
      } catch (error) {
        if (!request.signal.aborted) {
          stream(false)
          if (error instanceof Error && error.message === tr('Access restricted')) deny(true)
          else {
            retry(q)
            keepTopic(topicId)
          }
        }
        return
      }
      let n = shown.length
      function tick() {
        if (request.signal.aborted) return
        // Avoid rendering half a surrogate pair while revealing the answer.
        n += Math.max(10, Math.ceil(answer.length / 32))
        if (n < answer.length && /[\uD800-\uDBFF]/.test(answer.charAt(n - 1))) n++
        write([...prev, { ...reply, text: answer.slice(0, n) }])
        if (n >= answer.length) {
          stream(false)
          if (result) setVisual(result)
          if (response) display({ answer: response, buffer: b.buffer })
        } else task.current = window.setTimeout(tick, 45)
      }
      tick()
    }
    void answerQuestion()
    return true
  }
  useImperativeHandle(send, () => ask)
  return (
    <div className="bizChat" hidden={!visible} data-conversation-id={conversationId}>
      <div
        className="chatScroll"
        tabIndex={0}
        role="region"
        aria-label="Ask Oracle"
        ref={box}
        onScroll={(e) => {
          const el = e.currentTarget
          end.current = el.scrollHeight - el.scrollTop - el.clientHeight < 25
          if (end.current) mark(false)
        }}
      >
        {history.map((m) => (
          <p className={m.user ? 'sent' : 'received'} key={m.messageId} data-message-id={m.messageId}>
            {m.text}
          </p>
        ))}
        {visual &&
          visual.recordId === b.selected.id &&
          permitted(b, role).some((g) =>
            g.widgets.some((w) => w.widgetId === visual.widget.widgetId),
          ) && <ConversationWidget b={b} reply={visual} show={showWidget} />}
        {last &&
          last.answer.site === b.site &&
          last.buffer === b.buffer &&
          last.answer.stateRevision === b.stateRevision && (
            <LayerAnswer
              app={b.app}
              ctx={{ domain: b.domain, site: b.site, recordId: last.answer.recordId, buffer: b.buffer }}
              onSaved={pin}
              submitChange={(change) => {
                const selected = b.records.find((r) => r.id === last.answer.recordId)
                if (!selected || !b.canEdit || b.busy) return
                b.pick(selected.id)
                open('tasks')
                void b.send('start', selected, undefined, change)
              }}
              answer={last.answer}
            />
          )}
        {last && !typing && last.answer.stateRevision !== b.stateRevision && (
          <small role="status">
            {t(
              'This response is out of date. Ask again for current values.',
              'Dữ liệu đã thay đổi. Hỏi lại để xem giá trị mới.',
            )}
          </small>
        )}
        {typing && history.at(-1)?.user && (
          <small>{t('Preparing an answer', 'Đang chuẩn bị câu trả lời')}</small>
        )}
        {denied && <p role="alert">{tr('Access restricted')}</p>}
        {!typing && failed && (
          <button className="bizSolid" onClick={() => ask(failed, true, failedTopic)}>
            {t('Could not load the answer. Retry', 'Chưa lấy được dữ liệu. Thử lại')}
          </button>
        )}
        {!typing && !denied && !failed && (
          <>
            {!last && (
              <button
                className="bizSolid"
                onClick={() => ask(t('Summarize all records', 'Tóm tắt tất cả bản ghi'))}
              >
                {t('Summarize all records', 'Tóm tắt tất cả bản ghi')}
              </button>
            )}
            {(!last ||
              (!last.answer.modelResult &&
                !last.answer.change &&
                !last.answer.restricted &&
                !last.answer.calculation &&
                last.answer.widget.layerId === defaultArea[b.domain] &&
                last.answer.recordId === b.selected.id &&
                last.buffer === b.buffer &&
                last.answer.stateRevision === b.stateRevision)) && (
              <button
                className="bizSolid"
                onClick={() =>
                  review(
                    b.selected,
                    b.app.widgets.find(
                      (w) => w.id === savedSection && w.layerId === last?.answer.widget.layerId,
                    )?.id,
                  )
                }
              >
                {t('Review', 'Xem xét')} · {label(b.selected)}
              </button>
            )}
          </>
        )}
      </div>
      {jump && (
        <button
          onClick={() => {
            end.current = true
            mark(false)
            if (box.current) box.current.scrollTop = box.current.scrollHeight
          }}
        >
          {t('Go to latest', 'Đến phản hồi mới')}
        </button>
      )}
      <form
        className="bizInput"
        onSubmit={(e) => {
          e.preventDefault()
          ask(draft)
        }}
      >
        <Logo />
        <input
          aria-label="Ask Oracle"
          value={draft}
          maxLength={2000}
          onChange={(e) => type(e.target.value)}
          placeholder={b.app.askPrompt || 'Ask Oracle'}
        />
        <PromptTools value={draft} change={type} max={2000} />
        {typing ? (
          <button
            type="button"
            key="stop"
            aria-label={t('Stop response', 'Dừng trả lời')}
            onClick={stop}
          >
            <Square size={14} fill="currentColor" aria-hidden="true" />
          </button>
        ) : (
          <button key="send" disabled={!draft.trim()} aria-label={tr('Send')}>
            <ArrowUp />
          </button>
        )}
      </form>
    </div>
  )
}
type WorkspaceProps = { domain: Domain; app: App; version: number; data?: Snapshot }
export function BusinessWorkspace({ domain, app, version, data }: WorkspaceProps) {
  const [site, choose] = useSaved('scm.warehouse', 0)
  const wh = domain === 'scm' && fixture.sites[site] ? site : 0
  return (
    <Desk
      key={app.id + domain + wh}
      data={data}
      app={app}
      version={version}
      domain={domain}
      site={wh}
      choose={choose}
    />
  )
}
function Desk({
  data,
  domain,
  site,
  choose,
  app,
  version,
}: WorkspaceProps & { site: number; choose: (v: number) => void }) {
  const role = useStudio((s) => s.role)
  const preview = useStudio((s) => s.screen === 'preview')
  const agent = app.agents.find((a) => a.id === lead(app, domain))
  const allowed =
    app.roles.includes(role) &&
    !!agent?.roles.includes(role) &&
    agent.tools.includes('Read retail snapshot')
  const b = useBusiness(domain, site, app, version, allowed)
  const command = useStudio((s) => !!s.commandView)
  const [requested, focusWidget] = useState('')
  const [opening, setOpening] = useState(0)
  function toggleCenter(show: boolean, widget = '') {
    if (widget) setOpening((n) => n + 1)
    focusWidget(widget)
    useStudio.setState({ commandView: show })
    if (!offline()) {
      const url = new URL(window.location.href)
      if (show) url.searchParams.set('view', 'command')
      else url.searchParams.delete('view')
      window.history.replaceState(window.history.state, '', url)
    }
    if (show && window.innerWidth <= 950) open('closed')
  }
  const centerLabel = t('Command center', 'Trung tâm điều hành')
  const light = domain === 'cx' || domain === 'talent'
  const [suggested, suggestDraft] = useState(false)
  function open(mode: Mode) {
    suggestDraft(false)
    setMode(mode)
  }
  const [mode, setMode] = useState<Mode>(
    !offline() && sessionStorage.getItem(b.key + '.reopen')
      ? 'tasks'
      : window.innerWidth <= 950 || (light && window.innerWidth < 1220)
        ? 'closed'
        : !command && light && app.summary && allowed
          ? 'summary'
          : 'tasks',
  )
  const [search, input] = useState('')
  const questions = useRef<(q: string, repeat?: boolean, topicId?: string) => boolean>(null)
  function review(record: RecordItem, sectionId?: string) {
    b.pick(record.id)
    open('tasks')
    if ((b.canStart || record.runId) && !b.busy) void b.send('start', record, sectionId)
    else b.show(true)
  }
  const nav = (
    <>
      <button
        className="bizNav"
        title={tr('Global navigation')}
        aria-label={tr('Global navigation')}
        onClick={() => modal('navigation')}
      >
        <PanelLeft />
      </button>
      <button
        title="Oracle Fusion Business Systems"
        aria-label="Oracle Fusion Business Systems"
        onClick={() => go('systems')}
      >
        <ArrowLeft />
      </button>
    </>
  )
  const [all, showAll] = useState(false)
  const [browse, explore] = useState(false)
  const tools = (
    <>
      <SystemMenu />
      {allowed && (
        <button
          className="commandToggle"
          title={centerLabel}
          aria-label={centerLabel}
          aria-pressed={command}
          onClick={() => toggleCenter(!command)}
        >
          <PanelsTopLeft />
        </button>
      )}
      {allowed && (
        <button
          className="expertToggle"
          aria-label={t('Business functions', 'Nghiệp vụ')}
          title={t('Business functions', 'Nghiệp vụ')}
          onClick={() => explore(true)}
        >
          <LayoutGrid />
        </button>
      )}
      <button
        className="sectionToggle"
        aria-label={t('Agent sections', 'Các mục tác tử')}
        title={t('Agent sections', 'Các mục tác tử') + ' · ' + app.widgets.length}
        aria-pressed={all}
        onClick={() => showAll(!all)}
      >
        <Layers />
      </button>
      {preview ? (
        <button className="bizPublish" onClick={() => modal(check(app).length ? 'validate' : 'publish')}>
          {tr('Publish')}
        </button>
      ) : (
        version > 0 && (
          <span className="bizVersion" title={tr('Published') + ' v' + version}>
            v{version}
          </span>
        )
      )}
      {b.canDesign !== false && (
        <button
          aria-label={tr('Edit in Builder')}
          title={tr('Edit in Builder')}
          onClick={() => go('builder')}
        >
          <Pencil />
        </button>
      )}
      <button
        hidden={app.askEnabled === false || !allowed}
        title="Ask Oracle"
        aria-label="Ask Oracle"
        onClick={() => open('chat')}
      >
        <MessageCircle />
      </button>
      <button
        aria-label={tr('Priority Actions')}
        title={tr('Priority Actions')}
        onClick={() => open(mode === 'tasks' ? 'closed' : 'tasks')}
      >
        <PanelRightOpen />
      </button>
      <FullScreen />
    </>
  )
  const extra = <WorkspaceSections b={b} all={all} data={data} />
  const navAsk = (
    <form
      hidden={app.askEnabled === false || !allowed}
      className="bizInput mainQuestion"
      onSubmit={(e) => {
        e.preventDefault()
        if (!search.trim()) return
        if (questions.current?.(search)) input('')
      }}
    >
      <button type="button" aria-label="Ask Oracle" onClick={() => open('chat')}>
        <Logo />
      </button>
      <input
        aria-label="Ask Oracle"
        maxLength={2000}
        placeholder={b.app.askPrompt || 'Ask Oracle'}
        value={search}
        onChange={(e) => input(e.target.value)}
      />
      <PromptTools value={search} change={input} max={2000} />
      <button aria-label={tr('Send')} disabled={!search.trim()}>
        <ArrowUp />
      </button>
    </form>
  )
  const c = {
    navAsk,
    b,
    nav,
    tools,
    review,
    open,
    extra,
    all,
    panel: (i: number) => hasPanel(app, domain, i, role),
  }
  const darkTitle = (
    <>
      <header className="bizHead">
        <div>
          <h1>{tr(app.name)}</h1>
          {domain === 'erp' ? (
            <small>
              {tr('Cost organization')} · ZCST-Vision Ops, {tr('Cost book')} · ZCST-Vision Ops,{' '}
              {t('Period', 'Kỳ')} · {fixture.periods[0]}
            </small>
          ) : (
            <label>
              {fixture.sites[site].code} · SCM FLOW MFG DISCRETE ORG{' '}
              <span className="sitePicker">
                <select
                  aria-label={t('Warehouse', 'Kho')}
                  value={site}
                  onChange={(e) => choose(+e.target.value)}
                >
                  {fixture.sites.map((s, i) => (
                    <option key={s.code} value={i}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <ChevronDown />
              </span>
            </label>
          )}
        </div>
        <div className="bizQuick">
          {nav}
          {tools}
        </div>
      </header>
      {navAsk}
    </>
  )
  if (b.loading && !offline())
    return (
      <section className="workspacePending">
        <SystemMenu />
        <p role="status">{b.error || tr('Loading')}</p>
        {b.error && (
          <button className="btn" onClick={() => void b.send('load')}>
            {tr('Retry')}
          </button>
        )}
      </section>
    )
  return (
    <section
      className={
        'biz ' + domain + (command && allowed ? ' weActive' : '') + (mode === 'closed' ? ' noPanel' : '')
      }
      data-pattern={b.patternId}
    >
      {browse && (
        <ExpertWindow
          b={b}
          close={() => explore(false)}
          send={(q, id) => questions.current?.(q, false, id)}
        />
      )}
      <div className="bizMain">
        {command && allowed ? (
          <CommandCenter
            onReview={() => open('tasks')}
            key={requested + opening + (b.scopeKey ?? '')}
            initial={requested}
            exit={() => toggleCenter(false)}
            b={b}
            choose={choose}
            navAsk={navAsk}
            toolbar={
              <>
                {nav}
                {tools}
              </>
            }
            ask={(q) => questions.current?.(q) ?? false}
          />
        ) : !light ? (
          <>
            <Art />
            <div className="workspaceMast">{darkTitle}</div>
            <div className="workspaceBody" role="region" tabIndex={0} aria-label={tr(app.name)}>
              {domain === 'erp' ? <ERP {...c} /> : <SCM {...c} />}
            </div>
          </>
        ) : domain === 'talent' ? (
          <Talent {...c} />
        ) : (
          <Pipeline {...c} />
        )}
      </div>
      <aside className="bizSide" hidden={mode === 'closed'}>
        <BlockTabs b={b} open={open} mode={mode} />
        <div className="workspaceLayer" data-view={mode}>
          {mode !== 'tasks' && mode !== 'chat' && <h3 className="blockTitle">{blockName(mode)}</h3>}
          {b.blockError && !b.error && (
            <button className="bizSolid" role="alert" onClick={() => void b.refreshBlocks()}>
              {t('Workspace data unavailable. Retry', 'Chưa tải được dữ liệu. Thử lại')}
            </button>
          )}
          {b.error && (
            <button className="bizSolid" role="alert" onClick={() => void b.send('load')}>
              {b.retrying ? t('Reconnecting…', 'Đang kết nối lại…') : b.error} {tr('Retry')}
            </button>
          )}
          {b.loading && !b.error && <p role="status">{tr('Loading')}</p>}
          {!allowed ? (
            <small>
              {t(
                'Check the agent role and read permission.',
                'Kiểm tra vai trò và quyền đọc của tác tử.',
              )}
            </small>
          ) : (
            !offline() && !b.canStart && !b.loading && <small>{tr('View only')}</small>
          )}
          {mode === 'summary' && allowed && <BusinessSummary {...c} />}
          {mode === 'widgets' && allowed && (
            <button className="bizSolid weLaunch" onClick={() => toggleCenter(!command)}>
              <PanelsTopLeft />
              <span>
                {command
                  ? t('Back to workspace', 'Trở về không gian làm việc')
                  : centerLabel + ' · ' + permitted(b, role).flatMap((g) => g.widgets).length}
              </span>
            </button>
          )}
          {(mode === 'sections' || mode === 'widgets') && allowed && (
            <SectionList b={b} review={review} widgets={mode === 'widgets'} showAll={showAll} />
          )}
          {mode === 'tasks' && allowed && (
            <>
              <RunPanel b={b} />
              <PriorityActions
                {...c}
                ask={(q, id) => questions.current?.(q, false, id)}
                compose={(record) => {
                  b.pick(record.id)
                  suggestDraft(true)
                  setMode('draft')
                }}
              />
            </>
          )}
          {allowed && (
            <Chat
              key={b.scopeKey}
              inCenter={command}
              showWidget={(id) => toggleCenter(true, id)}
              send={questions}
              b={b}
              review={review}
              open={open}
              visible={mode === 'chat'}
            />
          )}
          {mode === 'configure' && <Configure {...c} />}
          {mode === 'draft' && allowed && <Draft b={b} suggested={suggested} />}
        </div>
      </aside>
    </section>
  )
}
