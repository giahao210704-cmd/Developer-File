import { defaultArea } from './areaData'
import { useState } from 'react'
import {
  Bot,
  ChartNoAxesCombined,
  ChevronRight,
  Database,
  GitBranch,
  LayoutGrid,
  Mail,
  MessageCircle,
  Pencil,
  Plus,
  Rows3,
  ShieldCheck,
  Workflow,
  X,
} from 'lucide-react'
import { type Business, departments, label, offline, t } from './business'
import { phrase, tr, locale } from './locale'
import { canReadLayer, pillar, businessValue } from './systemLink'
import { go, modal, set, useStudio, runWorkflow } from './store'
import { editSection } from './WorkspaceSections'
import type { Context, Mode } from './BusinessWorkspace'

const modes = [
  ['summary', Rows3],
  ['widgets', LayoutGrid],
  ['chat', MessageCircle],
  ['sections', Bot],
  ['tasks', Workflow],
  ['draft', Mail],
] as const

function outcome(domain: Business['domain']) {
  return {
    erp: phrase(
      'Resolve period close exceptions',
      'Xử lý ngoại lệ khóa sổ',
      '決算の例外を解消',
      'حل استثناءات الإقفال',
    ),
    scm: phrase(
      'Replenish stock on time',
      'Bổ sung hàng đúng hạn',
      '在庫を適時に補充',
      'تجديد المخزون في الوقت المحدد',
    ),
    talent: phrase(
      'Plan the next talent review',
      'Lập kế hoạch đánh giá nhân tài',
      '人材評価を計画',
      'تخطيط مراجعة المواهب',
    ),
    cx: phrase(
      'Follow up on deals at risk',
      'Theo dõi cơ hội có rủi ro',
      'リスクのある商談をフォロー',
      'متابعة الصفقات المعرضة للخطر',
    ),
  }[domain]
}
function intent(mode: Mode) {
  const see = phrase('See', 'Quan sát', '把握', 'عرض')
  return {
    summary: see,
    widgets: see,
    chat: phrase('Ask', 'Hỏi', '質問', 'اسأل'),
    sections: phrase('Focus', 'Tập trung', '注目', 'تركيز'),
    tasks: phrase('Act', 'Thực hiện', '実行', 'تنفيذ'),
    draft: phrase('Communicate', 'Trao đổi', '共有', 'تواصل'),
    configure: tr('Workflows'),
    closed: '',
  }[mode]
}
export function blockName(mode: Mode) {
  switch (mode) {
    case 'chat':
      return 'Ask Oracle'
    case 'summary':
      return tr('Summary')
    case 'sections':
      return phrase('Agent sections', 'Mục tác tử', 'エージェント', 'أقسام الوكلاء')
    case 'widgets':
      return phrase('Widgets', 'Tiện ích', 'ウィジェット', 'الأدوات')
    case 'tasks':
      return tr('Actions')
    case 'draft':
      return tr('Communications')
    case 'configure':
      return tr('Workflows')
    default:
      return ''
  }
}
export function BlockTabs({ mode, b, open }: { mode: Mode; b: Business; open: Context['open'] }) {
  return (
    <div className="bizBlocks">
      <div className="bizBlockHead">
        <strong>{pillar[b.domain]}</strong>
        <span>{b.version ? 'v' + b.version : tr('Draft')}</span>
        {b.canDesign !== false && (
          <>
            {' '}
            <button
              title={tr('Persona access')}
              aria-label={tr('Persona access')}
              onClick={() => go('policy')}
            >
              <ShieldCheck />
            </button>
            <button
              aria-label={tr('Application versions')}
              title={tr('Application versions')}
              onClick={() => modal('versions')}
            >
              <Database />
            </button>
            <button
              aria-label={t('Configure workflow', 'Cấu hình quy trình')}
              title={tr('Workflows')}
              aria-pressed={mode === 'configure'}
              onClick={() => open('configure')}
            >
              <GitBranch />
            </button>
          </>
        )}{' '}
        <button aria-label={tr('Close')} onClick={() => open('closed')}>
          <X />
        </button>
      </div>
      <div className="outcomeLine">
        <b>{intent(mode)}</b>
        <span>{outcome(b.domain)}</span>
      </div>
      <div
        className="blockTabs"
        role="group"
        aria-label={phrase('Building blocks', 'Khối ứng dụng', '構成要素', 'مكوّنات التطبيق')}
      >
        {modes.map(([id, Icon]) => (
          <button
            key={id}
            data-block={id}
            aria-pressed={mode === id}
            disabled={
              !b.allowed ||
              (id === 'chat' && b.app.askEnabled === false) ||
              (id === 'summary' && !b.app.summary)
            }
            onClick={() => open(id)}
            title={intent(id) + ' · ' + blockName(id)}
          >
            <Icon />
            <span>{blockName(id)}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
function metricUnit(unit: string) {
  if (unit === 'people') return phrase('people', 'nhân sự', '人', 'أشخاص')
  if (unit === 'pending') return phrase('pending', 'đang chờ', '保留中', 'معلقة')
  if (unit === 'units') return phrase('units', 'sản phẩm', '個', 'وحدة')
  return unit
}
export function BusinessSummary({ b, review, open }: Context) {
  const blocks = b.blocks
  if (!offline() && !blocks) return <p role="status">{b.blockError ? '' : tr('Loading')}</p>
  const selection = blocks?.sections.record ?? b.selected
  const series =
    blocks?.widgets.series ??
    b.records.map((r) => ({ id: r.id, value: businessValue(b.domain, r, b.buffer).value }))
  const total = blocks?.summary.total ?? series.reduce((n, r) => n + r.value, 0)
  const max = Math.max(1, ...series.map((x) => x.value))
  const unit = metricUnit(
    blocks?.summary.unit ??
      (b.domain === 'talent' ? 'people' : businessValue(b.domain, selection, b.buffer).unit),
  )
  const num = new Intl.NumberFormat(locale(), { maximumFractionDigits: 2 })
  const person = b.domain === 'talent'
  const title = {
    erp: phrase('Period close exceptions', 'Ngoại lệ khi khóa sổ', '決算例外', 'استثناءات الإقفال'),
    scm: phrase('Replenishment required', 'Lượng cần bổ sung', '必要補充数', 'التجديد المطلوب'),
    talent: phrase('Talent review', 'Đánh giá nhân tài', '人材レビュー', 'مراجعة المواهب'),
    cx: phrase('Pipeline value', 'Giá trị cơ hội', '案件総額', 'قيمة الفرص'),
  }[b.domain]
  return (
    <div className="blockBody" data-pattern={blocks?.summary.patternId}>
      <div className="blockMetric">
        <span>{title}</span>
        <strong>
          {num.format(total)} <small>{unit}</small>
        </strong>
        <span>
          {label(selection)} ·{' '}
          {person
            ? tr(departments[+selection.id % 4])
            : num.format(series.find((r) => r.id === selection.id)?.value ?? 0) + ' ' + unit}
        </span>
      </div>
      <div className="blockRecords" data-pattern={blocks?.widgets.patternId}>
        {series.map(({ id, value }) => {
          const row = b.records.find((r) => r.id === id)
          if (!row) return null
          return (
            <button key={id} aria-pressed={selection.id === id} onClick={() => b.pick(id)}>
              <span>
                {b.domain === 'scm' ? id + ' · ' : ''}
                {label(row)}
              </span>
              {person ? (
                <small>{tr(departments[+row.id % 4])}</small>
              ) : (
                <>
                  <strong>{num.format(value)}</strong>
                  <i>
                    <i style={{ width: (value / max) * 100 + '%' }} />
                  </i>
                </>
              )}
            </button>
          )
        })}
      </div>
      <div className="blockFoot">
        <button className="bizSolid" onClick={() => open('draft')}>
          <Mail />
          {tr('Communications')}
        </button>
        <button
          className="bizSolid"
          disabled={!b.canStart || b.busy || !!b.error}
          onClick={() => review(selection)}
        >
          <Workflow />
          {b.pending
            ? tr('Priority Actions')
            : selection.transactionId
              ? t('Receipt', 'Biên nhận')
              : t('Review', 'Xem xét')}
        </button>
      </div>
    </div>
  )
}

export function SectionList({
  b,
  review,
  widgets,
  showAll,
}: {
  b: Business
  review: Context['review']
  widgets: boolean
  showAll: (value: boolean) => void
}) {
  const role = useStudio((s) => s.role)
  const draft = useStudio((s) => s.app)
  const slots = b.app.widgets.filter((w) => canReadLayer(b.app, w, role))
  const [active, select] = useState('')
  const current = slots.find((w) => w.id === active) ?? slots[0]
  const record = b.blocks?.sections.record ?? b.selected
  return (
    <div
      className="blockBody"
      data-pattern={widgets ? b.blocks?.widgets.patternId : b.blocks?.sections.patternId}
    >
      <div className="blockFocus">
        {label(record)}
        {b.domain === 'scm' ? ' · ' + record.id : ''}
      </div>
      <div className="blockRecords">
        {slots.map((w) => {
          const agent = b.app.agents.find((a) => a.id === w.agent)!
          const Glyph = widgets ? ChartNoAxesCombined : Bot
          return (
            <button
              className="slotChoice"
              key={w.id}
              aria-pressed={w === current}
              onClick={() => {
                select(w.id)
                showAll(true)
                requestAnimationFrame(() =>
                  document
                    .querySelector('.linkedSection[data-slot="' + CSS.escape(w.id) + '"]')
                    ?.scrollIntoView({ block: 'nearest' }),
                )
              }}
            >
              <Glyph />
              <span>
                {tr(w.title)}
                <small>
                  {widgets ? tr(w.kind) + ' · ' + w.span + '/12' : tr(agent.name) + ' · ' + agent.model}
                </small>
              </span>
              <ChevronRight />
            </button>
          )
        })}
        {!slots.length && <p>{tr('Access restricted')}</p>}
      </div>
      {current && (
        <div className="blockDetails">
          <strong>{tr(current.title)}</strong>
          <small>
            {tr(current.orchestration ?? 'Workflow')} · {tr(current.kind)}
          </small>
          {b.canDesign !== false && draft.widgets.some((w) => w.id === current.id) && (
            <button className="bizSolid" onClick={() => editSection(current)}>
              <Pencil />
              {tr('Edit in Builder')}
            </button>
          )}
          <button
            className="bizSolid"
            disabled={!b.canStart || b.busy || !!b.error || !!current.table}
            onClick={() =>
              current.layerId && current.layerId !== defaultArea[b.domain]
                ? runWorkflow(false, b.app, current.actionId, current.id)
                : review(record, current.id)
            }
          >
            <Workflow />
            {current.layerId && current.layerId !== defaultArea[b.domain]
              ? tr('Run workflow')
              : b.pending
                ? tr('Priority Actions')
                : record.transactionId
                  ? t('Receipt', 'Biên nhận')
                  : t('Review action', 'Xem xét đề xuất')}
          </button>
        </div>
      )}
      {b.canDesign !== false && (
        <div className="blockFoot">
          <button
            className="bizSolid"
            onClick={() => {
              if (!widgets) editSection()
              else {
                go('builder')
                if (current) set({ agent: current.agent })
                modal('widget')
              }
            }}
          >
            <Plus />
            {tr(widgets ? 'Add widget' : 'Add section')}
          </button>
          <button className="bizSolid" onClick={() => go('actions')}>
            <GitBranch />
            {tr('Action Editor')}
          </button>
        </div>
      )}
    </div>
  )
}
