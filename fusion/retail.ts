import { ownsBinding, type BusinessFacts } from './systemLink'
import { tr, phrase, locale } from './locale'
import { describeTable, sampleValue } from './source'
import { z } from 'zod'
import {
  type App,
  type Step,
  type Agent,
  type Binding,
  type Role,
  resultSchema,
  defaultBinding,
  label,
  sources,
  agentNames,
  domainOf,
} from './schema'
const rowSchema = z.tuple([
  z.string(),
  z.string(),
  z.number().nonnegative(),
  z.number().int().nonnegative(),
  z.number().min(0).max(100),
  z.number().min(0).max(100),
])
const revisionSchema = z.string().regex(/^[a-f0-9]{64}$/)
const sampleSchema = z.object({
  revision: revisionSchema.optional(),
  storage: z.enum(['adb', 'sqlite']),
  rows: z.array(rowSchema).min(1).max(100),
})
export const records = [
  ['Quận 1', 'Hồ Chí Minh City', 12.4, 6, 94, 87],
  ['Thủ Đức', 'Hồ Chí Minh City', 10.5, 8, 91, 85],
  ['Hoàn Kiếm', 'Hà Nội', 9.3, 4, 92, 88],
  ['Cầu Giấy', 'Hà Nội', 7.6, 3, 89, 83],
  ['Hải Châu', 'Đà Nẵng', 5.2, 2, 95, 93],
  ['Sơn Trà', 'Đà Nẵng', 3.6, 1, 91, 86],
] satisfies z.infer<typeof rowSchema>[]
export const round = (value: number) => Math.round(value * 10) / 10
export const vnd = (billions: number) =>
  new Intl.NumberFormat(locale() === 'en-US' ? 'vi-VN' : locale(), {
    style: 'currency',
    currency: 'VND',
  }).format(billions * 1e9)
export const compact = (n: number) => '₫' + round(n).toFixed(1) + 'B'
export const snapshotSchema = z.object({
  rows: sampleSchema.shape.rows.optional(),
  revision: sampleSchema.shape.revision,
  storage: sampleSchema.shape.storage.optional(),
  source: z.enum(sources),
  revenue: z.number(),
  risk: z.number(),
  ready: z.number(),
  fulfilment: z.number(),
  orders: z.number(),
  stores: z.number(),
  pipeline: z.number(),
  plan: z.number(),
  stock: z.number(),
})
export type Snapshot = z.infer<typeof snapshotSchema> & { business?: BusinessFacts }
export function snapshot(source: App['source'], result?: z.infer<typeof sampleSchema>): Snapshot {
  const rows = (result?.rows ?? records).filter((r) => source === sources[0] || r[1] === source)
  if (!rows.length || (result && rows.length !== result.rows.length))
    throw Error('Invalid retail selection')
  const total = (i: 2 | 3 | 4 | 5) => round(rows.reduce((n, r) => n + r[i], 0))
  const revenue = Math.round(rows.reduce((sum, row) => sum + Math.round(row[2] * 100), 0)) / 100
  return snapshotSchema.parse({
    ...result,
    source,
    revenue,
    risk: total(3),
    ready: Math.round(total(4) / rows.length),
    fulfilment: Math.round(total(5) / rows.length),
    orders: Math.round(revenue * 1572),
    stores: rows.length * 8,
    pipeline: round(revenue * 0.67),
    plan: round(revenue * 0.93),
    stock: Math.round(revenue * 2630),
  })
}
export async function readRetail(source: App['source']) {
  if (!location.protocol.startsWith('http')) return snapshot(source)
  const response = await fetch('/api/fusion/retail?source=' + encodeURIComponent(source), {
    cache: 'no-store',
  })
  if (response.status === 404 && !response.headers.get('content-type')?.includes('application/json'))
    return snapshot(source)
  if (!response.ok) throw Error('Retail source unavailable.')
  return snapshot(source, sampleSchema.parse(await response.json()))
}
const retailAnswer = z.object({
  model: z.enum(['local', 'gpt-oss-120b']),
  revision: revisionSchema.nullable(),
  metric: z.enum(['overview', 'revenue', 'inventory', 'workforce', 'fulfilment']),
  values: z.object({
    revenue: z.number().nonnegative(),
    inventory: z.number().int().nonnegative(),
    workforce: z.number().min(0).max(100),
    fulfilment: z.number().min(0).max(100),
  }),
})
export async function askRetail(data: Snapshot, question: string) {
  const response = await fetch('/api/fusion/retail/ask', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      source: data.source,
      question,
      locale: locale(),
      revision: data.revision ?? null,
    }),
  })
  const changed = phrase(
    'Retail data changed. Refresh the workspace.',
    'Dữ liệu đã thay đổi. Hãy tải lại không gian làm việc.',
    'データが変更されました。再読み込みしてください。',
    'تغيرت البيانات. أعد تحميل مساحة العمل.',
  )
  if (response.status === 409) throw Error(changed)
  if (!response.ok) throw Error(tr('Retail source unavailable.'))
  const { values, metric, model, revision } = retailAnswer.parse(await response.json())
  if (revision !== (data.revision ?? null)) throw Error(changed)
  const lines = {
    revenue: phrase('Revenue', 'Doanh thu', '売上', 'الإيرادات') + ' · ' + vnd(values.revenue),
    inventory:
      phrase('At-risk SKUs', 'SKU dưới mức an toàn', '在庫不足品目', 'أصناف معرضة للخطر') +
      ' · ' +
      values.inventory,
    workforce:
      phrase('Shift coverage', 'Tỷ lệ đủ nhân sự', 'シフト充足率', 'تغطية الورديات') +
      ' · ' +
      values.workforce +
      '%',
    fulfilment:
      phrase('Fulfilment', 'Hoàn tất đơn hàng', '受注充足率', 'تلبية الطلبات') +
      ' · ' +
      values.fulfilment +
      '%',
  }
  return (
    (metric === 'overview' ? Object.values(lines).join('\n') : lines[metric]) +
    '\n' +
    tr(data.source) +
    ' · ' +
    (revision ? 'Jupyter ' + revision.slice(0, 8) : tr('Sample data')) +
    ' · ' +
    (model === 'local'
      ? phrase('Local rules', 'Quy tắc cục bộ', 'ローカルルール', 'قواعد محلية')
      : 'GPT-OSS-120B')
  )
}
export function metric(s: Snapshot, k: Binding) {
  if (s.business && ownsBinding(s.business.domain, k)) return s.business.metric
  switch (k) {
    case 'Inventory':
      return {
        value: s.risk,
        unit: 'at-risk SKUs',
        change: 'Replenish',
        risk: s.risk > 0,
        insight: phrase(
          `${s.risk} SKUs are below safety stock across ${s.stores} stores. Review replenishment today.`,
          `${s.risk} SKU dưới mức tồn kho an toàn tại ${s.stores} cửa hàng. Hãy kiểm tra nhu cầu bổ sung hôm nay.`,
          `${s.stores}店舗で${s.risk}品目が安全在庫を下回っています。本日中に補充を確認してください。`,
          `انخفض مخزون ${s.risk} صنفًا عن حد الأمان في ${s.stores} متجرًا. راجع احتياجات التوريد اليوم.`,
        ),
      }
    case 'Sales':
      return {
        value: s.pipeline,
        unit: 'B VND',
        change: '+12.4%',
        risk: false,
        insight: phrase(
          `The sales pipeline holds ${vnd(s.pipeline)} in open opportunities.`,
          `Tổng giá trị cơ hội bán hàng đang mở là ${vnd(s.pipeline)}.`,
          `進行中の商談総額は${vnd(s.pipeline)}です。`,
          `تبلغ قيمة فرص المبيعات المفتوحة ${vnd(s.pipeline)}.`,
        ),
      }
    case 'Workforce':
      return {
        value: s.ready,
        unit: '%',
        change: '+2 pts',
        risk: s.ready < 92,
        insight: phrase(
          `Staffing covers ${s.ready}% of scheduled shifts. Check weekend coverage.`,
          `Đã bố trí đủ nhân sự cho ${s.ready}% ca làm. Hãy kiểm tra lịch cuối tuần.`,
          `予定シフトの${s.ready}%に人員を配置済みです。週末の配置を確認してください。`,
          `تمت تغطية ${s.ready}% من الورديات المقررة. راجع جدول نهاية الأسبوع.`,
        ),
      }
    case 'Financial':
      return {
        value: s.revenue,
        unit: 'B VND',
        change: s.plan ? '+' + round((s.revenue / s.plan - 1) * 100) + '%' : '—',
        risk: s.revenue < s.plan,
        insight: phrase(
          `Revenue is ${vnd(s.revenue)} against a ${vnd(s.plan)} plan.`,
          `Doanh thu đạt ${vnd(s.revenue)} so với kế hoạch ${vnd(s.plan)}.`,
          `売上は計画の${vnd(s.plan)}に対して${vnd(s.revenue)}です。`,
          `بلغت الإيرادات ${vnd(s.revenue)} مقابل هدف ${vnd(s.plan)}.`,
        ),
      }
    case 'Service': {
      const open = Math.round(s.stores * 0.75)
      return {
        value: open,
        unit: 'open issues',
        change: 'Review',
        risk: open > 5,
        insight: phrase(
          open + ' open service cases. ' + Math.ceil(open / 4) + ' customer accounts need follow-up.',
          `Còn ${open} yêu cầu dịch vụ. Cần liên hệ ${Math.ceil(open / 4)} khách hàng.`,
          `未解決の案件は${open}件です。${Math.ceil(open / 4)}社への対応が必要です。`,
          `هناك ${open} حالة خدمة مفتوحة. يحتاج ${Math.ceil(open / 4)} من العملاء إلى المتابعة.`,
        ),
      }
    }
    case 'Operations':
      return {
        value: s.fulfilment,
        unit: '%',
        change: 'Target 95%',
        risk: s.fulfilment < 95,
        insight: phrase(
          `${s.fulfilment}% of ${s.orders.toLocaleString('vi-VN')} orders shipped on schedule.`,
          `${s.fulfilment}% trong ${s.orders} đơn được giao đúng lịch.`,
          `${s.orders}件の注文のうち${s.fulfilment}%が予定どおり出荷されました。`,
          `تم شحن ${s.fulfilment}% من ${s.orders} طلبًا في الموعد.`,
        ),
      }
  }
}
export function summary(app: App, s: Snapshot) {
  if (s.business && app.business === s.business.domain) return s.business.metric.insight
  const used = Array.from(new Set(app.widgets.filter((w) => !w.table).map((w) => w.binding)))
  if (!used.length && app.widgets[0]?.table) return describeTable(app.widgets[0].table)
  if (!used.length) return 'Add an agent or widget to start the summary.'
  const focus = app.summaryFocus ?? 'Priority'
  const details = used.map((b) => metric(s, b))
  if (focus !== 'Priority') {
    const highlights = details.filter((m) => m.risk === (focus === 'Risk'))
    return (
      highlights
        .slice(0, 2)
        .map((m) => m.insight)
        .join(' ') || 'No current ' + focus.toLowerCase() + ' signals.'
    )
  }
  if (/short|brief|ngắn/i.test(app.summaryPrompt || '')) return details[0].insight
  if (locale() !== 'en-US')
    return details
      .slice(0, 3)
      .map((m) => m.insight)
      .join(' ')
  if (used.includes('Financial') && used.includes('Inventory'))
    return `Revenue reached ${compact(s.revenue)}, ${metric(s, 'Financial').change.slice(1)} above plan. ${s.risk} SKUs need replenishment${used.includes('Workforce') ? ' and workforce readiness is at ' + s.ready + '%' : ''}.`
  return used
    .slice(0, 2)
    .map((k) => metric(s, k).insight)
    .join(' ')
}
const synonyms: [RegExp, Agent['id']][] = [
  [/在庫|مخزون|ton kho|kho hang|stock|replenish/, 'Inventory'],
  [/商談|المبيعات|ban hang|pipeline/, 'Sales'],
  [/売上|الإيرادات|doanh thu|tai chinh|financ/, 'Financial'],
  [/人員|人事|الموظفين|nhan su|staff|workforce|shift/, 'Workforce'],
  [/出荷|الشحن|operations|van hanh|giao hang/, 'Logistics'],
  [/chi phi/, 'Cost Intelligence'],
  [/tuyen dung/, 'Recruitment'],
  [/luong/, 'Payroll'],
  [/du bao/, 'Forecasting'],
  [/cham cong/, 'Attendance'],
  [/hoa don/, 'Invoice'],
  [/ngan sach/, 'Budget'],
  [/mua hang/, 'Procurement'],
  [/dong tien/, 'Cash Flow'],
  [/顧客|العملاء|service|support|dich vu/, 'Customer Service'],
  [/khach hang/, 'Customer Service'],
  [/hao hut/, 'Wastage'],
]
export function match(input: string, domain = 'All modules') {
  const q = label(input)
  const result = new Set<Agent['id']>()
  for (const id of agentNames) {
    if (
      ['vi-VN', 'ja-JP', 'ar-AE'].some((lang) =>
        q.includes(label(tr(id, lang as ReturnType<typeof locale>))),
      )
    )
      result.add(id)
  }
  for (const [re, id] of synonyms) if (re.test(q)) result.add(id)
  for (const id of agentNames) if (q.includes(id.toLowerCase())) result.add(id)
  const selected = [...result].filter((id) => domain === 'All modules' || domainOf(id) === domain)
  if (selected.length || domain === 'All modules') return selected
  return agentNames.filter((id) => domainOf(id) === domain)
}
export function evaluate(
  a: Agent,
  s: Snapshot,
  role: Role,
  question = '',
  binding = defaultBinding(a.id),
) {
  if (!a.roles.includes(role)) throw Error(role + ' has no access to ' + a.name + '.')
  if (!a.tools.includes('Read retail snapshot')) throw Error('Enable Read retail snapshot in Tools.')
  const m = metric(s, binding)
  const context = a.vector
    ? [...a.documents, a.knowledge].filter(Boolean).sort((x, y) => score(y) - score(x))[0]
    : ''
  function score(x: string) {
    return label(question)
      .split(' ')
      .filter((w) => w.length > 2 && label(x).includes(w)).length
  }
  const short = /brief|short|ngan/i.test(label(a.prompt + ' ' + question))
  const extras = []
  if (a.tools.includes('Calculate sales forecast') && /forecast|du bao/i.test(label(question)))
    extras.push('Next period forecast · ' + vnd(round(s.revenue * 1.06)))
  if (a.tools.includes('Prepare transfer request') && /transfer|chuyen kho/i.test(label(question)))
    extras.push('Proposed transfer for ' + s.risk + ' SKUs · approval required.')
  const result = resultSchema.parse({
    agent: a.id,
    metric: binding,
    unit: m.unit,
    value: m.value,
    risk: m.risk,
    source: s.business && ownsBinding(s.business.domain, binding) ? s.business.source : s.source,
    insight:
      [m.insight, ...extras].join(' ') +
      (context && !short ? ' Reference — ' + context.slice(0, 100) : ''),
  })
  return result
}
export function evaluateInput(
  app: App,
  step: Pick<Step, 'agent' | 'inputWidget'>,
  data: Snapshot,
  role: Role,
  question = '',
) {
  const agent = app.agents.find((a) => a.id === step.agent)!
  if (!step.inputWidget) return evaluate(agent, data, role, question)
  const sample = app.widgets.find((w) => w.id === step.inputWidget && w.agent === step.agent)?.table
  if (!sample) throw Error('Reconnect this agent to a table before testing.')
  if (!agent.roles.includes(role) || !agent.tools.includes('Read bound table'))
    throw Error('Table access restricted.')
  return resultSchema.parse({
    agent: agent.id,
    metric: 'Data Table',
    value: sampleValue(sample),
    unit:
      sample.snapshot.provider === 'GitHub'
        ? 'USD'
        : sample.operation === 'Count'
          ? 'rows'
          : sample.measure,
    insight: describeTable(sample),
    source: sample.snapshot.provider + ' · ' + sample.snapshot.reference,
    risk: false,
  })
}
export function ask(question: string, app: App, role: Role, s: Snapshot) {
  const tables = app.widgets.filter((w) => w.table)
  if (
    tables.length &&
    (/po-?\d|purchase order|don hang|dataset|data source|du lieu|table/.test(label(question)) ||
      tables.length === app.widgets.length)
  ) {
    return (
      tables
        .filter(
          (w) =>
            !/po-?\d|purchase order|don hang/.test(label(question)) ||
            w.table!.snapshot.provider === 'GitHub',
        )
        .map((w) => {
          const agent = app.agents.find((a) => a.id === w.agent)!
          return agent.roles.includes(role) && agent.tools.includes('Read bound table')
            ? describeTable(w.table!)
            : 'Table access restricted.'
        })
        .join('\n') || 'Add a purchase order from Data sources.'
    )
  }
  const selected = match(question)
  const active = app.widgets.filter((w) => !w.table && (!selected.length || selected.includes(w.agent)))
  if (!active.length)
    return phrase(
      'No matching agent is on this canvas. Add a widget with the required agent first.',
      'Hãy thêm tiện ích của Agent phù hợp vào ứng dụng.',
      '対応するエージェントのウィジェットを追加してください。',
      'أضف عنصر الوكيل المطلوب إلى اللوحة أولاً.',
    )
  const lines = active.map((w) =>
    evaluate(app.agents.find((a) => a.id === w.agent)!, s, role, question, w.binding),
  )
  return (
    [
      ...new Set(
        lines
          .filter((x) => !/risk|rui ro|exception|リスク|مخاطر/.test(label(question)) || x.risk)
          .map((x) => x.insight),
      ),
    ].join('\n') ||
    phrase(
      'No current exceptions.',
      'Hiện không có ngoại lệ.',
      '現在、例外はありません。',
      'لا توجد استثناءات حاليًا.',
    )
  )
}
export function priorities(app: App, s: Snapshot) {
  const list = [
    {
      binding: 'Service',
      title: 'Review open service cases',
      detail: metric(s, 'Service').insight,
      level: 'High',
    },
    {
      binding: 'Inventory',
      title: 'Approve stock transfer',
      detail: phrase(
        `Replenish ${s.risk} SKUs across ${s.stores} stores.`,
        `Bổ sung ${s.risk} SKU tại ${s.stores} cửa hàng.`,
        `${s.stores}店舗で${s.risk}品目の補充が必要です。`,
        `أعد توريد ${s.risk} صنفًا في ${s.stores} متجرًا.`,
      ),
      level: 'Critical',
    },
    {
      binding: 'Workforce',
      title: 'Review weekend staffing',
      detail: phrase(
        `Close the ${100 - s.ready}% coverage gap.`,
        `Cần bổ sung nhân sự cho ${100 - s.ready}% số ca.`,
        `未配置のシフト${100 - s.ready}%を確認してください。`,
        `عالج عجز التغطية البالغ ${100 - s.ready}%.`,
      ),
      level: 'High',
    },
    {
      binding: 'Operations',
      title: 'Review delayed orders',
      detail: metric(s, 'Operations').insight,
      level: 'High',
    },
  ]
  return list.filter((i) => app.widgets.some((w) => !w.table && w.binding === i.binding))
}
