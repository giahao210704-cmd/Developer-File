import { tr } from './locale'
import { match } from './retail'
import {
  label,
  makeWidget,
  cardDefaults,
  defaultBinding,
  newMessage,
  kinds,
  type App,
  type Widget,
} from './schema'

export const executiveBrief =
  'Build an executive decision-support workspace for sales, workforce readiness and operations. Track pipeline risks and capacity gaps. Coordinate a supervisor team and prepare a PDF for the COO.'
export const examples = [
  'Add financial planning and a PDF for the CFO',
  'Use two columns and show the summary',
  'Coordinate a supervisor team',
  'What workflows are experts in finance?',
]
export function planChange(app: App, text: string) {
  const request = [...examples, 'Add a budget bar chart'].find((x) => tr(x) === text) ?? text
  const q = label(request.trim())
  const patch: Partial<App> = {}
  const changes: string[] = []
  if (
    /^(what|who|why|when|where|which|how|can i|does|is|are|tai sao|khi nao|ai la)\b/.test(q) ||
    /[?？؟]$/.test(request.trim())
  )
    return { patch, changes }
  const names = match(request)
  const rename = text.match(
    /^(?:rename(?: the)?(?: app)?(?: to)?|đổi tên(?: ứng dụng)?(?: thành)?|名前を変更|تغيير الاسم إلى)\s+(.{1,100})$/i,
  )
  if (rename) {
    patch.name = rename[1].trim()
    return { patch, changes: [tr('Application name') + ' · ' + patch.name] }
  }
  const add =
    /^(?:add|create|include|prepare|produce|compose|build|them|tao|lap|chuan bi|追加|作成|أضف|إنشاء)/i.test(
      q,
    )
  const remove = /^(?:remove|delete|bo |xoa|削除|إزالة|حذف)/.test(q)
  const columns = /one column|1 column|mot cot|1 cot|1列|عمود واحد/.test(q)
    ? 1
    : /two columns|2 columns|hai cot|2 cot|2列|عمودين/.test(q)
      ? 2
      : 0
  if (columns) {
    patch.columns = columns
    changes.push(tr('Layout') + ' · ' + columns)
  }
  if (/summary|tom tat|概要|ملخص/.test(q)) {
    patch.summary = !/hide|no summary|remove|an tom tat|xoa|非表示|إخفاء/.test(q)
    changes.push(tr('Executive Summary') + ' · ' + tr(patch.summary ? 'On' : 'Off'))
  }
  if (remove && names.length) {
    const removed = app.widgets.filter((w) => names.includes(w.agent))
    if (removed.length) {
      patch.widgets = app.widgets.filter((w) => !names.includes(w.agent))
      changes.push(...removed.map((w) => '− ' + tr(w.title)))
    }
  }
  if (add && names.length) {
    const kind =
      kinds.find((k) => q.includes(k.toLowerCase())) ??
      (/bieu do cot|棒グラフ|أعمدة/.test(q)
        ? 'Bar Chart'
        : /bieu do duong|折れ線/.test(q)
          ? 'Line Chart'
          : undefined)
    const added = names.map((id) => {
      const [base, title] = cardDefaults[defaultBinding(id)]
      return makeWidget(
        id,
        kind ?? base,
        kind
          ? id + ' · ' + kind
          : id === 'Financial'
            ? 'Financial Planning'
            : id === defaultBinding(id)
              ? title
              : id + ' · ' + base,
      )
    })
    patch.widgets = [...app.widgets, ...added]
    changes.push(...added.map((w) => '+ ' + tr(w.title)))
  }
  const format = /powerpoint|slides|trinh chieu/.test(q)
    ? 'PowerPoint'
    : /pdf/.test(q)
      ? 'PDF'
      : /email|e-mail/.test(q)
        ? 'Email'
        : /text message|sms|tin nhan/.test(q)
          ? 'Text'
          : null
  if (format && (add || /send|gui|draft|soan|report|bao cao/.test(q))) {
    const recipient = q.match(/\b(?:ceo|coo|cfo)\b/i)?.[0].toUpperCase() ?? 'COO'
    const message = newMessage(format, tr('Executive Summary') + ' · ' + recipient, recipient)
    message.instructions = text.trim()
    patch.comms = [...app.comms, message]
    changes.push('+ ' + format + ' · ' + recipient + ' · ' + tr('Draft'))
  }
  if (/supervisor|multi.agent|nhieu tac nhan|dieu phoi|スーパーバイザー|مشرف/.test(q)) {
    const widgets = patch.widgets || app.widgets
    if (widgets.length) {
      patch.widgets = widgets.map(
        (w, i): Widget => (i === 0 ? { ...w, orchestration: 'Supervisor Team' } : w),
      )
      changes.push(tr('Supervisor Team') + ' · ' + tr(widgets[0].title))
    }
  }
  return { patch, changes }
}
