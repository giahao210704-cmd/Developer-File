import { useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { Check, Circle, Clock3, Download, Mail, Send, ShieldCheck, X } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { useExpired, type Business, label, id, offline, t } from './business'
import { localName, topicFor } from './areaData'
import {
  type Decision,
  type Inputs,
  type Rule,
  type Book,
  statusName,
  center,
  failure,
  num,
  decision,
  simulation,
  local,
} from './decisionData'
import { locale } from './locale'
import { saveFile } from './schema'

type Data = { b: Business; book: Book; rule: Rule; onSave: (v: Decision) => void }
type Mutation = (op: string, body: object) => Promise<void>
const violations: Record<string, string> = {
  budget: 'Above customer budget|Vượt ngân sách khách hàng',
  margin: 'Gross margin below 20%|Biên lợi nhuận dưới 20%',
  discount: 'Discount above 20%|Chiết khấu vượt 20%',
}
function Result({ v, rule }: { v: Decision; rule: Rule }) {
  const d = v.details
  const discountCeiling =
    d.gross && d.cost
      ? Math.min(20, Math.floor(((d.gross * 80 - d.cost * 100) * 100) / (80 * d.gross)))
      : 0
  const capacity =
    d.unitPrice && v.inputs.months
      ? Math.floor(
          (v.inputs.a * 1000000 * 100) / (d.unitPrice * v.inputs.months * (100 - discountCeiling)),
        )
      : 0
  const detail = d.sku
    ? [
        [t('Subtotal', 'Trước chiết khấu'), num(d.gross!)],
        [t('Cost', 'Chi phí'), num(d.cost!)],
        [t('Margin', 'Biên lợi nhuận'), num(d.margin!) + '%'],
      ]
    : rule.fields.map((f, i) => [local(f), num(i ? v.inputs.b : v.inputs.a)])
  return (
    <motion.div
      key={v.runId}
      className="dcResult"
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
    >
      <div className="dcBetween">
        <span>{local(rule.metric)}</span>
        <small data-level={v.level}>{statusName(v.level)}</small>
      </div>
      <strong>
        {num(v.value)} {local(rule.unit)}
      </strong>
      <div className="dcTotals">
        {detail.map(([k, val]) => (
          <div key={k}>
            <small>{k}</small>
            <b>{val}</b>
          </div>
        ))}
      </div>
      {d.target ? (
        <small>
          {t('Target', 'Mục tiêu')} · {num(d.target)}%
        </small>
      ) : null}
      {d.flags?.map((key) => (
        <p role="alert" key={key}>
          {local(violations[key])}
        </p>
      ))}
      {!!d.flags?.length && (
        <small>
          {capacity > 0
            ? t(
                'Within budget at ' +
                  discountCeiling +
                  '% discount, up to ' +
                  num(capacity) +
                  ' units for this term.',
                'Với chiết khấu ' +
                  discountCeiling +
                  '%, ngân sách đủ cho tối đa ' +
                  num(capacity) +
                  ' đơn vị trong kỳ hạn này.',
              )
            : t('Shorten the term or review the budget.', 'Rút ngắn kỳ hạn hoặc xem lại ngân sách.')}
        </small>
      )}
    </motion.div>
  )
}
function Stages({ v, rule }: { v?: Decision; rule: Rule }) {
  const quote = rule.method === 'quote'
  const i = v?.inputs
  const state = v?.phase
  const reviewed = state === 'completed' || state === 'approved' || state === 'signed'
  const signed = state === 'signed'
  const steps = quote
    ? [
        ['Customer Intelligence Agent', v?.subject ?? t('Customer profile', 'Hồ sơ khách hàng')],
        [
          'Lead Qualification Agent',
          i
            ? t('Budget', 'Ngân sách') + ' · ' + num(i.a) + ' ' + t('M VND', 'triệu đ')
            : t('Budget and requirements', 'Ngân sách và nhu cầu'),
        ],
        ['Sales Intelligence Agent', i?.need ?? t('Match the proposed solution', 'Đối chiếu giải pháp')],
        [
          'Product Configuration Agent',
          i
            ? i.sku + ' · ' + i.units + ' × ' + i.months + ' ' + t('months', 'tháng')
            : t('Product and term', 'Sản phẩm và kỳ hạn'),
        ],
        ['Pricing Agent', i ? num(v!.value) + ' VND' : t('Price and discount', 'Đơn giá và chiết khấu')],
        [
          'ERP Financial Agent',
          v
            ? num(v.details.margin!) + '% · ' + t('Margin', 'Biên lợi nhuận')
            : t('Margin and cost', 'Chi phí và biên lợi nhuận'),
        ],
        ['Proposal Generation Agent', t('Prepare proposal', 'Lập đề xuất')],
        [
          t('Human approval', 'Người phê duyệt'),
          state === 'rejected'
            ? statusName(state)
            : reviewed
              ? t('Approved', 'Đã duyệt')
              : t('Review quote and terms', 'Kiểm tra báo giá và điều khoản'),
        ],
        [
          'Sales Outreach Agent',
          reviewed
            ? i?.consent
              ? t('Draft ready', 'Đã có thư nháp')
              : t('No contact consent', 'Chưa đồng ý liên hệ')
            : t('Contact consent required', 'Cần sự đồng ý liên hệ'),
        ],
        [
          'Subscription Agent',
          signed ? v!.contract! : t('Signed contract required', 'Cần hợp đồng đã ký'),
        ],
      ]
    : [
        [t('Analyze', 'Phân tích'), v?.sourceName ?? rule.team],
        [t('Recommend', 'Đề xuất'), local(rule.title)],
        [t('Validate', 'Kiểm tra'), local(rule.formula)],
        [t('Approve', 'Duyệt'), rule.team],
        [t('Execute', 'Thực hiện'), rule.kind],
      ]
  const issue = v?.details.flags?.length ? (v.details.flags.includes('budget') ? 1 : 5) : -1
  const completed = !v
    ? 0
    : quote
      ? issue >= 0
        ? issue
        : signed
          ? 10
          : reviewed
            ? 9
            : 7
      : reviewed
        ? 5
        : 3
  return (
    <aside className="dcSteps">
      <h3>{quote ? 'Lead to Revenue' : t('Workflow', 'Quy trình')}</h3>
      <ol>
        {steps.map(([agent, detail], index) => {
          const done = index < completed && !(quote && index === 8 && !i?.consent)
          const active = state === 'waiting' && index === completed
          const rejected = (state === 'rejected' && index === completed) || index === issue
          const Icon = done ? Check : active ? Clock3 : rejected ? X : Circle
          return (
            <motion.li
              key={agent}
              data-state={done ? 'done' : active ? 'active' : rejected ? 'rejected' : 'next'}
              initial={false}
              animate={{ opacity: done || active || rejected ? 1 : 0.78 }}
            >
              <span>
                <Icon />
              </span>
              <div>
                <b>{agent}</b>
                <small>{detail}</small>
              </div>
            </motion.li>
          )
        })}
      </ol>
    </aside>
  )
}
function Confirmation({
  v,
  rule,
  send,
  busy,
}: {
  v: Decision
  rule: Rule
  send: Mutation
  busy: boolean
}) {
  const [ref, input] = useState('')
  const [verified, sign] = useState(false)
  const mail = useRef<HTMLTextAreaElement>(null)
  const [draft, display] = useState(false)
  const quote = !!v.details.sku
  const ids = v.objects.map((k) => k.split('-')[0])
  const expired = useExpired(v.approvalExpiresAt)
  const body = { runId: v.runId, revision: v.revision }
  return (
    <>
      <div className="dcBetween">
        <small className="dcBadge">{statusName(v.phase)}</small>
        <span className="dcCode" title={v.runId}>
          {v.runId.slice(0, 10)}
        </span>
      </div>
      <h2>{v.subject}</h2>
      <p>
        {localName(topicFor(v.topicId)!.title)} · {v.agent}
      </p>
      {quote && (
        <p>
          {v.inputs.need} · {v.details.product} · {v.inputs.units} × {v.inputs.months}{' '}
          {t('months', 'tháng')} · −{v.inputs.b}%
        </p>
      )}
      {quote && (
        <p>
          {t('Outreach consent', 'Đồng ý liên hệ')} ·{' '}
          {v.inputs.consent ? t('Yes', 'Có') : t('No', 'Không')}
        </p>
      )}
      <Result v={v} rule={rule} />
      {expired && (v.canReview || v.canSign) && (
        <p role="status">
          {t('Approval expired. Create a new proposal.', 'Phiếu hết hạn. Hãy tạo đề xuất mới.')}
        </p>
      )}
      {v.canReview && (
        <div className="dcButtons">
          <button
            disabled={busy || expired}
            className="dcPrimary"
            onClick={() => void send('approve', body)}
          >
            <Check />
            {t('Approve', 'Duyệt')}
          </button>
          <button disabled={busy} onClick={() => void send('reject', body)}>
            <X />
            {t('Reject', 'Từ chối')}
          </button>
        </div>
      )}
      {v.canSign && !expired && (
        <form
          className="dcSign"
          onSubmit={(e) => {
            e.preventDefault()
            void send('sign', { ...body, contract: ref, signed: verified })
          }}
        >
          <label>
            {t('Signed agreement reference', 'Mã hợp đồng đã ký')}
            <input
              placeholder="HD-2026-001"
              value={ref}
              required
              minLength={3}
              maxLength={48}
              onChange={(e) => input(e.target.value)}
            />
          </label>
          <label className="dcCheck">
            <input
              type="checkbox"
              required
              checked={verified}
              onChange={(e) => sign(e.target.checked)}
            />
            {t('I verified the signed contract.', 'Tôi đã kiểm tra hợp đồng có chữ ký.')}
          </label>
          <button className="dcPrimary" disabled={busy || !verified || !ref.trim()}>
            <ShieldCheck />
            {t('Create order, subscription and draft invoice', 'Tạo đơn hàng, thuê bao và hóa đơn nháp')}
          </button>
        </form>
      )}
      {!!ids.length && (
        <p className="dcMuted">
          {t('Created', 'Đã tạo')} · {ids.join(' · ')}
        </p>
      )}
      <div className="dcButtons">
        <button disabled={busy} onClick={() => void send('pdf', body)}>
          <Download />
          PDF
        </button>
        {ids.includes('DRAFT') && (
          <button onClick={() => display(!draft)}>
            <Mail />
            {t('Draft', 'Thư nháp')}
          </button>
        )}
      </div>
      {draft && (
        <div className="dcFields">
          <textarea
            ref={mail}
            aria-label={t('Draft', 'Thư nháp')}
            rows={5}
            defaultValue={
              t('Dear ', 'Kính gửi ') +
              v.subject +
              ',\n' +
              t('Please review the approved proposal for ', 'Mời quý khách xem đề xuất đã duyệt cho ') +
              v.details.product +
              ' · ' +
              num(v.value) +
              ' VND.\n' +
              t(
                'Please confirm your next available meeting time.',
                'Xin xác nhận thời gian trao đổi tiếp theo.',
              )
            }
          />
          <button
            onClick={() =>
              saveFile(
                'Fusion-' + v.runId + '.txt',
                mail.current?.value ?? '',
                'text/plain;charset=utf-8',
              )
            }
          >
            <Download />
            {t('Download draft', 'Tải thư nháp')}
          </button>
          <small>{t('Local preview only. No email sent.', 'Chỉ xem tại đây. Chưa gửi email.')}</small>
        </div>
      )}
      {v.history?.map((h) => (
        <small key={h.phase}>
          {new Date(h.at).toLocaleString(locale())} · {statusName(h.phase)}
        </small>
      ))}
    </>
  )
}
export function DecisionFlow({
  b,
  book,
  rule,
  topicId,
  active,
  onSave,
}: { topicId: string; active?: Decision } & Data) {
  const topic = topicFor(topicId)!
  const quote = rule.method === 'quote'
  const [preview, show] = useState<Decision>()
  const workflow = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (preview) workflow.current?.querySelector('.dcResult')?.scrollIntoView({ block: 'nearest' })
  }, [preview])
  const [busy, work] = useState(false)
  const [warning, warn] = useState('')
  const [key, pick] = useState(b.selected.id)
  const revision = active?.revision
  useEffect(() => {
    const container = workflow.current
    if (!container || !revision) return
    container.scrollTop = 0
    if (container.parentElement) container.parentElement.scrollTop = 0
  }, [revision])
  const record = b.records.find((r) => r.id === key) ?? b.selected
  const stock = rule.block === 'inventory'
  const { register, handleSubmit, setValue } = useForm<Inputs>({
    defaultValues: {
      subject: quote ? record.name : localName(topic.title),
      a: stock ? record.target : rule.values[0],
      b: stock ? record.stock : rule.values[1],
      ...(quote
        ? {
            sku: 'SAAS',
            units: 10,
            months: 12,
            need: t('Cloud and AI for business operations', 'AI và Cloud cho vận hành doanh nghiệp'),
            consent: false,
          }
        : {}),
    },
  })
  const v = active ?? preview
  async function send(operation: string, body: object) {
    if (busy) return
    work(true)
    warn('')
    try {
      const raw = await center(b, { ...body, operation })
      if (operation === 'pdf') {
        const bytes = Uint8Array.from(atob(z.string().parse(raw.pdf)), (s) => s.charCodeAt(0))
        const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
        const a = document.createElement('a')
        a.href = url
        a.download = 'Fusion-' + active?.runId + '.pdf'
        a.click()
        setTimeout(() => URL.revokeObjectURL(url), 2000)
        return
      }
      const data = decision.parse(raw)
      if (operation === 'preview') show(data)
      else onSave(data)
    } catch (e) {
      warn(failure(e))
    } finally {
      work(false)
    }
  }
  const submit = handleSubmit((inputs) => {
    if (!inputs.subject.trim() || (quote && !inputs.need?.trim())) return warn(failure(Error('422')))
    const body = { recordId: record.id, topicId, inputs, runId: id() }
    if (!offline()) return send('preview', body)
    try {
      show({
        ...body,
        ...simulation(rule, book, inputs),
        domain: b.domain,
        agent: topic.specialist,
        sourceName: record.name,
        subject: inputs.subject,
        block: rule.block,
        phase: 'preview',
        objects: [],
        revision: 0,
      })
    } catch (e) {
      warn(failure(e))
    }
  })
  return (
    <div className="dcLayout">
      <div className="dcWorkflow" ref={workflow}>
        <div className="dcContent">
          {active ? (
            <Confirmation v={active} rule={rule} send={send} busy={busy} />
          ) : (
            <>
              <h2>{local(rule.title)}</h2>
              <p className="dcMuted">{localName(topic.step)}</p>
              <form
                onSubmit={submit}
                onChange={() => {
                  show(undefined)
                  warn('')
                }}
              >
                <fieldset disabled={busy}>
                  <div className="dcGrid">
                    <label>
                      {t('Source record', 'Bản ghi nguồn')}
                      <select
                        value={record.id}
                        onChange={(e) => {
                          const r = b.records.find((r) => r.id === e.target.value)!
                          pick(r.id)
                          if (quote) {
                            setValue('subject', r.name)
                            setValue('consent', false)
                          }
                          if (stock) {
                            setValue('a', r.target!)
                            setValue('b', r.stock!)
                          }
                        }}
                      >
                        {b.records.map((r) => (
                          <option value={r.id} key={r.id}>
                            {label(r)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      {quote ? t('Customer', 'Khách hàng') : t('Request title', 'Tên yêu cầu')}
                      <input
                        required
                        maxLength={80}
                        {...register('subject', {
                          onChange: () => {
                            if (quote) setValue('consent', false)
                          },
                        })}
                      />
                    </label>
                  </div>
                  {quote && (
                    <>
                      <label>
                        {t('Business need', 'Nhu cầu kinh doanh')}
                        <input required maxLength={160} {...register('need')} />
                      </label>
                      <label>
                        {t('Product · VND per month', 'Sản phẩm · giá mỗi tháng')}
                        <select {...register('sku')}>
                          {Object.entries(book.products).map(([k, p]) => (
                            <option key={k} value={k}>
                              {p.name} · {num(p.price)} đ
                            </option>
                          ))}
                        </select>
                      </label>
                      <div className="dcGrid">
                        <label>
                          {t('Units', 'Số lượng')}
                          <input
                            type="number"
                            min={1}
                            max={10000}
                            required
                            {...register('units', { valueAsNumber: true })}
                          />
                        </label>
                        <label>
                          {t('Months', 'Số tháng')}
                          <input
                            type="number"
                            min={1}
                            max={60}
                            required
                            {...register('months', { valueAsNumber: true })}
                          />
                        </label>
                      </div>
                    </>
                  )}
                  <div className="dcGrid">
                    {rule.fields.map((s, i) => (
                      <label key={s}>
                        {local(s)}
                        {quote
                          ? i
                            ? ' (%)'
                            : t(' (M VND)', ' (triệu đ)')
                          : rule.unit.startsWith('M VND') || rule.method === 'margin'
                            ? t(' (M VND)', ' (triệu đ)')
                            : ''}
                        <input
                          required
                          min={quote && !i ? 1 : 0}
                          max={quote && i ? 50 : 100000000}
                          type="number"
                          {...register(i ? 'b' : 'a', { valueAsNumber: true })}
                        />
                      </label>
                    ))}
                  </div>
                  {quote && (
                    <label className="dcCheck">
                      <input type="checkbox" {...register('consent')} />
                      {t('Customer has agreed to outreach', 'Khách hàng đã đồng ý nhận liên hệ')}
                    </label>
                  )}
                  <small>
                    {quote
                      ? t(
                          'Discount ≤ 20% · Margin ≥ 20% · Within budget',
                          'Chiết khấu ≤ 20% · Biên lợi nhuận ≥ 20% · Trong ngân sách',
                        )
                      : local(rule.formula) +
                        ' · ' +
                        t(
                          'Check the example inputs before submitting',
                          'Kiểm tra số liệu ví dụ trước khi gửi',
                        )}
                  </small>
                  <div className="dcButtons">
                    {!preview && (
                      <button type="submit" className="dcPrimary">
                        <ShieldCheck />
                        {t('Analyze and validate', 'Phân tích và kiểm tra')}
                      </button>
                    )}
                    {preview && book.canSubmit && !preview.details.flags?.length && (
                      <button
                        type="button"
                        className="dcPrimary"
                        onClick={() =>
                          void send('submit', {
                            topicId,
                            runId: preview.runId,
                            stamp: preview.stamp,
                            recordId: preview.recordId,
                            inputs: preview.inputs,
                          })
                        }
                      >
                        <Send />
                        {t('Submit for approval', 'Gửi phê duyệt')}
                      </button>
                    )}
                    {preview && (
                      <button
                        type="button"
                        onClick={() =>
                          saveFile('Fusion-' + preview.block + '.json', JSON.stringify(preview, null, 2))
                        }
                      >
                        <Download />
                        {t('Export', 'Xuất')}
                      </button>
                    )}
                  </div>
                </fieldset>
              </form>
            </>
          )}
          {busy && <p role="status">{t('Checking…', 'Đang kiểm tra…')}</p>}
          {warning && <p role="alert">{warning}</p>}
          {!active && preview && <Result v={preview} rule={rule} />}
          {b.domain === 'talent' && (
            <small>
              {t(
                'Review requests only. Pay and hiring stay with authorized teams.',
                'Chỉ tạo phiếu rà soát. Lương và tuyển dụng do bộ phận có thẩm quyền xử lý.',
              )}
            </small>
          )}
        </div>
        <details className="dcTeam">
          <summary>
            {b.domain === 'cx' ? 'CX Supervisor Agent' : rule.team} · {rule.agents.length}{' '}
            {t('agents', 'tác tử')}
          </summary>
          {rule.agents.map((a) => (
            <div key={a}>
              <span>{a}</span>
              {a === topic.specialist && <Check />}
            </div>
          ))}
        </details>
      </div>
      <Stages rule={rule} v={v} />
    </div>
  )
}
