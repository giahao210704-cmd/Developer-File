import { useState } from 'react'
import { ArrowRight, FilePenLine } from 'lucide-react'
import { id, t } from './business'
import { type Advice, type Context, type RecordChange, postArea } from './areaData'
import { tr, locale } from './locale'
import { go } from './store'
import { runSchema } from './business'

export const fieldLabel = (field: RecordChange['field']) =>
  ({
    stock: t('Stock count', 'Tồn kho thực tế'),
    department: t('Department', 'Phòng ban'),
    shift: t('Shift', 'Ca làm việc'),
    probability: t('Win probability', 'Xác suất thắng'),
    amount: t('Deal value', 'Giá trị cơ hội'),
    discount: t('Quote discount', 'Chiết khấu báo giá'),
    contractMonths: t('Contract term', 'Thời hạn hợp đồng'),
  })[field]
export const valueLabel = (field: RecordChange['field'], value: string | number) => {
  if (typeof value === 'string') {
    const labels: Record<string, string> = {
      Morning: 'Sáng',
      Afternoon: 'Chiều',
      Night: 'Đêm',
      Off: 'Nghỉ',
      Operations: 'Vận hành',
      Engineering: 'Kỹ thuật',
      Sales: 'Kinh doanh',
      Finance: 'Tài chính',
    }
    return t(value, labels[value] || value)
  }
  const unit =
    field === 'stock'
      ? t(' units', ' sản phẩm')
      : field === 'amount'
        ? ' M USD'
        : field === 'contractMonths'
          ? t(' months', ' tháng')
          : '%'
  return value.toLocaleString(locale()) + unit
}
export function Diff({ change }: { change: RecordChange }) {
  return (
    <div className="recordChange" data-field={change.field}>
      <span>
        <FilePenLine size={15} />
        {fieldLabel(change.field)}
      </span>
      <div>
        <span>{valueLabel(change.field, change.before)}</span>
        <ArrowRight size={15} />
        <b>{valueLabel(change.field, change.after)}</b>
      </div>
    </div>
  )
}
export function EditCard({
  answer,
  ctx,
  appId,
  submit,
}: {
  answer: Advice
  ctx: Context
  appId: string
  submit?: (change: RecordChange) => void
}) {
  const [busy, wait] = useState(false)
  const [failed, fail] = useState(false)
  const [runId] = useState(id)
  const change = answer.change
  if (!change) return null
  async function request() {
    if (!change || busy) return
    if (submit) return submit(change)
    wait(true)
    try {
      const run = runSchema.parse(
        await postArea(ctx, { command: 'start', runId, appId, change }, new AbortController().signal),
      )
      if (
        run.runId !== runId ||
        run.domain !== ctx.domain ||
        run.record.id !== answer.recordId ||
        run.proposal?.kind !== 'edit'
      )
        throw Error()
      const key = 'business.' + ctx.domain + '.' + ctx.site
      sessionStorage.setItem(key + '.' + appId + '.runId', runId)
      sessionStorage.setItem(key + 'record', JSON.stringify(answer.recordId))
      sessionStorage.setItem(key + '.reopen', '1')
      go(ctx.domain)
    } catch {
      fail(true)
    } finally {
      wait(false)
    }
  }
  return (
    <section className="editCard areaReply">
      <header>
        <strong>{answer.recordName}</strong>
        <small>{answer.specialist}</small>
      </header>
      <Diff change={change} />
      {failed && (
        <p role="alert">
          {t(
            'Check the approval queue or refresh before retrying.',
            'Kiểm tra hàng đợi duyệt hoặc tải lại trước khi thử lại.',
          )}
        </p>
      )}
      <div className="areaButtons">
        <button disabled={!answer.canStart || busy} onClick={request}>
          {failed ? tr('Retry') : t('Submit for approval', 'Trình duyệt')}
          <ArrowRight size={15} />
        </button>
      </div>
    </section>
  )
}
