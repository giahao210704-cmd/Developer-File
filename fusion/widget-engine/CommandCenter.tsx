import { WidgetImport } from './Import'
import { useState, useEffect, useMemo, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'motion/react'
import {
  ArrowUpRight,
  RefreshCw,
  Maximize2,
  Search,
  Download,
  MessagesSquare,
  ChartNoAxesCombined,
  ChartColumn,
  ChevronRight,
  ChevronLeft,
} from 'lucide-react'
import { type Business, type Domain, t, offline, watchBusiness, useSaved } from '../business'
import { useStudio } from '../store'
import { pillar } from '../systemLink'
import { keywords, localName, topicFor } from '../areaData'
import { locale, tr } from '../locale'
import { deliveryFile } from '../framework'
import { saveFile, newMessage } from '../schema'
import { exportDocument } from '../../src/studio/runtime'
import { Window } from '../ui'
import { DecisionCenter } from '../DecisionCenter'
import { timing, useQuietMotion } from '../motion'
import fixture from '../../data/pillars.json'
import {
  permitted,
  readPanels,
  entry,
  sourceLabel,
  readInsight,
  title,
  csv,
  fmt,
  type Point,
  type Panel,
  type Reply,
} from './registry'
import { Renderer, PointDetails, status } from './Renderer'

const centerName = () => t('Command center', 'Trung tâm điều hành')
const compare = (d: Domain) =>
  ({
    erp: t('Operating cost', 'Chi phí hoạt động'),
    scm: t('Available inventory', 'Hàng khả dụng'),
    talent: t('Headcount', 'Nhân sự hiện có'),
    cx: t('Forecast', 'Dự báo'),
  })[d]
function overview(domain: Domain, panels: Panel[]) {
  const ids = {
    erp: ['erp.overview.revenue', 'erp.ap.invoice_queue', 'erp.overview.operating_profit'],
    scm: ['scm.demand.demand_forecast', 'scm.inventory.stock_level'],
    talent: ['hcm.planning.labor_demand', 'hcm.core.department_records', 'hcm.overview.headcount'],
    cx: ['cx.overview.revenue', 'cx.sales.sales_pipeline'],
  }[domain]
  return ids.slice(0, 2).flatMap((id) => panels.filter((p) => p.widgetId === id))
}
function period(p: Panel, months: number) {
  const kind = entry(p.widgetId).definition.config.chartType
  return kind === 'line' || kind === 'bar' ? { ...p, points: p.points.slice(-months) } : p
}
export function ConversationWidget({
  reply,
  show,
  b,
}: {
  reply: Reply
  show: (key: string) => void
  b: Business
}) {
  const id = reply.widget.widgetId
  // Refresh the bounded read, never resend a prompt, create a proposal, or change chat history.
  const enabled = !offline() && b.allowed && !b.error && !b.retrying && !b.loading
  const insight = useQuery({
    queryKey: [
      'chat-widget',
      b.domain,
      b.site,
      b.scopeKey,
      b.app.id,
      b.version,
      b.selected.id,
      b.stateRevision,
      id,
      locale(),
      reply.text,
    ],
    queryFn: ({ signal }) => readInsight(b, id, signal),
    initialData: reply.stateRevision === b.stateRevision ? reply : undefined,
    staleTime: 5000,
    retry: false,
    gcTime: 0,
    enabled,
  })
  const refresh = insight.refetch
  useEffect(() => {
    if (enabled) return watchBusiness(b.domain, () => void refresh(), b.site)
  }, [enabled, b.domain, b.site, refresh])
  if (insight.isError || (!enabled && !offline()))
    return (
      <button className="bizSolid" disabled={!enabled} onClick={() => void refresh()}>
        {t('Unable to verify data. Retry', 'Chưa xác minh được dữ liệu. Thử lại')}
      </button>
    )
  if (!insight.data) return <small role="status">{tr('Loading')}</small>
  const p = insight.data.widget
  const def = entry(p.widgetId).definition
  return (
    <article className="weChat wePalette" data-widget={p.widgetId}>
      <button className="weChatOpen" onClick={() => show(p.widgetId)}>
        <span>{title(def)}</span> <ArrowUpRight size={16} />
      </button>
      <small>{sourceLabel(p.source, p.reviewed)}</small>
      {insight.data.text !== reply.text && (
        <p role="status">
          {t('Updated', 'Đã cập nhật')} · {insight.data.text}
        </p>
      )}
      <Renderer
        panel={p}
        comparison={compare(entry(p.widgetId).group.domain)}
        trend={p.patternId === 'cardWidget' && p.points.length > 1}
        select={() => show(p.widgetId)}
      />
    </article>
  )
}

function Detail({
  b,
  onReview,
  panel,
  point,
  ask,
  close,
  months,
}: {
  b: Business
  panel: Panel
  point?: Point
  ask: (q: string) => boolean
  close: () => void
  onReview: () => void
  months: number
}) {
  const { definition: def, group } = entry(panel.widgetId)
  const [tab, view] = useState('CSV')
  const [busy, wait] = useState(false)
  const [error, fail] = useState(false)
  const [pointIndex, inspect] = useState(() =>
    point
      ? Math.max(
          0,
          panel.points.findIndex((p) => p.label === point.label && p.target === point.target),
        )
      : panel.points.findIndex((p) => p.recordId === b.selected.id) >= 0
        ? panel.points.findIndex((p) => p.recordId === b.selected.id)
        : panel.points.length - 1,
  )
  const focus = panel.points[pointIndex]
  const [count, setCount] = useState('')
  const stock = panel.widgetId === 'scm.inventory.stock_level'
  const target = b.records.find((r) => r.id === focus?.recordId)
  const canCount =
    stock &&
    target &&
    panel.source === 'workspace' &&
    !target.transactionId &&
    b.canEdit &&
    !offline() &&
    b.app.askEnabled !== false
  const available = !['missing', 'invalid', 'stale'].includes(panel.source)
  const [draft, edit] = useState(() =>
    [
      title(def) + ' · ' + sourceLabel(panel.source, panel.reviewed),
      ...panel.points.map((p) =>
        [
          p.label,
          p.detail,
          p.target,
          fmt(p.value, def.config.unit),
          p.baseline !== undefined ? fmt(p.baseline, def.config.unit) : '',
          p.status ? status(p) : '',
        ]
          .filter(Boolean)
          .join(' · '),
      ),
      localName(group.advice),
    ].join('\n'),
  )
  async function download() {
    wait(true)
    fail(false)
    try {
      if (!offline()) {
        const [fresh] = await readPanels(b, new AbortController().signal, panel.widgetId, 'export')
        if (JSON.stringify(period(fresh, months)) !== JSON.stringify(panel)) throw Error('Data changed')
      }
      if (tab === 'CSV') saveFile(panel.widgetId + '.csv', csv(panel, def), 'text/csv;charset=utf-8')
      else if (tab === 'PDF' || tab === 'PowerPoint')
        await exportDocument(
          { id: panel.widgetId, name: title(def), format: tab, recipient: '', instruction: '' },
          draft,
        )
      else {
        const file = deliveryFile(newMessage(tab === 'Email' ? 'Email' : 'Text', title(def), ''), draft)
        saveFile(file.name, file.payload, file.mime)
      }
    } catch {
      fail(true)
    } finally {
      wait(false)
    }
  }
  return (
    <Window title={title(def)} close={close} wide>
      <div className="weDialog wePalette">
        <div className="weSource">
          {def.workspace} · {localName(group.title)} · {sourceLabel(panel.source, panel.reviewed)}
          {panel.revision && (
            <>
              {' '}
              · {t('Revision', 'Phiên bản')} {panel.revision}
            </>
          )}
          {panel.validUntil && (
            <>
              {' '}
              · {t('Expires', 'Hết hạn')} {new Date(panel.validUntil * 1000).toLocaleString(locale())}
            </>
          )}
        </div>
        <div className="weDetailGrid">
          <div>
            <div className="weZoom">
              <Renderer
                panel={panel}
                trend={def.patternId === 'cardWidget'}
                select={(p) => {
                  setCount('')
                  inspect(panel.points.indexOf(p))
                }}
                comparison={
                  group.id === 'overview' || panel.widgetId === 'scm.demand.demand_forecast'
                    ? compare(b.domain)
                    : undefined
                }
              />
            </div>
            {focus && (
              <>
                <select
                  value={panel.points.indexOf(focus)}
                  aria-label={t('Data point', 'Điểm dữ liệu')}
                  onChange={(e) => {
                    setCount('')
                    inspect(+e.target.value)
                  }}
                >
                  {panel.points.map((p, i) => (
                    <option key={i} value={i}>
                      {p.label} {p.target ? ' → ' + p.target : ''}
                    </option>
                  ))}
                </select>
                <PointDetails p={focus} def={def} />
              </>
            )}
          </div>
          <aside>
            <strong>{topicFor(def.topicId)?.specialist}</strong>
            {available && <p>{localName(group.advice)}</p>}
            {canCount && (
              <form
                className="weCount"
                onSubmit={(event) => {
                  event.preventDefault()
                  if (
                    target &&
                    count &&
                    ask(
                      t(
                        'Set stock for ' + target.id + ' to ',
                        'Đổi tồn kho của ' + target.id + ' thành ',
                      ) + count,
                    )
                  )
                    close()
                }}
              >
                <label>
                  {t('Physical count', 'Số lượng kiểm kê')} · {target.id}
                  <input
                    type="number"
                    min={0}
                    max={1000000}
                    step={1}
                    required
                    value={count}
                    placeholder={String(target.stock)}
                    onChange={(e) => setCount(e.target.value)}
                  />
                </label>
                <button
                  className="weAction"
                  type="submit"
                  disabled={b.busy || !count || Number(count) === target.stock}
                >
                  {t('Review adjustment', 'Xem điều chỉnh')}
                </button>
              </form>
            )}
            {b.app.askEnabled !== false && def.actions.includes('request_analysis') && (
              <button
                className="weAction"
                onClick={() => {
                  if (
                    ask(
                      t('Analyze widget ', 'Phân tích widget ') +
                        title(def) +
                        (target ? ' ' + (b.domain === 'scm' ? target.id : target.name) : ''),
                    )
                  )
                    close()
                }}
              >
                <MessagesSquare size={16} />
                Ask Oracle
              </button>
            )}
            {available && panel.source !== 'database' && def.actions.includes('review_action') && (
              <DecisionCenter b={target ? { ...b, selected: target } : b} topicId={def.topicId} />
            )}
            {b.canImport &&
              b.canStart &&
              !offline() &&
              (canCount ||
                ((panel.source === 'sample' || panel.reviewed) &&
                  !['erp.ap.invoice_queue', 'cx.cpq.quotations'].includes(panel.widgetId))) && (
                <WidgetImport
                  key={stock ? target?.id : b.selected.id}
                  b={b}
                  panel={panel}
                  target={stock && target ? target : b.selected}
                  onReview={() => {
                    close()
                    onReview()
                  }}
                />
              )}
            {def.actions.includes('export_report') && panel.points.length > 0 && (
              <>
                <label>
                  {t('Export & communications', 'Xuất và trao đổi')}
                  <select value={tab} onChange={(e) => view(e.target.value)}>
                    {['CSV', 'Email', 'SMS', 'PDF', 'PowerPoint'].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                {tab !== 'CSV' && (
                  <textarea
                    rows={6}
                    aria-label={t('Draft', 'Bản nháp')}
                    value={draft}
                    onChange={(e) => edit(e.target.value)}
                  />
                )}
                <button
                  className="weAction"
                  disabled={busy || (!draft.trim() && tab !== 'CSV')}
                  onClick={download}
                >
                  <Download size={16} />
                  {tab === 'Email' || tab === 'SMS'
                    ? t('Download draft', 'Tải bản nháp')
                    : t('Download', 'Tải xuống')}{' '}
                  · {tab}
                </button>
                {error && (
                  <p role="alert">
                    {t(
                      'Could not verify the data. Refresh and retry.',
                      'Không xác minh được số liệu. Làm mới và thử lại.',
                    )}
                  </p>
                )}
              </>
            )}
          </aside>
        </div>
      </div>
    </Window>
  )
}
type Props = {
  onReview: () => void
  b: Business
  navAsk: ReactNode
  toolbar: ReactNode
  choose: (n: number) => void
  ask: (q: string) => boolean
  initial: string
  exit: () => void
}
export function CommandCenter({ b, onReview, navAsk, toolbar, choose, ask, initial, exit }: Props) {
  const quiet = useQuietMotion()
  const role = useStudio((s) => s.role)
  const candidates = useMemo(() => permitted(b, role), [b, role])
  const key = b.key + '.widgets.' + b.app.id + '.' + (b.scopeKey ?? '')
  const [active, setActive] = useSaved(key + '.group', 'overview')
  const [months, range] = useSaved(key + '.period', 6)
  const [filter, search] = useState('')
  const [focus, inspect] = useState<{ id: string; point?: Point } | undefined>(
    initial ? { id: initial } : undefined,
  )
  const query = useQuery({
    queryKey: [
      'widgets',
      b.key,
      b.app.id,
      b.version,
      b.scopeKey,
      b.domain,
      b.site,
      b.selected.id,
      b.stateRevision,
      role,
      locale(),
    ],
    enabled: !!candidates.length && !b.error && !b.retrying && !b.loading,
    queryFn: ({ signal }) => readPanels(b, signal),
    refetchInterval:
      offline() || !candidates.length
        ? false
        : Math.min(...candidates.flatMap((g) => g.widgets.map((d) => d.config.refreshInterval))) * 1000,
    staleTime: 0,
    gcTime: 0,
    retry: (count, error) => count < 1 && error.message !== tr('Access restricted'),
  })
  const refresh = query.refetch
  const watch =
    !query.isError &&
    !!candidates.length &&
    !offline() &&
    !b.retrying &&
    !b.error &&
    !b.loading &&
    !b.busy
  useEffect(() => {
    if (watch) return watchBusiness(b.domain, () => void refresh(), b.site)
  }, [watch, b.domain, b.site, refresh])
  useEffect(() => {
    const expiry = Math.min(
      ...(query.data ?? []).flatMap((p) =>
        p.validUntil && p.source === 'database' ? [p.validUntil * 1000] : [],
      ),
    )
    if (!Number.isFinite(expiry) || expiry - Date.now() > 2147483000) return
    const timeout = window.setTimeout(() => void refresh(), Math.max(500, expiry - Date.now() + 50))
    return () => window.clearTimeout(timeout)
  }, [query.data, refresh])
  const panels = useMemo(
    () => query.data?.filter((p) => candidates.includes(entry(p.widgetId).group)) ?? [],
    [query.data, candidates],
  )
  const allowed = query.data
    ? candidates.filter((g) => panels.some((p) => entry(p.widgetId).group === g))
    : candidates
  const group = allowed.find((g) => g.id === active) ?? allowed[0]
  const q = keywords(filter)
  const showing = panels.filter((p) => {
    const { group: g, definition: w } = entry(p.widgetId)
    return q ? keywords([w.title, w.vi, ...g.title, w.agent.id].join(' ')).includes(q) : g === group
  })
  const hero = !q && group?.id === 'overview'
  const extras = hero ? overview(b.domain, panels) : []
  const selected = panels.find((p) => p.widgetId === focus?.id)
  const position = allowed.indexOf(group)
  function switchGroup(next: string) {
    search('')
    setActive(next)
    inspect(undefined)
  }
  function tile(raw: Panel, i: number, trend = false) {
    const p = period(raw, months)
    const def = entry(p.widgetId).definition
    const small = !q && hero && !trend && i < 4
    const heading = title(def)
    const open = (point?: Point) => {
      if (def.actions.includes('view_details')) inspect({ id: p.widgetId, point })
    }
    return (
      <motion.article
        className={'weTile ' + (small ? 'weKPI' : '')}
        data-widget={p.widgetId}
        data-pattern={p.patternId}
        key={(trend ? 'trend' : '') + p.widgetId}
        initial={quiet ? false : { opacity: 0, y: 5 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          duration: def.animation.duration / 1000,
          delay: quiet ? 0 : Math.min(3, i) * 0.035,
          ease: timing.ease,
        }}
      >
        <header>
          <button onClick={() => open()}>
            <span>{heading}</span>
            <Maximize2 size={14} />
          </button>
        </header>
        <div className="weContent" tabIndex={0} aria-label={heading} role="region">
          <Renderer
            panel={p}
            trend={trend}
            comparison={
              trend ||
              p.widgetId === 'scm.demand.demand_forecast' ||
              p.widgetId === 'cx.overview.revenue'
                ? compare(b.domain)
                : undefined
            }
            select={(point) => open(point)}
          />
        </div>
        {!small && (
          <footer>
            <span>{sourceLabel(p.source, p.reviewed)}</span>
            <button onClick={() => open()}>
              <span>{t('Details', 'Chi tiết')}</span> <ChevronRight size={13} />
            </button>
          </footer>
        )}
      </motion.article>
    )
  }
  const summary = () => {
    const last = (key: string) => panels.find((p) => p.widgetId === key)?.points.at(-1)
    const inventory = panels.find((p) => p.widgetId === 'scm.inventory.stock_level')?.points
    const demand = last('hcm.planning.labor_demand')
    const sales = last('cx.overview.revenue')
    const revenue = last('erp.overview.revenue')
    if (
      hero &&
      b.domain === 'scm' &&
      inventory?.length &&
      inventory.every((p) => p.baseline !== undefined)
    ) {
      const count = inventory.filter((p) => p.value < p.baseline!).length
      return t(count + ' items below the reorder point. ', count + ' mặt hàng dưới điểm đặt lại. ')
    }
    if (hero && demand && demand.baseline !== undefined && demand.value > demand.baseline) {
      const gap = fmt(demand.value - demand.baseline, 'n')
      return t('Capacity gap of ' + gap + ' people. ', 'Dự kiến thiếu ' + gap + ' người. ')
    }
    if (hero && sales && sales.baseline !== undefined)
      return t('Forecast ', 'Dự báo ') + fmt(sales.baseline, 'M') + '. '
    if (hero && revenue && revenue.baseline !== undefined)
      return t('Operating cost ', 'Chi phí hoạt động ') + fmt(revenue.baseline, 'M') + '. '
    return ''
  }
  const sources = [...new Set(showing.map((p) => sourceLabel(p.source, p.reviewed)))]
  return (
    <div className="weCenter wePalette">
      <div className="weTop">
        <div className="weTitle">
          <div>
            <button onClick={exit}>
              <ChevronLeft size={14} />
              <span>{t('Workspace', 'Không gian làm việc')}</span>
            </button>
            <h1>
              {pillar[b.domain]} · {centerName()}
            </h1>
          </div>
          <div className="bizQuick">{toolbar}</div>
        </div>
        <div className="wePrompt">
          {navAsk}
          {b.scopeKey && (
            <select
              aria-label={t('Record', 'Bản ghi')}
              value={b.selected.id}
              onChange={(e) => b.pick(e.target.value)}
            >
              {b.records.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          )}
          {b.domain === 'scm' && (
            <select
              aria-label={t('Warehouse', 'Kho')}
              value={b.site}
              onChange={(e) => choose(+e.target.value)}
            >
              {fixture.sites.map((s, i) => (
                <option key={s.code} value={i}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
        </div>
        {group && (
          <div className="weControls">
            <select
              aria-label={t('Widget group', 'Nhóm widget')}
              value={group.id}
              onChange={(e) => switchGroup(e.target.value)}
            >
              {allowed.map((g, i) => (
                <option key={g.id} value={g.id}>
                  {i + 1}. {localName(g.title)}
                </option>
              ))}
            </select>
            <button
              aria-label={t('Previous group', 'Nhóm trước')}
              disabled={!position}
              onClick={() => switchGroup(allowed[position - 1].id)}
            >
              <ChevronLeft size={16} />
            </button>
            <button
              aria-label={t('Next group', 'Nhóm sau')}
              disabled={position === allowed.length - 1}
              onClick={() => switchGroup(allowed[position + 1].id)}
            >
              <ChevronRight size={16} />
            </button>
            <label>
              <Search size={15} />
              <input
                type="search"
                value={filter}
                aria-label={t('Find a widget', 'Tìm widget')}
                placeholder={
                  t('Search', 'Tìm') +
                  ' ' +
                  (query.data ? panels.length : allowed.flatMap((g) => g.widgets).length) +
                  ' widget'
                }
                onChange={(e) => search(e.target.value)}
              />
            </label>
            <select
              aria-label={t('Trend period', 'Khoảng thời gian')}
              value={months}
              onChange={(e) => range(+e.target.value)}
            >
              {[3, 6].map((n) => (
                <option value={n} key={n}>
                  {n} {t('periods', 'kỳ')}
                </option>
              ))}
            </select>
            <button
              aria-label={t('Refresh', 'Làm mới')}
              disabled={query.isFetching}
              onClick={() => void query.refetch()}
            >
              <RefreshCw className={query.isFetching && !quiet ? 'spin' : ''} size={15} />
            </button>
          </div>
        )}
      </div>
      {!group || query.error?.message === tr('Access restricted') ? (
        <p>{t('Access restricted', 'Truy cập bị giới hạn')}</p>
      ) : query.isError || b.error || b.retrying ? (
        <button
          className="weError"
          onClick={() => {
            void b.send('load')
            void query.refetch()
          }}
        >
          {t('Data unavailable. Retry', 'Dữ liệu chưa sẵn sàng. Thử lại')}
        </button>
      ) : query.isPending ? (
        <div role="status" className="weSkeleton">
          {t('Loading data…', 'Đang tải dữ liệu…')}
        </div>
      ) : (
        <motion.div
          className="weScroll"
          key={q ? 'find' : group.id}
          initial={quiet ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: timing.panel }}
        >
          {!q && b.app.summary && (
            <div className="weNote">
              <ChartNoAxesCombined size={20} />
              <div>
                <strong>
                  {group.widgets[0].agent.id} · {localName(group.title)}
                </strong>
                <p>
                  {summary()}
                  {localName(group.advice)}
                </p>
              </div>
              <small>{sources.join(' · ')}</small>
            </div>
          )}
          {q && (
            <p className="weResults">
              {showing.length} {t('results', 'kết quả')}
            </p>
          )}
          <div className={'weGrid ' + (hero ? 'weNumbers' : '')}>
            {showing.map((p, i) => tile(p, i))}
          </div>
          {extras.length > 0 && (
            <div className="weGrid weCharts">
              {extras.map((p, i) =>
                tile(
                  p,
                  4 + i,
                  i === 0 &&
                    p.patternId !== 'sankeyWidget' &&
                    ['cardWidget', 'chartWidget'].includes(p.patternId) &&
                    entry(p.widgetId).definition.config.chartType !== 'pie',
                ),
              )}
            </div>
          )}
          {hero && (
            <div className="weLinks">
              {allowed.slice(1).map((g) => (
                <button key={g.id} onClick={() => switchGroup(g.id)}>
                  <ChartColumn size={14} />
                  {localName(g.title)}
                  <ChevronRight size={14} />
                </button>
              ))}
            </div>
          )}
        </motion.div>
      )}
      {selected && !query.isError && !b.error && !b.retrying && (
        <Detail
          onReview={onReview}
          key={[
            selected.widgetId,
            b.selected.id,
            selected.revision,
            selected.source,
            b.stateRevision,
          ].join('.')}
          b={b}
          months={months}
          panel={period(selected, months)}
          point={focus?.point}
          ask={ask}
          close={() => inspect(undefined)}
        />
      )}
    </div>
  )
}
