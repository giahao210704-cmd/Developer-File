import { EditCard } from './RecordChange'
import type { RecordChange } from './areaData'
import { topicFor } from './areaData'
import { useEffect, useRef, useState } from 'react'
import { Check, Plus, Workflow, ChevronDown } from 'lucide-react'
import {
  areas,
  analysisSchema,
  displayTotal,
  localName,
  patterns,
  patternName,
  pointName,
  postArea,
  unitLabel,
  type Context,
  type Advice,
  type Analysis,
  type Series,
  type Pattern,
} from './areaData'
import { canReadLayer, pillar } from './systemLink'
import { type App, type Widget, check, makeWidget } from './schema'
import { applicableMessages, governedAction } from './framework'
import { locale, phrase, tr } from './locale'
import { edit, set, audit, notify, useStudio, go } from './store'

export function LayerDisplay({
  domain,
  value,
  kind,
  pick,
  compact = false,
}: {
  domain: Context['domain']
  value: Series
  kind: Widget['kind']
  pick?: (id: string) => void
  compact?: boolean
}) {
  const area = areas(domain).find((a) => a.id === value.layerId)
  if (!area) return null
  const peak = Math.max(1, ...value.series.map((v) => Math.abs(v.value)))
  const fmt = new Intl.NumberFormat(locale(), { maximumFractionDigits: 2 })
  const bars = ['Bar Chart', 'Area Chart', 'Line Chart'].includes(kind)
  return (
    <div className="areaView" data-bars={bars} data-compact={compact} data-layer={area.id}>
      <div className="areaMetric">
        <span>{localName(area.metric)}</span>
        <strong>{displayTotal(value)}</strong>
        {value.sample && <small>{phrase('Illustrative', 'Minh họa', 'サンプル', 'توضيحي')}</small>}
      </div>
      {!value.series.length ? (
        <small>{tr('No data')}</small>
      ) : (
        kind !== 'KPI Card' && (
          <div role="list" className="areaRows">
            {value.series.map((v, i) => {
              const id = v.recordId
              const body = (
                <>
                  <span>{pointName(v.label)}</span>
                  <b>
                    {fmt.format(v.value)} {unitLabel(value)}
                  </b>
                  {bars && (
                    <span className="areaBars chart" aria-hidden="true">
                      <svg width="100%" height="4">
                        <rect width={(100 * Math.abs(v.value)) / peak + '%'} height="4" rx="2" />
                      </svg>
                    </span>
                  )}
                </>
              )
              return (
                <div role="listitem" key={id ?? i}>
                  {id && pick ? (
                    <button type="button" className="areaRow" onClick={() => pick(id)}>
                      {body}
                    </button>
                  ) : (
                    <div className="areaRow">{body}</div>
                  )}
                </div>
              )
            })}
          </div>
        )
      )}
    </div>
  )
}

const scenarios = ['normal', 'missing', 'failure', 'unexpected'] as const
const scenarioNames = () => [
  phrase('Valid data', 'Đủ dữ liệu', '正常', 'بيانات صحيحة'),
  phrase('Missing data', 'Thiếu dữ liệu', 'データ不足', 'بيانات ناقصة'),
  phrase('Failed action', 'Thao tác lỗi', '処理失敗', 'فشل الإجراء'),
  phrase('Out of scope', 'Ngoài phạm vi', '対象外', 'خارج النطاق'),
]
function statusText(s: string) {
  return (
    (
      {
        ready: phrase('Ready', 'Sẵn sàng', '準備完了', 'جاهز'),
        needsData: phrase('Stop', 'Dừng', '停止', 'توقف'),
        handoff: phrase(
          'Retry, then refer',
          'Thử lại rồi chuyển xử lý',
          '再試行後、引き継ぎ',
          'إعادة المحاولة ثم إحالة',
        ),
        unsupported: phrase('Decline', 'Từ chối', '拒否', 'رفض'),
        noAction: phrase('No action', 'Không cần xử lý', '対応不要', 'لا إجراء'),
      } as Record<string, string>
    )[s] || s
  )
}
export function areaWidget(domain: Context['domain'], answer: Advice) {
  const a = areas(domain).find((a) => a.id === answer.widget.layerId)!
  const w = makeWidget(a.agent, answer.widget.patternId, localName(a.title))
  const topic = topicFor(answer.topicId)
  if (topic) {
    w.topicId = topic.id
    w.title = localName(topic.title)
  }
  w.layerId = a.id
  w.height = 320
  w.span = 12
  return w
}
export function LayerAnswer({
  app,
  answer,
  ctx,
  onSaved,
  submitChange,
}: {
  app: App
  answer: Advice
  ctx: Context
  onSaved?: (id: string) => void
  submitChange?: (change: RecordChange) => void
}) {
  const role = useStudio((s) => s.role)
  const draft = useStudio((s) => s.app)
  const [pattern, choose] = useState<Pattern>(answer.analysis.pattern)
  const area = areas(ctx.domain).find((a) => a.id === answer.widget.layerId)!
  const [job, name] = useState(
    area.id === 'inventory'
      ? phrase(
          'Review replenishment needs',
          'Rà soát nhu cầu bổ sung hàng',
          '補充量を確認',
          'مراجعة احتياجات التجديد',
        )
      : localName(area.metric),
  )
  const [results, show] = useState<Analysis[]>([])
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  const [saved, remember] = useState('')
  const task = useRef<AbortController | null>(null)
  useEffect(() => () => task.current?.abort(), [])
  const pinned = draft.widgets.find((w) => w.id === saved)
  if (
    (app.business && app.business !== ctx.domain) ||
    !canReadLayer(app, areaWidget(ctx.domain, answer), role)
  )
    return null
  if (answer.modelResult) {
    const result = answer.modelResult
    const title = {
      scenario: ['Scenario', 'Kịch bản'],
      records: ['Workspace', 'Bản ghi'],
      needsData: ['Check inputs', 'Kiểm tra dữ liệu'],
      retrieval: ['Local catalog', 'Danh mục nội bộ'],
      unavailable: ['Integration required', 'Cần tích hợp'],
    }
    return (
      <section className="areaReply modelResult">
        <header>
          <strong>{result.name}</strong>
          <small>{localName(title[result.status])}</small>
        </header>
        {result.values.length > 0 && (
          <dl>
            {result.values.map(([k, v], i) => (
              <div key={i}>
                <dt>{k}</dt>
                <dd>{v.toLocaleString(locale(), { maximumFractionDigits: 4 })}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>
    )
  }
  if (answer.change)
    return (
      <EditCard
        key={answer.stateRevision + answer.recordId + answer.change.field + String(answer.change.after)}
        answer={answer}
        ctx={ctx}
        appId={app.id}
        submit={submitChange}
      />
    )
  const editable =
    !answer.restricted &&
    !answer.calculation &&
    answer.canDesign &&
    draft.id === app.id &&
    draft.business === ctx.domain
  const expected = [['ready', 'noAction'], ['needsData'], ['handoff'], ['unsupported']]
  const passed = results.length === 4 && results.every((r, i) => expected[i].includes(r.status))
  async function test() {
    const controller = new AbortController()
    task.current = controller
    wait(true)
    warn('')
    show([])
    try {
      const list = await Promise.all(
        scenarios.map(async (scenario) => {
          const result = await postArea(
            ctx,
            { command: 'evaluate', scenario, pattern, topicId: answer.topicId, layerId: area.id },
            controller.signal,
          )
          const item = analysisSchema.parse(result.analysis)
          if (
            item.pattern !== pattern ||
            item.scenario !== scenario ||
            result.layerId !== area.id ||
            result.stateRevision !== answer.stateRevision
          )
            throw Error(
              phrase(
                'Data changed. Ask again.',
                'Dữ liệu đã thay đổi. Hãy hỏi lại.',
                'データが更新されました。再質問してください。',
                'تغيرت البيانات. اسأل مجدداً.',
              ),
            )
          return item
        }),
      )
      if (controller.signal.aborted) return
      show(list)
      audit(
        'Workflow test',
        [ctx.domain, area.id, pattern, ...list.map((r) => r.status)].join(' · '),
        app.id,
      )
    } catch (e) {
      if (!controller.signal.aborted) warn(e instanceof Error ? e.message : tr('Failed'))
    } finally {
      if (!controller.signal.aborted) wait(false)
    }
  }
  function save(withFlow: boolean) {
    if (!editable || draft !== useStudio.getState().app || (withFlow && (!passed || !job.trim()))) return
    const w = pinned ? { ...pinned } : areaWidget(ctx.domain, answer)
    if (!canReadLayer(draft, w, role)) return notify(tr('Access restricted'))
    const patch: Partial<App> = {}
    if (withFlow) {
      const action = governedAction(job.trim(), ctx.domain === 'erp' ? 'CFO' : 'COO')
      action.nodes.forEach((n) => {
        n.agent = w.agent
      })
      action.nodes[1].title = patternName(pattern) + ' · ' + localName(area.metric)
      w.pattern = pattern
      w.actionId = action.id
      patch.actions = [...(draft.actions ?? []), action]
    }
    const first = applicableMessages(draft, w)[0]
    if (first && !w.outreach) w.outreach = { mode: 'App-defined', messageId: first.id }
    patch.widgets = pinned
      ? draft.widgets.map((prev) => (prev.id === w.id ? w : prev))
      : [...draft.widgets, w]
    const issues = check({ ...draft, ...patch })
    if (issues.length) return warn(issues[0])
    edit(patch)
    set({ selected: w.id, agent: w.agent })
    remember(w.id)
    onSaved?.(w.id)
  }
  return (
    <section className="areaReply" aria-label={localName(area.title)}>
      <header>
        <strong>{localName(topicFor(answer.topicId)?.title ?? area.title)}</strong>
        {answer.specialist && <small>{answer.specialist}</small>}
        {answer.provider !== 'local' && <small>{answer.provider.toUpperCase()}</small>}
      </header>
      {!answer.restricted && (
        <LayerDisplay domain={ctx.domain} value={answer.widget} kind={answer.widget.patternId} compact />
      )}
      {!draft.business && draft.id === app.id && answer.canDesign && (
        <div className="areaButtons">
          <button onClick={() => edit({ business: ctx.domain })}>
            {phrase('Link draft to', 'Liên kết bản nháp với', '下書きをリンク', 'ربط المسودة مع')}{' '}
            {pillar[ctx.domain]}
          </button>
        </div>
      )}
      {editable && (
        <div className="areaButtons">
          {!pinned ? (
            <button onClick={() => save(false)}>
              <Plus />
              <span>{phrase('Add to draft', 'Thêm vào bản nháp', '下書きに追加', 'إضافة للمسودة')}</span>
            </button>
          ) : (
            <button
              onClick={() => {
                go('builder')
                set({ selected: pinned.id, agent: pinned.agent })
              }}
            >
              <Check />
              <span>{tr('Edit in Builder')}</span>
            </button>
          )}
        </div>
      )}
      {!answer.restricted && !answer.calculation && (editable || answer.canStart) && (
        <details
          className="areaPlan"
          onToggle={(e) => {
            if (e.currentTarget.open) e.currentTarget.scrollIntoView({ block: 'nearest' })
          }}
        >
          <summary>
            <Workflow />
            <span>
              {tr('Workflow')} · {patternName(pattern)}
            </span>
            <ChevronDown />
          </summary>
          <label>
            {phrase('Outcome', 'Kết quả cần đạt', '目標', 'النتيجة')}
            <input
              value={job}
              maxLength={80}
              readOnly={!editable || !!pinned?.actionId}
              onChange={(e) => name(e.target.value)}
            />
          </label>
          <label>
            {phrase('Analysis', 'Phân tích', '分析', 'تحليل')}
            <select
              disabled={busy || !!pinned?.actionId}
              value={pattern}
              onChange={(e) => {
                choose(e.target.value as Pattern)
                show([])
                warn('')
              }}
            >
              {patterns.map((p) => (
                <option key={p} value={p}>
                  {patternName(p)}
                </option>
              ))}
            </select>
          </label>
          <small>
            {phrase(
              'Read and summarize automatically. Wait for human approval before preparing a brief.',
              'Tự đọc và tổng hợp. Chờ người duyệt trước khi lập bản tin.',
              '自動で読み取り、要約します。承認後に下書きを作成します。',
              'قراءة وتلخيص تلقائي. انتظر الموافقة قبل إعداد المسودة.',
            )}
          </small>
          {results.map((r, i) => (
            <div className="areaTest" key={r.scenario}>
              <span>{scenarioNames()[i]}</span>
              <b>{statusText(r.status)}</b>
              {i === 0 && <small>{r.elapsedMs} ms</small>}
            </div>
          ))}
          <div className="areaButtons">
            <button disabled={busy} onClick={test}>
              {busy ? tr('Running') : tr('Test')}
            </button>
            {editable && !pinned?.actionId && (
              <button disabled={!passed || !job.trim() || busy} onClick={() => save(true)}>
                {phrase('Save workflow', 'Lưu quy trình', '保存', 'حفظ سير العمل')}
              </button>
            )}
            {pinned?.actionId && <button onClick={() => go('actions')}>{tr('Action Editor')}</button>}
          </div>
        </details>
      )}
      {error && <small role="alert">{error}</small>}
    </section>
  )
}
