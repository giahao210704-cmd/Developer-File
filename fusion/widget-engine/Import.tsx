import { useEffect, useRef, useState } from 'react'
import { FileUp, Download } from 'lucide-react'
import fixture from '../../data/pillars.json'
import { saveFile } from '../schema'
import { changeSchema, type RecordChange } from '../areaData'
import { t, label, importData, type ImportData, type Business, type RecordItem } from '../business'
import { entry, title, type Panel } from './registry'

export function ImportRows({ data }: { data: ImportData }) {
  const def = entry(data.widgetId).definition
  const units: Record<string, string> = {
    M: t('million ₫', 'triệu ₫'),
    USD: t('million USD', 'triệu USD'),
    n: t('count', 'số lượng'),
    h: t('hours', 'giờ'),
    d: t('days', 'ngày'),
  }
  return (
    <div className="weImportRows">
      <strong>{title(def)}</strong>
      <small>
        {t('Replace series', 'Thay chuỗi dữ liệu')} · {data.points.length} {t('rows', 'dòng')} ·{' '}
        {units[data.unit] ?? data.unit}
      </small>
      <ul tabIndex={0} aria-label={title(def)}>
        {data.points.map((p, i) => (
          <li key={i}>
            <div>
              {p.label}
              {p.target && ' → ' + p.target}
              {p.detail && <small>{p.detail}</small>}
              {p.status && (
                <small>
                  {
                    {
                      alert: t('Alert', 'Cảnh báo'),
                      ok: t('Normal', 'Bình thường'),
                      pending: t('Pending', 'Đang chờ'),
                    }[p.status]
                  }
                </small>
              )}
            </div>
            <div>
              <b>{p.value}</b>
              {p.baseline !== undefined && (
                <small>
                  {t('Baseline', 'Mốc')} {p.baseline}
                </small>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

type Preview = { change: RecordChange } | { upload: ImportData }

export function WidgetImport({
  b,
  panel,
  target,
  onReview,
}: {
  b: Business
  panel: Panel
  target: RecordItem
  onReview: () => void
}) {
  const [preview, set] = useState<Preview>()
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  const pending = useRef<AbortController | undefined>(undefined)
  useEffect(() => () => pending.current?.abort(), [])
  const widgetId = panel.widgetId
  const { definition: def } = entry(widgetId)
  const stock = widgetId === 'scm.inventory.stock_level'
  const code = fixture.sites[b.site].code
  const download = () => {
    const header = stock
      ? 'warehouse,sku,count'
      : 'widgetId,site,recordId,unit,label,value,baseline,target,status,detail'
    const row = stock
      ? [code, target.id, target.stock]
      : [
          widgetId,
          b.site,
          target.id,
          def.config.unit,
          'T1',
          100,
          def.patternId === 'changeListWidget' ? 90 : '',
          def.patternId === 'sankeyWidget' ? 'T2' : '',
          'ok',
          '',
        ]
    saveFile(
      widgetId + '-' + target.id + '.csv',
      '\uFEFF' + header + '\r\n' + row.join(',') + '\r\n',
      'text/csv;charset=utf-8',
    )
  }
  async function inspect(file?: File) {
    pending.current?.abort()
    const controller = new AbortController()
    pending.current = controller
    warn('')
    set(undefined)
    if (!file || file.size > 4096 || !file.size) {
      wait(false)
      if (file) warn(t('Choose a nonempty CSV up to 4 KB.', 'Chọn tệp CSV có dữ liệu, tối đa 4 KB.'))
      return
    }
    wait(true)
    try {
      const csv = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
      const result = await b.previewImport(
        {
          domain: b.domain,
          recordId: target.id,
          widgetId,
          stateRevision: b.stateRevision,
          sourceRevision: panel.revision ?? 0,
          csv,
        },
        controller.signal,
      )
      if (controller.signal.aborted) return
      if (stock && result.kind === 'edit') set({ change: changeSchema.parse(result) })
      else if (!stock && result.kind === 'import') set({ upload: importData.parse(result.importData) })
      else throw Error()
    } catch (e) {
      if (controller.signal.aborted) return
      const code = (e as Error).message
      warn(
        code === '409'
          ? t('Data changed. Refresh and try again.', 'Dữ liệu đã đổi. Tải lại rồi thử lại.')
          : code === '403'
            ? t('This source is read only.', 'Nguồn này chỉ cho phép đọc.')
            : code === '400' || code === '422' || e instanceof TypeError
              ? stock
                ? t('Check the warehouse, SKU and new count.', 'Kiểm tra mã kho, SKU và số đếm mới.')
                : t(
                    'Check the template, record, units and numeric values.',
                    'Kiểm tra cột, bản ghi, đơn vị và giá trị số theo mẫu.',
                  )
              : t('Preview unavailable. Try again.', 'Chưa thể xem trước. Hãy thử lại.'),
      )
    } finally {
      if (!controller.signal.aborted) wait(false)
    }
  }
  return (
    <details className="weImport">
      <summary>
        <FileUp size={16} />
        {t('Import CSV', 'Nhập CSV')}
      </summary>
      <div>
        <span>
          {b.domain === 'scm' ? code + ' · ' : ''}
          {label(target)} · {target.id}
        </span>
        <button type="button" onClick={download}>
          <Download size={14} />
          {t('Download template', 'Tải tệp mẫu')}
        </button>
        <small>
          {stock
            ? t('One stock count', 'Một dòng kiểm kê')
            : t('Replace up to 24 rows', 'Thay dữ liệu, tối đa 24 dòng')}{' '}
          · UTF-8 · 4 KB
        </small>
        <input
          aria-label={t('Choose CSV', 'Chọn tệp CSV')}
          type="file"
          accept=".csv,text/csv"
          onClick={(e) => {
            e.currentTarget.value = ''
            void inspect()
          }}
          onChange={(e) => {
            void inspect(e.target.files?.[0])
          }}
        />
        {busy && <small role="status">{t('Checking file…', 'Đang kiểm tra tệp…')}</small>}
        {error && <small role="alert">{error}</small>}
        {preview && (
          <>
            {'change' in preview ? (
              <b>
                {t('Stock', 'Tồn kho')} · {preview.change.before} → {preview.change.after}
              </b>
            ) : (
              <ImportRows data={preview.upload} />
            )}
            {b.pending ? (
              <small>{t('Complete the current review first.', 'Hoàn tất phiếu hiện tại trước.')}</small>
            ) : (
              <button
                className="weAction"
                disabled={b.busy || busy || !!b.error}
                onClick={() => {
                  b.pick(target.id)
                  onReview()
                  void b.send(
                    'start',
                    target,
                    undefined,
                    'change' in preview ? preview.change : undefined,
                    'upload' in preview ? preview.upload : undefined,
                  )
                }}
              >
                {t('Submit for review', 'Gửi duyệt')}
              </button>
            )}
          </>
        )}
      </div>
    </details>
  )
}
