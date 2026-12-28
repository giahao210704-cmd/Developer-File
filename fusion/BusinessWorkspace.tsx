import { useEffect, useState, useRef, useImperativeHandle, type Ref, type ReactNode } from 'react'
import {
  ArrowUp,
  ArrowLeft,
  ChevronDown,
  X,
  Bell,
  Settings,
  PanelRightClose,
  PanelRightOpen,
  Mail,
  Download,
  Check,
  Square,
  MessageCircle,
  Workflow,
  PanelLeft,
  FileText,
  ChevronRight,
} from 'lucide-react'
import fixture from '../data/pillars.json'
import {
  businessTitles,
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
import { go, modal } from './store'
import { tr } from './locale'
import { FullScreen } from './WorkspaceControls'
import { ERP, SCM, Art } from './FinancialSupply'
import { Talent, Pipeline } from './PeopleSales'
export { isBusiness } from './business'
type Mode = 'tasks' | 'chat' | 'configure' | 'draft' | 'closed'
export type Context = {
  b: Business
  nav: ReactNode
  tools: ReactNode
  review: (r: RecordItem) => void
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
    return name + ' · ' + r.count?.toLocaleString() + ' · ' + t(r.step!, r.task!) + ' · Feb-26'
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
  return [
    b.domain === 'scm' ? t('Read inventory', 'Đọc tồn kho') : t('Read record', 'Đọc bản ghi'),
    b.domain === 'scm'
      ? t('Calculate quantity', 'Tính lượng đề xuất')
      : t('Prepare recommendation', 'Lập đề xuất'),
    t('Await approval', 'Chờ duyệt'),
    b.domain === 'scm'
      ? t('Create requisition', 'Lập yêu cầu mua')
      : t('Record decision', 'Ghi nhận quyết định'),
  ]
}
function RunPanel({ b }: { b: Business }) {
  const run = b.run
  if (!run || !b.notice) return null
  const progress = ['read', 'calculate', 'waiting', 'approved', 'rejected'].indexOf(run.status)
  return (
    <section className="businessRun" data-pattern={run.patternId} aria-live="polite">
      <div className="bizRow">
        <strong>
          {b.domain === 'scm'
            ? t('Purchase request', 'Yêu cầu mua hàng')
            : t('Review action', 'Xem xét đề xuất')}
        </strong>
        {b.closed && (
          <button aria-label={tr('Close')} onClick={() => b.show(false)}>
            <X />
          </button>
        )}
      </div>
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
      {run.quantity !== undefined && (
        <p>
          {t('Quantity', 'Số lượng')} <b>{run.quantity.toLocaleString()}</b>
        </p>
      )}
      <small>
        {t('Approver', 'Người duyệt')} · {run.approver}
      </small>
      {run.status === 'waiting' &&
        (b.canApprove ? (
          <div className="bizRow">
            <button
              className="bizSolid"
              disabled={b.busy || !!b.error}
              onClick={() => void b.send('approve')}
            >
              {tr('Approve')}
            </button>
            <button disabled={b.busy || !!b.error} onClick={() => void b.send('reject')}>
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
        <code>{run.runId}</code>
        {run.history.map(([step, when]) => (
          <p key={step}>
            {new Date(when * 1000).toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })} ·{' '}
            {step}
          </p>
        ))}
      </details>
    </section>
  )
}
function Tasks({ b, open, review }: Context) {
  const [dismiss, hide] = useSaved<string[]>(b.key + 'dismiss', [])
  const scm = b.domain === 'scm'
  const [filter, search] = useState('')
  const all = b.records.slice(0, scm || b.domain === 'erp' ? 3 : 5)
  const tasks = [...all, ...(scm ? all.slice(0, 2) : [])]
    .map((r, i) => ({ r, i }))
    .filter(({ i }) => !dismiss.includes(String(i)))
  return (
    <>
      <div className="bizRow">
        <h3>
          {tr('Priority Actions')} ({tasks.length})
        </h3>
        <button
          aria-label={t('Reset reminders', 'Hiện lại nhắc việc')}
          onClick={() => {
            hide([])
            search('')
          }}
        >
          <Bell />
        </button>
        <button
          aria-label={t('Configure workflow', 'Cấu hình quy trình')}
          onClick={() => open('configure')}
        >
          <Settings />
        </button>
        <button aria-label={tr('Close')} onClick={() => open('closed')}>
          <PanelRightClose />
        </button>
      </div>
      <div className="tasksList">
        {b.run && !b.notice && (
          <button className="bizSolid" onClick={() => b.show(true)}>
            {t('Last decision', 'Quyết định gần nhất')} · {b.run.record.id}
          </button>
        )}
        {tasks.length > 4 && b.domain !== 'scm' && (
          <input placeholder={tr('Search')} value={filter} onChange={(e) => search(e.target.value)} />
        )}
        {tasks
          .filter(({ r }) => label(r).toLowerCase().includes(filter.toLowerCase()))
          .map(({ r, i }) => {
            const email = scm && i > 2
            const title = email
              ? t('Delivery performance review for ', 'Đánh giá giao hàng của ') + r.supplier
              : scm
                ? r.id
                : label(r)
            return (
              <article className="bizTask" key={i}>
                <div className="bizRow">
                  <small>
                    {b.domain === 'erp' && <em>{t('Critical', 'Khẩn cấp')}</em>}
                    {email
                      ? 'Kanban Supplier Performance'
                      : scm
                        ? 'Kanban Stock Anomalies'
                        : forms[b.domain] + ' Advisor'}
                  </small>
                  <button
                    aria-label={tr('Dismiss') + ' ' + title}
                    onClick={() => hide([...dismiss, String(i)])}
                  >
                    <X />
                  </button>
                </div>
                <strong>{title}</strong>
                <p>
                  {email
                    ? t('Email the supplier about delays.', 'Gửi thư về tình trạng trễ hàng.')
                    : scm
                      ? t('Kanban cards below threshold.', 'Số thẻ Kanban dưới ngưỡng.') +
                        ' ' +
                        r.stock +
                        ' / ' +
                        r.target
                      : explain(b, r)}
                </p>
                <button
                  className="bizSolid"
                  onClick={() => {
                    b.pick(r.id)
                    if (email) open('draft')
                    else review(r)
                  }}
                >
                  {email
                    ? t('Prepare email', 'Soạn email')
                    : r.step
                      ? t(r.step, r.task!)
                      : scm
                        ? t('Review replenishment', 'Xem đề xuất bổ sung')
                        : t('Review action', 'Xem xét đề xuất')}
                </button>
              </article>
            )
          })}
        {!tasks.length && (
          <button onClick={() => hide([])}>{t('Restore reminders', 'Hiện lại nhắc việc')}</button>
        )}
      </div>
      <div className="bizComms">
        <h3>{tr('Communications')}</h3>
        <button onClick={() => open('draft')}>
          <Mail />
          <span>
            {t('Email', 'Email')} · {forms[b.domain]}
            <small>{t('Summary and next steps', 'Tóm tắt và việc cần làm')}</small>
          </span>
          <ChevronRight />
        </button>
      </div>
    </>
  )
}
function Draft({ b }: { b: Business }) {
  const [text, edit] = useState(
    businessTitles[b.domain] +
      '\n\n' +
      explain(b) +
      '\n\n' +
      (b.run?.transactionId && b.run.record.id === b.selected.id
        ? b.run.transactionId
        : t('For review', 'Để xem xét')),
  )
  const [to, recipient] = useState('')
  function save() {
    const blob = new Blob(
      [
        'To: ' +
          to +
          '\r\nSubject: ' +
          businessTitles[b.domain] +
          '\r\nX-Unsent: 1\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n' +
          text,
      ],
      { type: 'message/rfc822' },
    )
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = forms[b.domain] + '.eml'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1500)
  }
  return (
    <div className="bizFields">
      <label>
        {t('Recipient', 'Người nhận')}
        <input type="email" value={to} onChange={(e) => recipient(e.target.value)} />
      </label>
      <textarea rows={10} value={text} onChange={(e) => edit(e.target.value)} />
      <button className="bizSolid" disabled={!text.trim()} onClick={save}>
        <Download />
        {t('Download draft', 'Tải thư nháp')}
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
      <h3>{forms[b.domain]} Advisor</h3>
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
                  'DEV · ' + forms[b.domain],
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
  b,
  review,
  open,
  visible,
  send,
}: {
  send: Ref<(q: string) => boolean>
  b: Business
  review: (r: RecordItem) => void
  open: (s: Mode) => void
  visible: boolean
}) {
  const [conversationId] = useSaved(b.key + 'thread', id())
  const [history, write] = useSaved<Message[]>(conversationId, [])
  const [draft, type] = useState('')
  const [typing, stream] = useState(false)
  const end = useRef(true),
    box = useRef<HTMLDivElement>(null),
    task = useRef<number>(0)
  const [jump, mark] = useState(false)
  useEffect(() => () => window.clearTimeout(task.current), [])
  useEffect(() => {
    if (!visible) return
    const el = box.current
    if (el && end.current) el.scrollTop = el.scrollHeight
    else if (typing) mark(true)
  }, [history, visible, typing])
  function ask(q: string) {
    if (!q.trim() || typing) return false
    const match =
      b.records.find(
        (r) =>
          q.toLowerCase().includes(r.name.toLowerCase()) ||
          (r.id.length > 3 && q.toUpperCase().includes(r.id)),
      ) ?? b.selected
    b.pick(match.id)
    const msg = { messageId: id(), text: q.trim(), user: true }
    const reply = { messageId: id(), text: '', user: false }
    const prev = [...history.slice(-28), msg]
    write(prev)
    type('')
    stream(true)
    open('chat')
    end.current = true
    const all = /all|tất cả|toàn bộ|tổng/i.test(q)
    const answer = (all ? b.records : [match]).map((r) => explain(b, r)).join('\n\n')
    let n = 0
    function tick() {
      n += 7
      write([...prev, { ...reply, text: answer.slice(0, n) }])
      if (n >= answer.length) stream(false)
      else task.current = window.setTimeout(tick, 45)
    }
    task.current = window.setTimeout(tick, 180)
    return true
  }
  useImperativeHandle(send, () => ask)
  return (
    <div className="bizChat" hidden={!visible} data-conversation-id={conversationId}>
      <div
        className="chatScroll"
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
        {typing && history.at(-1)?.user && (
          <small>{t('Preparing an answer', 'Đang chuẩn bị câu trả lời')}</small>
        )}
        {!typing && (
          <>
            <button
              className="bizSolid"
              onClick={() => ask(t('Summarize all records', 'Tóm tắt tất cả bản ghi'))}
            >
              {t('Summarize all records', 'Tóm tắt tất cả bản ghi')}
            </button>
            <button className="bizSolid" onClick={() => review(b.selected)}>
              {t('Review', 'Xem xét')} · {label(b.selected)}
            </button>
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
      {typing && (
        <button
          onClick={() => {
            clearTimeout(task.current)
            stream(false)
          }}
        >
          <Square />
          {t('Stop response', 'Dừng trả lời')}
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
          placeholder="Ask Oracle"
        />
        <PromptTools value={draft} change={type} max={2000} />
        <button disabled={!draft.trim() || typing} aria-label={tr('Send')}>
          <ArrowUp />
        </button>
      </form>
    </div>
  )
}
export function BusinessWorkspace({ domain }: { domain: Domain }) {
  const [site, choose] = useSaved('scm.warehouse', 0)
  const wh = domain === 'scm' && fixture.sites[site] ? site : 0
  return <Desk key={domain + wh} domain={domain} site={wh} choose={choose} />
}
function Desk({ domain, site, choose }: { domain: Domain; site: number; choose: (v: number) => void }) {
  const b = useBusiness(domain, site)
  const light = domain === 'cx' || domain === 'talent'
  const [mode, open] = useState<Mode>(light || window.innerWidth <= 950 ? 'closed' : 'tasks')
  const [search, input] = useState('')
  const questions = useRef<(q: string) => boolean>(null)
  function review(record: RecordItem) {
    b.pick(record.id)
    open('tasks')
    if (b.canStart && !b.busy) void b.send('start', record)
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
  const tools = (
    <>
      <button title="Ask Oracle" aria-label="Ask Oracle" onClick={() => open('chat')}>
        <MessageCircle />
      </button>
      <button
        aria-label={tr('Priority Actions')}
        title={tr('Priority Actions')}
        onClick={() => open(mode === 'closed' ? 'tasks' : 'closed')}
      >
        <PanelRightOpen />
      </button>
      <FullScreen />
    </>
  )
  const c = { b, nav, tools, review, open }
  const darkTitle = (
    <>
      <Art />
      <header className="bizHead">
        <div>
          <h1>{businessTitles[domain]}</h1>
          {domain === 'erp' ? (
            <small>Cost Organization: ZCST-Vision Ops, Cost Book: ZCST-Vision Ops, Period: Feb-26</small>
          ) : (
            <label>
              {fixture.sites[site].code} · SCM FLOW MFG DISCRETE ORG{' '}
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
            </label>
          )}
        </div>
        <div className="bizQuick">
          {nav}
          {tools}
        </div>
      </header>
      <form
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
          placeholder="Ask Oracle"
          value={search}
          onChange={(e) => input(e.target.value)}
        />
        <PromptTools value={search} change={input} max={2000} />
        <button aria-label={tr('Send')} disabled={!search.trim()}>
          <ArrowUp />
        </button>
      </form>
    </>
  )
  return (
    <section
      className={'biz ' + domain + (mode === 'closed' ? ' noPanel' : '')}
      data-pattern={b.patternId}
    >
      <div className="bizMain">
        {!light && darkTitle}
        {domain === 'erp' ? (
          <ERP {...c} />
        ) : domain === 'scm' ? (
          <SCM {...c} />
        ) : domain === 'talent' ? (
          <Talent {...c} />
        ) : (
          <Pipeline {...c} />
        )}
      </div>
      <aside className="bizSide" hidden={mode === 'closed'}>
        {mode !== 'tasks' && (
          <div className="bizRow">
            <button aria-label={tr('Priority Actions')} onClick={() => open('tasks')}>
              <ArrowLeft />
            </button>
            <h3>
              {mode === 'chat'
                ? 'Ask Oracle'
                : mode === 'draft'
                  ? tr('Communications')
                  : tr('Workflows')}
            </h3>
            <button
              aria-label={tr('Close')}
              onClick={() => open(light || window.innerWidth <= 950 ? 'closed' : 'tasks')}
            >
              <X />
            </button>
          </div>
        )}
        {b.error && (
          <button className="bizSolid" role="alert" onClick={() => void b.send('load')}>
            {b.retrying ? t('Reconnecting…', 'Đang kết nối lại…') : b.error} {tr('Retry')}
          </button>
        )}
        {b.loading && !b.error && <p role="status">{tr('Loading')}</p>}
        {(offline() || (!b.canStart && !b.loading)) && (
          <small>
            {t(
              'Read only. Connect the DEV backend to run workflows.',
              'Chỉ xem. Cần backend DEV để chạy quy trình.',
            )}
          </small>
        )}
        {mode === 'tasks' && (
          <>
            <RunPanel b={b} />
            <Tasks {...c} />
          </>
        )}
        <Chat send={questions} b={b} review={review} open={open} visible={mode === 'chat'} />
        {mode === 'configure' && <Configure {...c} />}
        {mode === 'draft' && <Draft b={b} />}
      </aside>
    </section>
  )
}
