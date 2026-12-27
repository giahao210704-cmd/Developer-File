// These functions only read the caller's selected source or inline document.
// Neither tool arguments nor model output can select a host, file path, SQL or executable.
export class RuntimeError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
export function requireInput(condition) {
  if (!condition) throw new RuntimeError(400, 'Invalid runtime request')
}

const descriptions = {
  retail_metrics: 'Read revenue, at-risk stock count, staffing and fulfilment for the selected source.',
  file_search: 'Search the attached UTF-8 text file for terms in the user question.',
  calculate: 'Compute one numeric expression in the question, e.g. 45 * 12.',
}
export function definition(name, chat) {
  const spec = {
    name,
    description: descriptions[name],
    parameters: { type: 'object', properties: {}, additionalProperties: false, required: [] },
    strict: true,
  }
  return chat ? { type: 'function', function: spec } : { type: 'function', ...spec }
}
const captions = {
  'en-US': [
    'Revenue',
    'At-risk SKUs',
    'Shift coverage',
    'Fulfilment',
    'No matching lines',
    'Review replenishment with the supply team',
    'Review staffing for the next shift',
    'Review delayed orders',
    'Monitor at the next refresh',
  ],
  'vi-VN': [
    'Doanh thu',
    'SKU dưới mức an toàn',
    'Tỷ lệ đủ nhân sự',
    'Hoàn tất đơn hàng',
    'Không có dòng phù hợp',
    'Kiểm tra kế hoạch bổ sung hàng với bộ phận cung ứng',
    'Kiểm tra nhân sự cho ca tiếp theo',
    'Kiểm tra đơn hàng chậm',
    'Theo dõi ở lần cập nhật tiếp theo',
  ],
  'ja-JP': [
    '売上',
    '在庫不足品目',
    'シフト充足率',
    '出荷達成率',
    '該当する行はありません',
    '補充計画を供給チームと確認',
    '次のシフトの人員を確認',
    '遅延した注文を確認',
    '次の更新で確認',
  ],
  'ar-AE': [
    'الإيرادات',
    'أصناف معرضة للخطر',
    'تغطية الورديات',
    'تلبية الطلبات',
    'لا توجد نتائج',
    'راجع إعادة التوريد مع فريق الإمداد',
    'راجع تغطية الوردية التالية',
    'راجع الطلبات المتأخرة',
    'تابع عند التحديث التالي',
  ],
}
const metrics = ['revenue', 'inventory', 'workforce', 'fulfilment']
export const sources = ['Vietnam retail network', 'Hà Nội', 'Hồ Chí Minh City', 'Đà Nẵng']
export const locales = Object.keys(captions)
export const toolNames = Object.keys(descriptions)
export function fileSearch(document, question, locale) {
  requireInput(typeof document === 'string' && document.length <= 24000 && document.trim())
  const terms = new Set(
    question
      .toLowerCase()
      .match(/[\p{L}\p{N}]{2,}/gu)
      ?.slice(0, 24),
  )
  const lines = document
    .split(/\r?\n/)
    .map((line, i) => {
      const lower = line.toLowerCase()
      let score = 0
      for (const term of terms) if (lower.includes(term)) score++
      return { line: i + 1, text: line.slice(0, 360), score }
    })
    .filter((item) => item.score)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
  return {
    lines,
    text: lines.map((item) => 'L' + item.line + ' · ' + item.text).join('\n') || captions[locale][4],
  }
}

export function calculate(question) {
  const match = question
    .trim()
    .match(/^(-?\d{1,12}(?:\.\d{1,8})?)\s*([+*/-])\s*(-?\d{1,12}(?:\.\d{1,8})?)$/)
  if (!match) throw new RuntimeError(400, 'Enter a single arithmetic expression')
  const a = Number(match[1]),
    b = Number(match[3])
  const value = { '+': a + b, '-': a - b, '*': a * b, '/': a / b }[match[2]]
  requireInput(Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER)
  return { value, text: question + ' = ' + value }
}

export async function retail(config, input, question) {
  const { locale, source, revision } = input
  const res = await fetch(config.backend.origin + '/api/fusion/retail/ask', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
    headers: { 'Content-Type': 'application/json', ...config.identity },
    body: JSON.stringify({ source, locale, revision, question: question.slice(-1000) }),
  })
  if (!res.ok)
    throw new RuntimeError(
      [403, 409].includes(res.status) ? res.status : 503,
      'Retail snapshot unavailable',
    )
  const { metric, values, revision: seen } = await res.json()
  if (
    (seen ?? null) !== revision ||
    !['overview', ...metrics].includes(metric) ||
    !metrics.every((k) => Number.isFinite(values?.[k]) && values[k] >= 0) ||
    values.workforce > 100 ||
    values.fulfilment > 100
  )
    throw new RuntimeError(502, 'Invalid retail snapshot')
  const copy = captions[locale]
  const facts = metrics.map((key, i) => ({
    key,
    label: copy[i],
    value:
      i === 0
        ? new Intl.NumberFormat(locale, { style: 'currency', currency: 'VND' }).format(values[key] * 1e9)
        : String(values[key]) + (i >= 2 ? '%' : ''),
  }))
  const focus = metric === 'overview' ? facts : facts.filter((f) => f.key === metric)
  const relevant = (key) => metric === 'overview' || key === metric
  const advice =
    copy[
      relevant('inventory') && values.inventory
        ? 5
        : relevant('workforce') && values.workforce < 95
          ? 6
          : relevant('fulfilment') && values.fulfilment < 95
            ? 7
            : 8
    ]
  const text = [source, ...focus.map((f) => f.label + ' · ' + f.value), advice].join('\n')
  return { metric, revision, facts, advice, text }
}
